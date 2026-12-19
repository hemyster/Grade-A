-- =====================================================================
-- Grade A update 5: security fixes for the leaderboard, admin invites and names,
-- plus the suggestions table if your database doesn't have it yet.
-- Paste into Supabase > SQL Editor > New query, then Run. Running it again is safe.
-- Run supabase-setup.sql, update 2 and update 4 first.
-- Nothing here deletes accounts, points, progress, groups or messages.
-- =====================================================================

-- ---------- 1. Leaderboard limits ----------
-- Before: record_activity() had no limits, so a student could call it in a loop from the
-- browser console and earn unlimited points (2 per "answer", 10 per "test", any game score up
-- to the cap, 25 per made-up category). Now each student has daily limits and minimum gaps.
-- Anything over a limit is accepted but earns 0 points, so the app never shows an error.
create table if not exists public.activity_daily (
  user_id          uuid not null references public.profiles(id) on delete cascade,
  day              date not null default current_date,
  answers          int not null default 0,
  tests            int not null default 0,
  games            jsonb not null default '{}'::jsonb,   -- plays per game today
  cats             int not null default 0,
  answers_since_test int not null default 0,
  last_answer_at   timestamptz,
  last_game_at     timestamptz,
  primary key (user_id, day)
);
alter table public.activity_daily enable row level security;   -- no policies: only record_activity() uses it

create or replace function public.record_activity(kind text, value int default 0, game text default null, cat_key text default null)
returns json language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  pts int := 0;
  cap int;
  d public.activity_daily;
  plays int;
  -- daily limits (change these if they are too tight for your class)
  max_answers constant int := 400;   -- counted practice answers per day
  max_tests   constant int := 20;    -- finished tests per day
  min_test_q  constant int := 5;     -- answers needed since the last test before a test counts
  max_plays   constant int := 40;    -- plays per game per day
  game_gap    constant interval := interval '10 seconds';   -- shortest time between two finished games
  answer_gap  constant interval := interval '700 milliseconds';
  max_cats    constant int := 15;    -- new categories per day
begin
  if uid is null then raise exception 'Sign in first'; end if;
  insert into activity_daily (user_id) values (uid) on conflict (user_id, day) do nothing;
  select * into d from activity_daily where user_id = uid and day = current_date for update;

  if kind = 'answer' then                       -- value: 1 = right, 0 = wrong
    if d.answers >= max_answers or (d.last_answer_at is not null and now() - d.last_answer_at < answer_gap) then
      return json_build_object('points', 0, 'limited', true);
    end if;
    pts := case when value = 1 then 2 else 0 end;
    update profiles set q = q + 1, correct = correct + (case when value = 1 then 1 else 0 end), test_pts = test_pts + pts where id = uid;
    update activity_daily set answers = answers + 1, answers_since_test = answers_since_test + 1, last_answer_at = now()
     where user_id = uid and day = current_date;

  elsif kind = 'test' then                      -- value: percent correct
    if value < 0 or value > 100 then raise exception 'Bad test score'; end if;
    if d.tests >= max_tests or d.answers_since_test < min_test_q then
      return json_build_object('points', 0, 'limited', true);
    end if;
    pts := case when value >= 80 then 10 else 0 end;
    update profiles set tests = tests + 1, test_pts = test_pts + pts where id = uid;
    update activity_daily set tests = tests + 1, answers_since_test = 0 where user_id = uid and day = current_date;

  elsif kind = 'game' then                      -- value: points scored in the game
    cap := case game when 'odd' then 160 when 'flip' then 150 when 'who' then 200 when 'build' then 120
                     when 'blitz' then 3000 when 'rush' then 3000 when 'first' then 3000 else null end;
    if cap is null then raise exception 'Unknown game'; end if;
    if value < 0 or value > cap then raise exception 'Score out of range'; end if;
    if exists (select 1 from game_settings where game_id = game and not enabled) then
      return json_build_object('points', 0, 'limited', true);   -- admins turned this game off
    end if;
    plays := coalesce((d.games->>game)::int, 0);
    if plays >= max_plays or (d.last_game_at is not null and now() - d.last_game_at < game_gap) then
      return json_build_object('points', 0, 'limited', true);
    end if;
    pts := value;
    update profiles set games = games + 1, game_pts = game_pts + value,
      best = jsonb_set(best, array[game], to_jsonb(greatest(coalesce((best->>game)::int, 0), value)))
      where id = uid;
    update activity_daily set games = jsonb_set(games, array[game], to_jsonb(plays + 1)), last_game_at = now()
     where user_id = uid and day = current_date;

  elsif kind = 'category' then                  -- value: 25 relevant, 10 overlaps an existing one
    if value not in (10, 25) or cat_key is null or char_length(cat_key) > 2000 then raise exception 'Bad category'; end if;
    if exists (select 1 from profiles where id = uid and cat_key = any(cat_keys)) then
      return json_build_object('points', 0);
    end if;
    if d.cats >= max_cats then return json_build_object('points', 0, 'limited', true); end if;
    pts := value;
    update profiles set cats = cats + 1, cat_pts = cat_pts + value, cat_keys = array_append(cat_keys, cat_key) where id = uid;
    update activity_daily set cats = cats + 1 where user_id = uid and day = current_date;

  else
    raise exception 'Unknown activity';
  end if;
  return json_build_object('points', pts);
