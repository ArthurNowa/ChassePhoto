-- ChassePhoto 009 : votes multiples par sujet + bonus configurable.
-- À exécuter une seule fois après les migrations 001 à 008.
-- Sauvegarder la base avant l'opération.
BEGIN;

ALTER TABLE public.contests
  ADD COLUMN IF NOT EXISTS vote_limit_per_subject integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS vote_bonus_points integer NOT NULL DEFAULT 2;

ALTER TABLE public.contests
  DROP CONSTRAINT IF EXISTS contests_vote_limit_per_subject_check,
  DROP CONSTRAINT IF EXISTS contests_vote_bonus_points_check;
ALTER TABLE public.contests
  ADD CONSTRAINT contests_vote_limit_per_subject_check CHECK (vote_limit_per_subject BETWEEN 1 AND 20),
  ADD CONSTRAINT contests_vote_bonus_points_check CHECK (vote_bonus_points BETWEEN 0 AND 100);

-- Les règles s'éditent seulement par les administrateurs, grâce à contests_admin_update.
GRANT SELECT ON public.contests TO authenticated;
GRANT UPDATE (vote_limit_per_subject, vote_bonus_points) ON public.contests TO authenticated;

-- L'ancien modèle interdisait tout 2e vote sur un même sujet.
-- Désormais, 1 vote maximum sur CHAQUE photo, dans la limite définie par la partie.
ALTER TABLE public.votes DROP CONSTRAINT IF EXISTS votes_contest_id_subject_id_voter_id_key;
CREATE UNIQUE INDEX IF NOT EXISTS votes_one_per_photo_per_voter
  ON public.votes(contest_id,subject_id,voter_id,submission_id);

-- Autorisations SQL : RLS ne remplace pas GRANT (cause probable de l'erreur actuelle).
GRANT SELECT, INSERT, DELETE ON public.votes TO authenticated;
-- Pas de changement arbitraire de destination par UPDATE : on supprime puis on vote.
REVOKE UPDATE ON public.votes FROM authenticated;

-- Une baisse du plafond est refusée si des votes existants le dépassent.
-- Les données historiques ne sont jamais supprimées automatiquement.
CREATE OR REPLACE FUNCTION public.check_vote_limit_settings()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 IF new.vote_limit_per_subject < old.vote_limit_per_subject
 AND EXISTS (
   SELECT 1 FROM public.votes v
   WHERE v.contest_id=new.id
   GROUP BY v.subject_id,v.voter_id
   HAVING count(*) > new.vote_limit_per_subject
 ) THEN
   RAISE EXCEPTION 'Impossible de réduire le plafond : certains joueurs ont déjà davantage de votes sur un sujet';
 END IF;
 RETURN new;
END; $$;
DROP TRIGGER IF EXISTS check_vote_limit_settings ON public.contests;
CREATE TRIGGER check_vote_limit_settings
BEFORE UPDATE OF vote_limit_per_subject ON public.contests
FOR EACH ROW EXECUTE FUNCTION public.check_vote_limit_settings();

-- Sécuriser l'opération côté serveur, y compris les clics simultanés et les appels API directs.
CREATE OR REPLACE FUNCTION public.check_vote()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  photo_owner uuid;
  photo_status text;
  max_votes integer;
  current_votes bigint;
BEGIN
  IF new.voter_id IS DISTINCT FROM (SELECT auth.uid()) OR NOT public.is_member(new.contest_id) THEN
    RAISE EXCEPTION 'Vote interdit : connexion ou appartenance à la partie requise';
  END IF;
  IF NOT public.is_open(new.contest_id) THEN
    RAISE EXCEPTION 'Le vote est fermé pour cette partie';
  END IF;

  -- Les votes simultanés du même joueur sur la même partie sont sérialisés.
  PERFORM 1 FROM public.memberships m
    WHERE m.contest_id=new.contest_id AND m.user_id=new.voter_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Joueur non inscrit à cette partie'; END IF;

  SELECT user_id,status INTO photo_owner,photo_status FROM public.submissions
   WHERE id=new.submission_id AND subject_id=new.subject_id AND contest_id=new.contest_id;
  IF photo_owner IS NULL OR photo_owner=new.voter_id OR photo_status <> 'accepted' THEN
    RAISE EXCEPTION 'Vote interdit : photo absente, non validée ou vous appartenant';
  END IF;

  SELECT vote_limit_per_subject INTO max_votes FROM public.contests WHERE id=new.contest_id;
  SELECT count(*) INTO current_votes FROM public.votes v
   WHERE v.contest_id=new.contest_id AND v.subject_id=new.subject_id AND v.voter_id=new.voter_id;
  IF current_votes >= max_votes THEN
    RAISE EXCEPTION 'Nombre maximum de votes atteint pour ce sujet (% vote(s))',max_votes;
  END IF;
  RETURN new;
END; $$;

-- Garder le trigger validate_vote de 001_initial.sql, qui pointe vers check_vote().
-- Éviter les contournements liés aux UPDATE du vote : droits UPDATE révoqués ci-dessus.
COMMIT;
