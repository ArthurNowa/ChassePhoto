-- Chasse Photo - schéma initial (Supabase PostgreSQL)
-- Exécuter dans le SQL Editor Supabase. Ne pas exposer de clé service_role au navigateur.
create extension if not exists pgcrypto;

create table public.contests (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code_hash text not null,
  status text not null default 'open' check(status in ('draft','open','closed')),
  starts_at timestamptz, ends_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.memberships (
  contest_id uuid not null references public.contests(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  nickname text not null check(length(trim(nickname)) between 2 and 30),
  role text not null default 'player' check(role in ('player','admin')),
  joined_at timestamptz not null default now(),
  primary key(contest_id,user_id),
  unique(contest_id,nickname)
);
create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references public.contests(id) on delete cascade,
  category text not null check(category in ('faune','fun','souvenirs')),
  title text not null,
  description text not null default '',
  points int not null check(points between 1 and 10),
  sort_order int not null default 0,
  unique(contest_id,title), unique(id,contest_id)
);
create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references public.contests(id) on delete cascade,
  subject_id uuid not null,
  user_id uuid not null,
  storage_path text not null unique,
  status text not null default 'accepted' check(status in ('accepted','rejected')),
  created_at timestamptz not null default now(),
  foreign key(subject_id,contest_id) references public.subjects(id,contest_id) on delete cascade,
  foreign key(contest_id,user_id) references public.memberships(contest_id,user_id) on delete cascade,
  unique(id,subject_id,contest_id)
);
create table public.votes (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null,
  subject_id uuid not null,
  submission_id uuid not null,
  voter_id uuid not null,
  created_at timestamptz not null default now(),
  foreign key(submission_id,subject_id,contest_id) references public.submissions(id,subject_id,contest_id) on delete cascade,
  foreign key(contest_id,voter_id) references public.memberships(contest_id,user_id) on delete cascade,
  unique(contest_id,subject_id,voter_id)
);
create index idx_subjects_contest on public.subjects(contest_id,sort_order);
create index idx_submissions_contest on public.submissions(contest_id,subject_id);
create index idx_votes_contest on public.votes(contest_id,subject_id);

-- Vérifications réutilisables ; security definer évite la récursion RLS sur memberships.
create function public.is_member(p_contest uuid) returns boolean language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.memberships where contest_id=p_contest and user_id=(select auth.uid()));
$$;
create function public.is_admin(p_contest uuid) returns boolean language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.memberships where contest_id=p_contest and user_id=(select auth.uid()) and role='admin');
$$;
create function public.is_open(p_contest uuid) returns boolean language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.contests where id=p_contest and status='open' and (starts_at is null or now()>=starts_at) and (ends_at is null or now()<=ends_at));
$$;
revoke all on function public.is_member(uuid), public.is_admin(uuid), public.is_open(uuid) from public;
grant execute on function public.is_member(uuid), public.is_admin(uuid), public.is_open(uuid) to authenticated;

-- Rejoindre une édition via code (ne renvoie pas le code, stocké sous forme de hash).
create function public.join_contest(p_contest_id uuid,p_code text,p_nickname text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'Connexion requise'; end if;
  if not exists(select 1 from public.contests c where c.id=p_contest_id and c.status in ('draft','open')
   and c.invite_code_hash=extensions.crypt(p_code,c.invite_code_hash)) then raise exception 'Concours ou code invalide'; end if;
  insert into public.memberships(contest_id,user_id,nickname)
   values(p_contest_id,(select auth.uid()),trim(p_nickname))
   on conflict(contest_id,user_id) do nothing;
end; $$;
revoke all on function public.join_contest(uuid,text,text) from public;
grant execute on function public.join_contest(uuid,text,text) to authenticated;

create function public.check_vote() returns trigger language plpgsql security definer set search_path = '' as $$
declare owner_id uuid; state text;
begin
  select user_id,status into owner_id,state from public.submissions where id=new.submission_id and subject_id=new.subject_id and contest_id=new.contest_id;
  if owner_id is null or owner_id=new.voter_id or state <> 'accepted' then
    raise exception 'Vote interdit (photo absente, refusée ou vous appartenant)';
  end if;
  if not public.is_open(new.contest_id) then raise exception 'Vote fermé'; end if;
  return new;
end; $$;
create trigger validate_vote before insert or update on public.votes for each row execute function public.check_vote();

create function public.check_submission() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id <> (select auth.uid()) or not public.is_open(new.contest_id) then raise exception 'Soumission interdite'; end if;
  if new.storage_path not like new.contest_id::text || '/' || new.user_id::text || '/%' then raise exception 'Chemin de photo incorrect'; end if;
  new.status := 'accepted';
  return new;
end; $$;
create trigger validate_submission before insert on public.submissions for each row execute function public.check_submission();

alter table public.contests enable row level security;
alter table public.memberships enable row level security;
alter table public.subjects enable row level security;
alter table public.submissions enable row level security;
alter table public.votes enable row level security;

create policy contests_read on public.contests for select to authenticated using(public.is_member(id));
create policy memberships_read on public.memberships for select to authenticated using(public.is_member(contest_id));
create policy subjects_read on public.subjects for select to authenticated using(public.is_member(contest_id));
create policy subjects_admin_insert on public.subjects for insert to authenticated with check(public.is_admin(contest_id));
create policy subjects_admin_update on public.subjects for update to authenticated using(public.is_admin(contest_id)) with check(public.is_admin(contest_id));
create policy subjects_admin_delete on public.subjects for delete to authenticated using(public.is_admin(contest_id));
create policy submissions_read on public.submissions for select to authenticated using(public.is_member(contest_id));
create policy submissions_insert on public.submissions for insert to authenticated with check(user_id=(select auth.uid()) and public.is_member(contest_id) and public.is_open(contest_id) and status='accepted');
create policy submissions_delete on public.submissions for delete to authenticated using((user_id=(select auth.uid()) and public.is_open(contest_id)) or public.is_admin(contest_id));
create policy submissions_admin_update on public.submissions for update to authenticated using(public.is_admin(contest_id)) with check(public.is_admin(contest_id));
create policy votes_read on public.votes for select to authenticated using(public.is_member(contest_id));
create policy votes_insert on public.votes for insert to authenticated with check(voter_id=(select auth.uid()) and public.is_member(contest_id) and public.is_open(contest_id));
create policy votes_update on public.votes for update to authenticated using(voter_id=(select auth.uid()) and public.is_open(contest_id)) with check(voter_id=(select auth.uid()) and public.is_open(contest_id));
create policy votes_delete on public.votes for delete to authenticated using(voter_id=(select auth.uid()) and public.is_open(contest_id));

-- Bucket privé : pas de liens publics permanents.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('contest-photos','contest-photos',false,5242880,array['image/webp']) on conflict (id) do nothing;
create policy photos_read on storage.objects for select to authenticated
 using(bucket_id='contest-photos' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy photos_insert on storage.objects for insert to authenticated
 with check(bucket_id='contest-photos' and (storage.foldername(name))[2]=(select auth.uid())::text
 and public.is_member(((storage.foldername(name))[1])::uuid) and public.is_open(((storage.foldername(name))[1])::uuid));
create policy photos_delete on storage.objects for delete to authenticated
 using(bucket_id='contest-photos' and ((storage.foldername(name))[2]=(select auth.uid())::text and public.is_open(((storage.foldername(name))[1])::uuid) or public.is_admin(((storage.foldername(name))[1])::uuid)));

-- NB : pour la production, compléter par quotas anti-abus / limites par joueur et une procédure de purge des fichiers orphelins.