end $$;
revoke all on function public.record_activity(text, int, text, text) from public, anon;
grant execute on function public.record_activity(text, int, text, text) to authenticated;

-- Old daily rows aren't needed after a week.
delete from public.activity_daily where day < current_date - 7;

-- ---------- 2. Admin invites can't be grabbed ----------
-- Before: if an admin added an email that hadn't signed up yet, whoever created an account
-- with that email first became an admin. With "Confirm email" off, anyone can type any
-- @bcp.org address, so a student could sign up as a teacher's address and become an admin.
-- Now an invite only marks the person as invited. Once they have signed up, an admin
-- presses "Make admin" again on the admin page to finish it.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare base text; n text; i int := 1;
begin
  base := left(regexp_replace(trim(coalesce(nullif(trim(new.raw_user_meta_data->>'name'), ''), split_part(new.email, '@', 1))), '[<>\s]+', ' ', 'g'), 36);
  if length(trim(base)) < 1 then base := split_part(new.email, '@', 1); end if;
  n := trim(base);
  while exists (select 1 from public.profiles where lower(name) = lower(n)) and i < 50 loop
    i := i + 1; n := trim(base) || ' ' || i;
  end loop;
  insert into public.profiles (id, name, is_admin) values (new.id, left(n, 40), false)
  on conflict (id) do nothing;
  insert into public.user_data (id) values (new.id) on conflict (id) do nothing;
  return new;   -- invites stay in admin_emails until an admin confirms them
end $$;

create or replace function public.admin_overview() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  return json_build_object(
    'users', coalesce((select json_agg(json_build_object(
        'id', p.id, 'email', u.email, 'name', p.name, 'is_admin', p.is_admin,
        'total', p.total, 'q', p.q, 'games', p.games, 'cats', p.cats, 'created_at', p.created_at) order by p.created_at)
      from public.profiles p join auth.users u on u.id = p.id), '[]'::json),
    'pending', coalesce((select json_agg(json_build_object('email', a.email, 'added_at', a.added_at,
        'signed_up', exists (select 1 from auth.users u where lower(u.email) = a.email)) order by a.added_at)
      from public.admin_emails a), '[]'::json));
end $$;
revoke all on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;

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
      return 'invited';   -- once they sign up, press Make admin again
    end if;
    update public.profiles set is_admin = true where id = tid;
    delete from public.admin_emails where email = e;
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

-- ---------- 3. Names can't copy another student's name ----------
-- Before: two students could both be "Alex Kim" on the leaderboard and in friend search,
-- so someone could pretend to be a classmate.
create or replace function public.set_my_name(new_name text) returns text
language plpgsql security definer set search_path = public as $body$
declare n text := left(regexp_replace(trim(coalesce(new_name, '')), '\s+', ' ', 'g'), 40);
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  if length(n) < 2 then raise exception 'Names need at least 2 characters.'; end if;
  if n ~ '[<>]' then raise exception 'Names can''t contain < or >.'; end if;
  if exists (select 1 from public.profiles where lower(name) = lower(n) and id <> auth.uid()) then
    raise exception 'Another student already uses that name. Add a last initial or a middle name.';
  end if;
  update public.profiles set name = n where id = auth.uid();
  return n;
