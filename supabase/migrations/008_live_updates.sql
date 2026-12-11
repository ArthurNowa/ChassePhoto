-- 008 : Synchronisation Supabase Realtime pour les changements de photos/votes.
-- À exécuter une seule fois après 007_photo_validation.sql.
-- Les droits SELECT / politiques RLS existants restent en place.
-- Le patch JS inclut un rechargement de secours toutes les 15 secondes.
DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname='supabase_realtime') THEN
   IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='submissions'
   ) THEN
     ALTER PUBLICATION supabase_realtime ADD TABLE public.submissions;
   END IF;
   IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='votes'
   ) THEN
     ALTER PUBLICATION supabase_realtime ADD TABLE public.votes;
   END IF;
 ELSE
   RAISE NOTICE 'Publication supabase_realtime absente : synchronisation par contrôle périodique uniquement.';
 END IF;
END $$;
