-- ChassePhoto 007 : validation manuelle des photos (après 006_score_colors.sql).
-- Appliquer une seule fois dans le SQL Editor Supabase (rôle postgres).
-- Les photos déjà acceptées restent acceptées; seuls les nouveaux envois passent en attente.
BEGIN;

ALTER TABLE public.submissions
  DROP CONSTRAINT IF EXISTS submissions_status_check;
ALTER TABLE public.submissions
  ADD CONSTRAINT submissions_status_check
    CHECK (status IN ('pending', 'accepted', 'rejected'));
ALTER TABLE public.submissions
  ALTER COLUMN status SET DEFAULT 'pending';
ALTER TABLE public.submissions
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_submissions_review_queue
  ON public.submissions(contest_id, status, created_at, id);

-- L'envoi doit forcément commencer à pending. Trigger exécuté AVANT la vérification RLS INSERT.
CREATE OR REPLACE FUNCTION public.check_submission()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 IF new.user_id IS DISTINCT FROM (SELECT auth.uid())
    OR NOT public.is_open(new.contest_id) THEN
   RAISE EXCEPTION 'Soumission interdite';
 END IF;
 IF new.storage_path NOT LIKE new.contest_id::text || '/' || new.user_id::text || '/%' THEN
   RAISE EXCEPTION 'Chemin de photo incorrect';
 END IF;
 new.status := 'pending';
 new.reviewed_at := NULL;
 new.reviewed_by := NULL;
 RETURN new;
END; $$;

DROP POLICY IF EXISTS submissions_insert ON public.submissions;
CREATE POLICY submissions_insert ON public.submissions
FOR INSERT TO authenticated
WITH CHECK (
  user_id = (SELECT auth.uid())
  AND public.is_member(contest_id)
  AND public.is_open(contest_id)
  AND status = 'pending'
);

-- Ne pas exposer les photos non validées à tous les membres dans les résultats SQL.
-- L'auteur et les administrateurs peuvent néanmoins consulter le statut de chaque envoi.
DROP POLICY IF EXISTS submissions_read ON public.submissions;
CREATE POLICY submissions_read ON public.submissions
FOR SELECT TO authenticated
USING (
 public.is_member(contest_id) AND (
   status = 'accepted' OR user_id = (SELECT auth.uid()) OR public.is_admin(contest_id)
 )
);

-- Aucune mise à jour directe depuis le navigateur: seul un appel RPC admin peut statuer.
REVOKE UPDATE ON TABLE public.submissions FROM authenticated;
DROP POLICY IF EXISTS submissions_admin_update ON public.submissions;

-- Une photo retirée de la galerie ne doit conserver aucun vote.
CREATE OR REPLACE FUNCTION public.remove_votes_on_unapproval()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 IF old.status = 'accepted' AND new.status <> 'accepted' THEN
   DELETE FROM public.votes WHERE submission_id = new.id;
 END IF;
 RETURN new;
END; $$;
DROP TRIGGER IF EXISTS remove_votes_on_unapproval ON public.submissions;
CREATE TRIGGER remove_votes_on_unapproval
AFTER UPDATE OF status ON public.submissions
FOR EACH ROW EXECUTE FUNCTION public.remove_votes_on_unapproval();

-- Une décision peut être corrigée (pending, accepted, rejected).
-- La vérification admin s'effectue côté serveur, pas seulement dans l'interface.
CREATE OR REPLACE FUNCTION public.admin_review_submission(
 p_contest_id uuid, p_submission_id uuid, p_status text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 IF (SELECT auth.uid()) IS NULL OR NOT public.is_admin(p_contest_id) THEN
   RAISE EXCEPTION 'Seul un administrateur de cette partie peut valider les photos';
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

GRANT SELECT, INSERT, DELETE ON TABLE public.submissions TO authenticated;
COMMIT;
