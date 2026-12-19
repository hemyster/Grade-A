-- =====================================================================
-- Grade A update 2: admin page, announcements (bell), admins added from the website, hiding games
-- Paste into Supabase > SQL Editor > New query, then Run. Running it again is safe.
-- (Run supabase-setup.sql first if you haven't.)
-- =====================================================================

-- ---------- Admin emails added on the website before that person has signed up ----------
create table if not exists public.admin_emails (
  email    text primary key,
  added_by uuid references auth.users(id) on delete set null,
  added_at timestamptz not null default now()
);
alter table public.admin_emails enable row level security;   -- no policies: only the functions below use it

-- New accounts become admins automatically if an admin added their email first
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare invited boolean;
begin
  select exists (select 1 from public.admin_emails where email = lower(new.email)) into invited;
  insert into public.profiles (id, name, is_admin)
  values (new.id, left(coalesce(nullif(trim(new.raw_user_meta_data->>'name'), ''), split_part(new.email, '@', 1)), 40), invited)
  on conflict (id) do nothing;
  insert into public.user_data (id) values (new.id) on conflict (id) do nothing;
  delete from public.admin_emails where email = lower(new.email);
  return new;
end $$;

-- ---------- Everything the admin page lists (admins only) ----------
create or replace function public.admin_overview() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  return json_build_object(
    'users', coalesce((select json_agg(json_build_object(
        'id', p.id, 'email', u.email, 'name', p.name, 'is_admin', p.is_admin,
        'total', p.total, 'q', p.q, 'games', p.games, 'cats', p.cats, 'created_at', p.created_at) order by p.created_at)
      from public.profiles p join auth.users u on u.id = p.id), '[]'::json),
    'pending', coalesce((select json_agg(json_build_object('email', email, 'added_at', added_at) order by added_at)
      from public.admin_emails), '[]'::json));
end $$;
revoke all on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;

-- ---------- Add or remove an admin by email (admins only) ----------
create or replace function public.set_admin(target_email text, make boolean) returns text
language plpgsql security definer set search_path = public as $$
declare
  e text := lower(trim(target_email));
  tid uuid;
  n int;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  if e is null or e not like '%@bcp.org' or position(' ' in e) > 0 then
    raise exception 'Admins need an @bcp.org email, because only @bcp.org emails can have Grade A accounts.';
  end if;
  select id into tid from auth.users where lower(email) = e;
  if make then
    if tid is null then
      insert into public.admin_emails (email, added_by) values (e, auth.uid()) on conflict (email) do nothing;
      return 'invited';   -- becomes admin when they sign up
    end if;
    update public.profiles set is_admin = true where id = tid;
    return 'added';
  else
    delete from public.admin_emails where email = e;
    if tid is null then return 'removed'; end if;
    select count(*) into n from public.profiles where is_admin;
    if n <= 1 and exists (select 1 from public.profiles where id = tid and is_admin) then
      raise exception 'Grade A needs at least one admin. Add another admin before removing this one.';
    end if;
    update public.profiles set is_admin = false where id = tid;
    return 'removed';
  end if;
end $$;
revoke all on function public.set_admin(text, boolean) from public, anon;
grant execute on function public.set_admin(text, boolean) to authenticated;

-- ---------- Announcements: admins post, every signed-in student reads (the bell) ----------
create table if not exists public.announcements (
  id         bigint generated always as identity primary key,
  title      text not null check (char_length(title) between 1 and 120),
  body       text not null check (char_length(body) between 1 and 4000),
  by_name    text,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.announcements enable row level security;
drop policy if exists "Everyone signed in can read announcements" on public.announcements;
create policy "Everyone signed in can read announcements" on public.announcements
  for select to authenticated using (true);
drop policy if exists "Admins post announcements" on public.announcements;
create policy "Admins post announcements" on public.announcements
  for insert to authenticated with check (public.is_admin() and created_by = auth.uid());
drop policy if exists "Admins delete announcements" on public.announcements;
create policy "Admins delete announcements" on public.announcements
  for delete to authenticated using (public.is_admin());

-- ---------- Games admins have hidden ----------
create table if not exists public.game_settings (
  game_id    text primary key check (game_id in ('blitz','odd','flip','rush','who','first','build')),
  enabled    boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);
alter table public.game_settings enable row level security;
drop policy if exists "Everyone signed in can see which games are on" on public.game_settings;
create policy "Everyone signed in can see which games are on" on public.game_settings
  for select to authenticated using (true);
drop policy if exists "Admins add game settings" on public.game_settings;
create policy "Admins add game settings" on public.game_settings
  for insert to authenticated with check (public.is_admin());
drop policy if exists "Admins change game settings" on public.game_settings;
create policy "Admins change game settings" on public.game_settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());