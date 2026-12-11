-- ChassePhoto 002 — À exécuter APRÈS 001_initial.sql, UNE SEULE FOIS.
-- Accès admin par partie, code partageable + mot de passe facultatif.
-- Les secrets sont vérifiés dans des RPC SECURITY DEFINER, jamais dans le navigateur.

alter table public.contests add column join_code text unique;
alter table public.contests add column join_password_hash text;
alter table public.contests add constraint join_code_format check (join_code ~ '^[A-Z0-9]{10}$');

-- Crée une partie et rend immédiatement le créateur administrateur.
create function public.create_contest(p_name text, p_nickname text, p_password text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_code text; v_attempt integer := 0;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  if length(trim(coalesce(p_name,''))) not between 3 and 80 then raise exception 'Nom : 3 à 80 caractères'; end if;
  if length(trim(coalesce(p_nickname,''))) not between 2 and 30 then raise exception 'Pseudo : 2 à 30 caractères'; end if;
  if length(coalesce(p_password,'')) > 0 and length(p_password) < 6 then raise exception 'Mot de passe : au moins 6 caractères'; end if;
  if length(coalesce(p_password,'')) > 128 then raise exception 'Mot de passe trop long'; end if;
  loop
    v_attempt := v_attempt + 1;
    v_code := upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));
    begin
      insert into public.contests(name,join_code,invite_code_hash,join_password_hash,status)
      values(trim(p_name),v_code,extensions.crypt(v_code,extensions.gen_salt('bf')),
        case when coalesce(p_password,'')='' then null else extensions.crypt(p_password,extensions.gen_salt('bf')) end,'draft')
      returning id into v_id;
      exit;
    exception when unique_violation then
      if v_attempt >= 5 then raise exception 'Impossible de générer un code unique'; end if;
    end;
  end loop;
  insert into public.memberships(contest_id,user_id,nickname,role)
    values(v_id,auth.uid(),trim(p_nickname),'admin');
  return jsonb_build_object('id',v_id,'join_code',v_code);
end; $$;
revoke all on function public.create_contest(text,text,text) from public;
grant execute on function public.create_contest(text,text,text) to authenticated;

-- Rejoindre à l'aide du code court ; mot de passe supplémentaire si défini.
create function public.join_contest_by_code(p_join_code text,p_password text,p_nickname text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_contest public.contests%rowtype;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  if length(trim(coalesce(p_nickname,''))) not between 2 and 30 then raise exception 'Pseudo : 2 à 30 caractères'; end if;
  select * into v_contest from public.contests
    where join_code=upper(trim(coalesce(p_join_code,''))) and status='open';
  if not found then raise exception 'Code incorrect ou partie non ouverte'; end if;
  if v_contest.join_password_hash is not null and
    (p_password is null or extensions.crypt(p_password,v_contest.join_password_hash) is distinct from v_contest.join_password_hash)
    then raise exception 'Mot de passe incorrect'; end if;
  insert into public.memberships(contest_id,user_id,nickname,role)
    values(v_contest.id,auth.uid(),trim(p_nickname),'player')
    on conflict(contest_id,user_id) do nothing;
  return v_contest.id;
end; $$;
revoke all on function public.join_contest_by_code(text,text,text) from public;
grant execute on function public.join_contest_by_code(text,text,text) to authenticated;

-- L'ancienne RPC par UUID/code contournerait le mot de passe facultatif : la désactiver.
revoke execute on function public.join_contest(uuid,text,text) from authenticated;

-- Un administrateur peut lire le code et modifier les paramètres de sa partie.
create policy contests_admin_update on public.contests for update to authenticated
  using(public.is_admin(id)) with check(public.is_admin(id));
-- Limiter les colonnes éditables directement depuis PostgREST.
revoke update on public.contests from authenticated;
grant update(name,status,starts_at,ends_at) on public.contests to authenticated;

create function public.admin_set_password(p_contest_id uuid,p_password text default '')
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin(p_contest_id) then raise exception 'Administrateur requis'; end if;
  if length(coalesce(p_password,'')) > 0 and length(p_password)<6 then raise exception 'Au moins 6 caractères'; end if;
  if length(coalesce(p_password,'')) > 128 then raise exception 'Mot de passe trop long'; end if;
  update public.contests set join_password_hash=
    case when coalesce(p_password,'')='' then null else extensions.crypt(p_password,extensions.gen_salt('bf')) end
  where id=p_contest_id;
end; $$;
revoke all on function public.admin_set_password(uuid,text) from public;
grant execute on function public.admin_set_password(uuid,text) to authenticated;

create function public.admin_rotate_code(p_contest_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_code text;
begin
  if not public.is_admin(p_contest_id) then raise exception 'Administrateur requis'; end if;
  v_code := upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));
  update public.contests set join_code=v_code,
      invite_code_hash=extensions.crypt(v_code,extensions.gen_salt('bf')) where id=p_contest_id;
  return v_code;
end; $$;
revoke all on function public.admin_rotate_code(uuid) from public;
grant execute on function public.admin_rotate_code(uuid) to authenticated;

create function public.admin_set_member_role(p_contest_id uuid,p_user_id uuid,p_role text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin(p_contest_id) then raise exception 'Administrateur requis'; end if;
  if p_role not in ('admin','player') then raise exception 'Rôle invalide'; end if;
  if p_user_id=auth.uid() and p_role='player' and
     (select count(*) from public.memberships where contest_id=p_contest_id and role='admin') <= 1
    then raise exception 'Impossible de retirer le dernier administrateur'; end if;
  update public.memberships set role=p_role where contest_id=p_contest_id and user_id=p_user_id;
  if not found then raise exception 'Joueur introuvable'; end if;
end; $$;
revoke all on function public.admin_set_member_role(uuid,uuid,text) from public;
grant execute on function public.admin_set_member_role(uuid,uuid,text) to authenticated;

create function public.admin_remove_member(p_contest_id uuid,p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin(p_contest_id) then raise exception 'Administrateur requis'; end if;
  if p_user_id=auth.uid() then raise exception 'Tu ne peux pas t’exclure'; end if;
  delete from public.memberships where contest_id=p_contest_id and user_id=p_user_id;
end; $$;
revoke all on function public.admin_remove_member(uuid,uuid) from public;
grant execute on function public.admin_remove_member(uuid,uuid) to authenticated;

-- Empêcher la suppression accidentelle d'un sujet avec des photos (pas de photos orphelines).
create function public.prevent_subject_delete_with_photos() returns trigger
language plpgsql set search_path = '' as $$
begin
 if exists (select 1 from public.submissions where subject_id=old.id) then
   raise exception 'Ce sujet possède des photos : modifie-le plutôt que de le supprimer';
 end if;
 return old;
end; $$;
create trigger subject_delete_guard before delete on public.subjects for each row
  execute function public.prevent_subject_delete_with_photos();
