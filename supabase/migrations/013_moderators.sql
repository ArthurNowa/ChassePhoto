-- ChassePhoto 013 : rôle modérateur et validation déléguée
-- À exécuter APRES 012_subject_bonus_override.sql avec le SQL Editor Supabase.
-- Un modérateur peut consulter les photos non encore publiées et décider de leur statut.
-- Seul un administrateur peut gérer les paramètres, sujets et rôles.
BEGIN;

ALTER TABLE public.memberships DROP CONSTRAINT IF EXISTS memberships_role_check;
ALTER TABLE public.memberships
  ADD CONSTRAINT memberships_role_check CHECK (role IN ('player', 'moderator', 'admin'));

CREATE OR REPLACE FUNCTION public.can_moderate(p_contest uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
 SELECT EXISTS (
   SELECT 1 FROM public.memberships
   WHERE contest_id = p_contest AND user_id = (SELECT auth.uid())
     AND role IN ('admin', 'moderator')
 );
$$;
REVOKE ALL ON FUNCTION public.can_moderate(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_moderate(uuid) TO authenticated;

-- Les photos en attente/refusées restent privées aux auteurs et à l'équipe de modération.
DROP POLICY IF EXISTS submissions_read ON public.submissions;
CREATE POLICY submissions_read ON public.submissions
 FOR SELECT TO authenticated
 USING (
  public.is_member(contest_id) AND (
   status = 'accepted' OR user_id = (SELECT auth.uid()) OR public.can_moderate(contest_id)
  )
 );

-- Conserver le nom de RPC utilisé par l'application ; élargir UNIQUEMENT la validation.
CREATE OR REPLACE FUNCTION public.admin_review_submission(
 p_contest_id uuid, p_submission_id uuid, p_status text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 IF (SELECT auth.uid()) IS NULL OR NOT public.can_moderate(p_contest_id) THEN
   RAISE EXCEPTION 'Accès réservé à un administrateur ou modérateur de cette partie' USING ERRCODE = '42501';
 END IF;
 IF p_status IS NULL OR p_status NOT IN ('pending','accepted','rejected') THEN
   RAISE EXCEPTION 'Statut de validation invalide';
 END IF;
 UPDATE public.submissions
 SET status=p_status,
     reviewed_at=CASE WHEN p_status='pending' THEN NULL ELSE now() END,
     reviewed_by=CASE WHEN p_status='pending' THEN NULL ELSE (SELECT auth.uid()) END
 WHERE id=p_submission_id AND contest_id=p_contest_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Photo introuvable dans cette partie'; END IF;
END; $$;
REVOKE ALL ON FUNCTION public.admin_review_submission(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_review_submission(uuid,uuid,text) TO authenticated;

-- Seul l'administrateur peut promouvoir/dégrader les membres.
-- Interdit en outre de rétrograder le DERNIER administrateur, même si ce n'est pas lui-même.
CREATE OR REPLACE FUNCTION public.admin_set_member_role(
 p_contest_id uuid, p_user_id uuid, p_role text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
 v_old_role text;
 v_admin_count integer;
BEGIN
 IF (SELECT auth.uid()) IS NULL OR NOT public.is_admin(p_contest_id) THEN
   RAISE EXCEPTION 'Administrateur requis' USING ERRCODE = '42501';
 END IF;
 IF p_role IS NULL OR p_role NOT IN ('admin','moderator','player') THEN
   RAISE EXCEPTION 'Rôle invalide';
 END IF;
 -- Bloquer la modification des rôles au sein d'une même partie pour sérialiser
 -- les rétrogradations concurrentes d'administrateurs.
 PERFORM 1 FROM public.contests WHERE id=p_contest_id FOR UPDATE;
 SELECT role INTO v_old_role FROM public.memberships
   WHERE contest_id=p_contest_id AND user_id=p_user_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Joueur introuvable'; END IF;
 IF p_user_id = (SELECT auth.uid()) AND p_role <> 'admin' THEN
   RAISE EXCEPTION 'Modifie ton propre rôle depuis un autre compte administrateur';
 END IF;
 IF v_old_role='admin' AND p_role <> 'admin' THEN
   SELECT count(*) INTO v_admin_count FROM public.memberships
   WHERE contest_id=p_contest_id AND role='admin';
   IF v_admin_count <= 1 THEN RAISE EXCEPTION 'Impossible de retirer le dernier administrateur'; END IF;
 END IF;
 UPDATE public.memberships SET role=p_role
 WHERE contest_id=p_contest_id AND user_id=p_user_id;
END; $$;
REVOKE ALL ON FUNCTION public.admin_set_member_role(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_member_role(uuid,uuid,text) TO authenticated;

-- Aucune autorisation INSERT/UPDATE sur les sujets, catégories ou paramètres
-- n'est accordée aux modérateurs ; leurs règles existantes restent admin-only.
COMMIT;
