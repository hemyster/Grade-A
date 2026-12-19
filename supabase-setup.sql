-- =====================================================================
-- Grade A: database setup for Supabase
-- Paste this whole file into Supabase > SQL Editor > New query, then Run.
-- Running it again is safe.
-- =====================================================================

-- ---------- Student profiles (names + points; every signed-in student can read these) ----------
create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 40),
  is_admin   boolean not null default false,
  q          int not null default 0,   -- practice questions answered
  correct    int not null default 0,   -- practice questions right
  tests      int not null default 0,   -- practice tests finished
  test_pts   int not null default 0,
  games      int not null default 0,
  game_pts   int not null default 0,
  cats       int not null default 0,   -- categories that passed the check
  cat_pts    int not null default 0,
  total      int generated always as (test_pts + game_pts + cat_pts) stored,
  best       jsonb not null default '{}'::jsonb,   -- best score per game
  cat_keys   text[] not null default '{}',         -- term sets already rewarded
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "Signed-in students can see the leaderboard" on public.profiles;
create policy "Signed-in students can see the leaderboard" on public.profiles
  for select to authenticated using (true);
-- No insert/update/delete policies: points only change through record_activity() below.

-- ---------- Private data (each student sees and edits only their own) ----------
create table if not exists public.user_data (
  id       uuid primary key references auth.users(id) on delete cascade,
  prefs    jsonb not null default '{}'::jsonb,   -- pinned courses, animation setting
  progress jsonb not null default '{}'::jsonb,   -- seen/missed questions, flashcards, categories
  updated_at timestamptz not null default now()
);
alter table public.user_data enable row level security;
drop policy if exists "Read own data" on public.user_data;
create policy "Read own data" on public.user_data for select to authenticated using (id = auth.uid());
drop policy if exists "Update own data" on public.user_data;
create policy "Update own data" on public.user_data for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- ---------- Only @bcp.org emails can sign up (enforced by the database, not just the app) ----------
create or replace function public.require_bcp_email() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.email is null or lower(new.email) not like '%@bcp.org' then
    raise exception 'Grade A accounts need an @bcp.org email';
  end if;
  return new;
end $$;
drop trigger if exists require_bcp_email on auth.users;
create trigger require_bcp_email before insert or update of email on auth.users
  for each row execute function public.require_bcp_email();

-- ---------- Make a profile for every new account ----------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name)
  values (new.id, left(coalesce(nullif(trim(new.raw_user_meta_data->>'name'), ''), split_part(new.email, '@', 1)), 40))
  on conflict (id) do nothing;
  insert into public.user_data (id) values (new.id) on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Points: the database decides how many points each activity is worth ----------
create or replace function public.record_activity(kind text, value int default 0, game text default null, cat_key text default null)
returns json language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  pts int := 0;
  cap int;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if kind = 'answer' then                       -- value: 1 = right, 0 = wrong
    pts := case when value = 1 then 2 else 0 end;
    update profiles set q = q + 1, correct = correct + (case when value = 1 then 1 else 0 end), test_pts = test_pts + pts where id = uid;
  elsif kind = 'test' then                      -- value: percent correct
    if value < 0 or value > 100 then raise exception 'Bad test score'; end if;
    pts := case when value >= 80 then 10 else 0 end;
    update profiles set tests = tests + 1, test_pts = test_pts + pts where id = uid;
  elsif kind = 'game' then                      -- value: points scored in the game
    cap := case game when 'odd' then 160 when 'flip' then 150 when 'who' then 200 when 'build' then 120
                     when 'blitz' then 3000 when 'rush' then 3000 when 'first' then 3000 else null end;
    if cap is null then raise exception 'Unknown game'; end if;
    if value < 0 or value > cap then raise exception 'Score out of range'; end if;
    pts := value;
    update profiles set games = games + 1, game_pts = game_pts + value,
      best = jsonb_set(best, array[game], to_jsonb(greatest(coalesce((best->>game)::int, 0), value)))
      where id = uid;
  elsif kind = 'category' then                  -- value: 25 relevant, 10 overlaps an existing one
    if value not in (10, 25) or cat_key is null or char_length(cat_key) > 2000 then raise exception 'Bad category'; end if;
    if exists (select 1 from profiles where id = uid and cat_key = any(cat_keys)) then
      return json_build_object('points', 0);
    end if;
    pts := value;
    update profiles set cats = cats + 1, cat_pts = cat_pts + value, cat_keys = array_append(cat_keys, cat_key) where id = uid;
  else
    raise exception 'Unknown activity';
  end if;
  return json_build_object('points', pts);
end $$;
revoke all on function public.record_activity(text, int, text, text) from public, anon;
grant execute on function public.record_activity(text, int, text, text) to authenticated;

-- ---------- Delete my account (removes profile, points and progress too) ----------
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ---------- Admins + official categories ----------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from profiles where id = auth.uid()), false)
$$;

create table if not exists public.official_categories (
  id         bigint generated always as identity primary key,
  name       text not null check (char_length(name) between 1 and 120),
  terms      text[] not null,
  why        text not null check (char_length(why) between 1 and 2000),
  verdict    text,
  related    text[] not null default '{}',
  checked_by text,
  by_name    text,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.official_categories enable row level security;
drop policy if exists "Everyone signed in can read official categories" on public.official_categories;
create policy "Everyone signed in can read official categories" on public.official_categories
  for select to authenticated using (true);
drop policy if exists "Admins add official categories" on public.official_categories;
create policy "Admins add official categories" on public.official_categories
  for insert to authenticated with check (public.is_admin() and created_by = auth.uid());
drop policy if exists "Admins remove official categories" on public.official_categories;
create policy "Admins remove official categories" on public.official_categories
  for delete to authenticated using (public.is_admin());

-- =====================================================================
-- To make someone an admin (after they've created their account), run:
--   update public.profiles set is_admin = true
--   where id = (select id from auth.users where email = 'their.name@bcp.org');
-- =====================================================================