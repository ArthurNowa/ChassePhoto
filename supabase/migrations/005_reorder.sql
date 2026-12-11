-- ChassePhoto v4 : réordonnancement atomique des catégories et sujets.
-- À exécuter APRÈS 004_categories_personnalisees.sql.
-- Sauvegarder la base avant toute migration.

begin;

create or replace function public.reorder_contest_categories(p_contest_id uuid,p_slugs text[])
returns void language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if auth.uid() is null or not public.is_admin(p_contest_id) then
    raise exception 'Accès administrateur requis' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtext(p_contest_id::text), 11);
  select count(*) into n from public.categories where contest_id=p_contest_id;
  if p_slugs is null or array_length(p_slugs,1) is distinct from n
     or (select count(distinct x) from unnest(p_slugs) x) <> n
     or exists (select 1 from unnest(p_slugs) x
                where not exists (select 1 from public.categories c
                                  where c.contest_id=p_contest_id and c.slug=x)) then
    raise exception 'Liste de catégories invalide';
  end if;
  update public.categories c set sort_order=u.pos-1
  from unnest(p_slugs) with ordinality as u(slug,pos)
  where c.contest_id=p_contest_id and c.slug=u.slug;
end;$$;

create or replace function public.reorder_category_subjects(p_contest_id uuid,p_category text,p_ids uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if auth.uid() is null or not public.is_admin(p_contest_id) then
    raise exception 'Accès administrateur requis' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtext(p_contest_id::text || ':' || p_category),12);
  select count(*) into n from public.subjects
    where contest_id=p_contest_id and category=p_category;
  if p_ids is null or array_length(p_ids,1) is distinct from n
     or (select count(distinct x) from unnest(p_ids) x) <> n
     or exists (select 1 from unnest(p_ids) x
                where not exists (select 1 from public.subjects s
                                  where s.id=x and s.contest_id=p_contest_id and s.category=p_category)) then
    raise exception 'Liste de sujets invalide';
  end if;
  update public.subjects s set sort_order=u.pos-1
  from unnest(p_ids) with ordinality as u(id,pos)
  where s.contest_id=p_contest_id and s.category=p_category and s.id=u.id;
end;$$;

revoke all on function public.reorder_contest_categories(uuid,text[]) from public,anon;
revoke all on function public.reorder_category_subjects(uuid,text,uuid[]) from public,anon;
grant execute on function public.reorder_contest_categories(uuid,text[]) to authenticated;
grant execute on function public.reorder_category_subjects(uuid,text,uuid[]) to authenticated;
commit;
