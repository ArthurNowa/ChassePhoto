-- 004_categories_personnalisees.sql
-- À exécuter APRÈS 001_initial.sql et 002_admin_parties.sql.
-- Préserve les sujets déjà enregistrés. Une NOUVELLE partie n'a aucune catégorie.
-- Faire une sauvegarde Supabase avant toute migration.

begin;

create table public.categories (
  contest_id uuid not null references public.contests(id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9_-]{1,48}$'),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  emoji text not null default '📷' check (char_length(emoji) between 1 and 12),
  sort_order integer not null default 0,
  primary key (contest_id, slug),
  unique (contest_id, name)
);

-- Crée uniquement les catégories rencontrées dans les parties existantes.
-- Ne crée PAS de catégories par défaut pour les nouvelles parties.
insert into public.categories (contest_id, slug, name, emoji, sort_order)
select distinct s.contest_id, s.category,
  case s.category when 'faune' then 'Faune' when 'fun' then 'Fun'
       when 'souvenirs' then 'Souvenirs' else initcap(replace(s.category, '_', ' ')) end,
  case s.category when 'faune' then '🦊' when 'fun' then '🎭'
       when 'souvenirs' then '📸' else '📷' end,
  case s.category when 'faune' then 0 when 'fun' then 1 when 'souvenirs' then 2 else 3 end
from public.subjects s;

-- La catégorie demeure une clé textuelle stable associée au concours.
-- Cette FK empêche aussi de supprimer une catégorie qui possède des sujets.
alter table public.subjects drop constraint if exists subjects_category_check;
alter table public.subjects add constraint subjects_contest_category_fk
  foreign key (contest_id, category) references public.categories(contest_id, slug)
  on update restrict on delete restrict;

create index categories_order_idx on public.categories (contest_id, sort_order, name);
alter table public.categories enable row level security;

create policy categories_member_read on public.categories for select to authenticated
  using (public.is_member(contest_id));
create policy categories_admin_insert on public.categories for insert to authenticated
  with check (public.is_admin(contest_id));
create policy categories_admin_update on public.categories for update to authenticated
  using (public.is_admin(contest_id)) with check (public.is_admin(contest_id));
create policy categories_admin_delete on public.categories for delete to authenticated
  using (public.is_admin(contest_id));

-- Les comptes joueurs peuvent lire, les admins peuvent gérer les catégories.
-- On interdit de modifier contest_id et slug via l'API : les sujets gardent leur association.
grant select, insert, delete on public.categories to authenticated;
grant update (name, emoji, sort_order) on public.categories to authenticated;

commit;
