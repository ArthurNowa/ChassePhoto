-- 006_score_colors.sql — appliquer UNE FOIS après les migrations 001 à 005.
-- La limite est appliquée côté PostgreSQL (pas uniquement dans l’interface).
-- Ne modifie/supprime pas les sujets existants.
BEGIN;

-- Préflight : signaler les sujets anciens au-delà de 5 sans les convertir en silence.
DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM public.subjects WHERE points NOT BETWEEN 1 AND 5) THEN
   RAISE EXCEPTION 'Des sujets ont un barème hors 1..5. Corrige-les avant cette migration (SELECT id,title,points FROM public.subjects WHERE points NOT BETWEEN 1 AND 5).';
 END IF;
END $$;

-- Nouvelle palette par partie, avec les couleurs par défaut.
ALTER TABLE public.contests
 ADD COLUMN IF NOT EXISTS score_colors jsonb NOT NULL DEFAULT
 '{"1":"#59BE75","2":"#BEDB83","3":"#F1C84E","4":"#F49A44","5":"#E76665"}'::jsonb;

-- Supprimer la contrainte 1..10 de la première migration (nom standard PostgreSQL).
ALTER TABLE public.subjects DROP CONSTRAINT IF EXISTS subjects_points_check;
ALTER TABLE public.subjects ADD CONSTRAINT subjects_points_1_to_5 CHECK (points BETWEEN 1 AND 5);

-- Vérifier que les 5 valeurs nécessaires sont présentes et sont hexadécimales.
ALTER TABLE public.contests ADD CONSTRAINT contests_score_colors_valid CHECK (
 jsonb_typeof(score_colors)='object'
 AND score_colors ?& ARRAY['1','2','3','4','5']
 AND (score_colors->>'1') ~ '^#[0-9A-Fa-f]{6}$'
 AND (score_colors->>'2') ~ '^#[0-9A-Fa-f]{6}$'
 AND (score_colors->>'3') ~ '^#[0-9A-Fa-f]{6}$'
 AND (score_colors->>'4') ~ '^#[0-9A-Fa-f]{6}$'
 AND (score_colors->>'5') ~ '^#[0-9A-Fa-f]{6}$'

);

-- Les règles RLS existantes sur contests limitent les modifications aux admins.
-- La migration 002 autorise UPDATE sur des colonnes explicites : ajouter score_colors.
GRANT SELECT ON public.contests TO authenticated;
GRANT UPDATE(score_colors) ON public.contests TO authenticated;

COMMIT;