end
$body$;
revoke all on function public.set_my_name(text) from public, anon;
grant execute on function public.set_my_name(text) to authenticated;

-- ---------- 4. Suggestions (only if your database doesn't have the table yet) ----------
do $sug$
begin
  if to_regclass('public.suggestions') is null then
    create table public.suggestions (
      id          bigint generated always as identity primary key,
      kind        text not null check (kind in ('game', 'question', 'term', 'event', 'other')),
      title       text not null check (char_length(title) between 1 and 300),
      data        jsonb not null default '{}'::jsonb check (pg_column_size(data) < 20000),
      status      text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
      admin_note  text check (char_length(admin_note) <= 300),
      by_name     text,
      created_by  uuid references auth.users(id) on delete cascade default auth.uid(),
      created_at  timestamptz not null default now(),
      reviewed_by uuid references auth.users(id) on delete set null,
      reviewed_at timestamptz
    );
    alter table public.suggestions enable row level security;
    -- students read their own; approved ones are read by everyone (they go into the practice test,
    -- flashcards and games); admins read all
    create policy "Read own, approved, or all as admin" on public.suggestions for select to authenticated
      using (created_by = auth.uid() or status = 'approved' or public.is_admin());
    -- students send pending suggestions as themselves, at most 25 waiting at once
    create policy "Students send suggestions" on public.suggestions for insert to authenticated
      with check (created_by = auth.uid() and status = 'pending' and admin_note is null and reviewed_at is null
                  and (select count(*) from public.suggestions s where s.created_by = auth.uid() and s.status = 'pending') < 25);
    -- students delete their own waiting ones; admins delete any
    create policy "Delete own waiting, or any as admin" on public.suggestions for delete to authenticated
      using ((created_by = auth.uid() and status = 'pending') or public.is_admin());
  end if;
end
$sug$;

-- The sender's name is filled in by the database, so nobody can send a suggestion under someone else's name.
create or replace function public.suggestion_by_name() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.by_name := (select name from public.profiles where id = auth.uid());
  new.created_by := auth.uid();
  return new;
end $$;
do $trg$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'suggestions' and column_name = 'by_name')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'suggestions' and column_name = 'created_by') then
    execute 'drop trigger if exists suggestion_by_name on public.suggestions';
    execute 'create trigger suggestion_by_name before insert on public.suggestions for each row execute function public.suggestion_by_name()';
  end if;
end
$trg$;

-- Only admins change a suggestion's status, through this function.
-- (Skipped if your database already has its own review_suggestion from update 3.)
do $rev$
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'public' and p.proname = 'review_suggestion') then
    execute $f$
      create function public.review_suggestion(sid bigint, new_status text, note text default null) returns text
      language plpgsql security definer set search_path = public as $b$
      begin
        if not public.is_admin() then raise exception 'Admins only'; end if;
        if new_status not in ('pending', 'approved', 'rejected') then raise exception 'Unknown status'; end if;
        update public.suggestions
           set status = new_status, admin_note = left(nullif(trim(coalesce(note, '')), ''), 300),
               reviewed_by = auth.uid(), reviewed_at = now()
         where id = sid;
        if not found then raise exception 'That suggestion no longer exists.'; end if;
        return new_status;
      end $b$;
    $f$;
    execute 'revoke all on function public.review_suggestion(bigint, text, text) from public, anon';
    execute 'grant execute on function public.review_suggestion(bigint, text, text) to authenticated';
  end if;
end
$rev$;

-- ---------- 5. Lock down helper functions ----------
-- These are only meant to be called from inside other functions and policies.
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.require_bcp_email() from public, anon, authenticated;
revoke all on function public.suggestion_by_name() from public, anon, authenticated;
revoke execute on function public.is_admin() from anon;
revoke execute on function public.are_friends(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.is_group_member(uuid) from public, anon, authenticated;
revoke execute on function public.can_use_topic(text) from anon;

notify pgrst, 'reload schema';

select 'Update 5 is in: leaderboard limits, safer admin invites, unique names'
  || case when to_regclass('public.suggestions') is not null then ', suggestions ready.' else '.' end as result;
