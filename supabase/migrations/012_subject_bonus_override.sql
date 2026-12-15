-- ChassePhoto 012 — bonus individuel et attribution manuelle par sujet.
-- Après 011_account_profile.sql. Aucun score n'est stocké : calcul à la lecture.
BEGIN;
ALTER TABLE public.subjects
 ADD COLUMN IF NOT EXISTS bonus_override_points integer,
 ADD COLUMN IF NOT EXISTS bonus_winner_user_id uuid;

ALTER TABLE public.subjects DROP CONSTRAINT IF EXISTS subjects_bonus_override_range;
ALTER TABLE public.subjects
 ADD CONSTRAINT subjects_bonus_override_range CHECK (bonus_override_points IS NULL OR bonus_override_points BETWEEN 0 AND 10);

CREATE OR REPLACE FUNCTION public.admin_set_subject_bonus(
  p_contest_id uuid,
  p_subject_id uuid,
  p_bonus_points integer DEFAULT NULL,
  p_winner_user_id uuid DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL OR NOT public.is_admin(p_contest_id) THEN
    RAISE EXCEPTION 'Accès réservé à un administrateur de cette partie' USING ERRCODE = '42501';
  END IF;
  IF p_bonus_points IS NOT NULL AND (p_bonus_points < 0 OR p_bonus_points > 10) THEN
    RAISE EXCEPTION 'Le bonus du sujet doit être compris entre 0 et 10';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.subjects WHERE id = p_subject_id AND contest_id = p_contest_id) THEN
    RAISE EXCEPTION 'Sujet introuvable dans cette partie';
  END IF;
  IF p_winner_user_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.submissions
    WHERE contest_id = p_contest_id AND subject_id = p_subject_id
      AND user_id = p_winner_user_id AND status = 'accepted'
  ) THEN
    RAISE EXCEPTION 'Le gagnant choisi doit avoir une photo validée sur ce sujet';
  END IF;
  UPDATE public.subjects
     SET bonus_override_points = p_bonus_points,
         bonus_winner_user_id = p_winner_user_id
   WHERE contest_id = p_contest_id AND id = p_subject_id;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_set_subject_bonus(uuid,uuid,integer,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_subject_bonus(uuid,uuid,integer,uuid) TO authenticated;
-- Les politiques RLS existantes sur subjects et submissions ne sont pas modifiées.
COMMIT;
