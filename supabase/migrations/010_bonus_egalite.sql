-- ChassePhoto 010 : bonus configurable en cas d'égalité en tête des votes.
-- À exécuter APRÈS 009_votes_configurables.sql.
BEGIN;
ALTER TABLE public.contests
  ADD COLUMN IF NOT EXISTS vote_tie_bonus_points integer NOT NULL DEFAULT 0;
ALTER TABLE public.contests
  DROP CONSTRAINT IF EXISTS contests_vote_tie_bonus_points_check;
ALTER TABLE public.contests
  ADD CONSTRAINT contests_vote_tie_bonus_points_check
    CHECK (vote_tie_bonus_points BETWEEN 0 AND 100);

-- Les règles RLS existantes sur contests restent actives : seuls les admins de la partie
-- peuvent modifier ses paramètres avec la politique contests_admin_update.
GRANT SELECT ON TABLE public.contests TO authenticated;
GRANT UPDATE (vote_tie_bonus_points) ON TABLE public.contests TO authenticated;
COMMIT;
