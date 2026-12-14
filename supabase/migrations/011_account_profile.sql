-- ChassePhoto : modification sécurisée du pseudo pour l'ensemble des parties.
-- Une seule opération transactionnelle : en cas de doublon dans un concours,
-- aucun pseudo n'est modifié et l'utilisateur peut en choisir un autre.
create or replace function public.set_my_nickname(p_nickname text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nickname text := btrim(coalesce(p_nickname, ''));
begin
  if auth.uid() is null then
    raise exception 'Connexion requise';
  end if;
  if char_length(v_nickname) < 2 or char_length(v_nickname) > 30 then
    raise exception 'Le pseudo doit contenir entre 2 et 30 caractères.';
  end if;
  if exists (
    select 1
    from public.memberships mine
    join public.memberships other
      on other.contest_id = mine.contest_id
     and other.user_id <> mine.user_id
     and lower(other.nickname) = lower(v_nickname)
    where mine.user_id = auth.uid()
  ) then
    raise exception 'Ce pseudo est déjà utilisé par un autre joueur dans l’un de tes concours.';
  end if;
  update public.memberships
  set nickname = v_nickname
  where user_id = auth.uid();
exception
  when unique_violation then
    raise exception 'Ce pseudo est déjà utilisé dans l’un de tes concours.';
end;
$$;
revoke all on function public.set_my_nickname(text) from public;
grant execute on function public.set_my_nickname(text) to authenticated;
