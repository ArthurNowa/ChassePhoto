-- EXEMPLE : à exécuter manuellement dans SQL Editor après la migration.
-- Remplacer le code par un secret aléatoire ; ne jamais publier le vrai code dans Git.
-- 1) Créer le concours et relever son UUID (onglet Results).
insert into public.contests(name,invite_code_hash,status,starts_at,ends_at)
values ('Nouvel An 2026–2027',extensions.crypt('REMPLACER_PAR_UN_CODE_SECRET',extensions.gen_salt('bf')),'open','2026-12-27 00:00:00+01','2027-01-03 23:59:59+01')
returning id;
-- 2) Avec cet UUID, faire un INSERT des sujets (exemple) :
-- insert into public.subjects(contest_id,category,title,points,sort_order)
-- values ('UUID_ICI','faune','Rougegorge familier',2,1);
-- 3) Les utilisateurs connectés rejoignent via l'UUID et le code.
-- 4) Donner les droits admin à l'organisateur déjà membre :
-- update public.memberships set role='admin'
-- where contest_id='UUID_ICI' and user_id='UUID_UTILISATEUR';
