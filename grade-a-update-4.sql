-- Grade A update 4: editable names, friends, study groups (chat, sessions, calls) and Rhetoric storage.
-- Adds new tables and functions only. Existing accounts, points and settings are not changed.
-- Every new table is locked (row level security on, no direct policies). Students reach them only
-- through the functions below, which check who is asking.

-- ---------- 1. Editable names ----------
create or replace function public.set_my_name(new_name text) returns text
language plpgsql security definer set search_path = public as $body$
declare n text := left(regexp_replace(trim(coalesce(new_name, '')), '\s+', ' ', 'g'), 40);
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  if length(n) < 2 then raise exception 'Names need at least 2 characters.'; end if;
  if n ~ '[<>]' then raise exception 'Names can''t contain < or >.'; end if;
  update public.profiles set name = n where id = auth.uid();
  return n;
end
$body$;

-- ---------- 2. Friends ----------
create table if not exists public.friendships (
  requester uuid not null references public.profiles(id) on delete cascade,
  addressee uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  primary key (requester, addressee),
  check (requester <> addressee)
);
create unique index if not exists friendships_one_per_pair
  on public.friendships (least(requester, addressee), greatest(requester, addressee));
alter table public.friendships enable row level security;

create or replace function public.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $body$
  select exists (select 1 from public.friendships
                 where status = 'accepted'
                   and ((requester = a and addressee = b) or (requester = b and addressee = a)));
$body$;

create or replace function public.search_students(q text) returns json
language plpgsql stable security definer set search_path = public as $body$
declare me uuid := auth.uid(); term text := trim(coalesce(q, ''));
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if length(term) < 2 then return '[]'::json; end if;
  term := replace(replace(replace(term, '\', '\\'), '%', '\%'), '_', '\_');
  return coalesce((
    select json_agg(r order by r.name) from (
      select p.id, p.name, (p.test_pts + p.game_pts + p.cat_pts) as total,
             coalesce((select case when f.status = 'accepted' then 'friend'
                                   when f.requester = me then 'sent' else 'received' end
                       from public.friendships f
                       where (f.requester = me and f.addressee = p.id) or (f.requester = p.id and f.addressee = me)), 'none') as rel
      from public.profiles p
      where p.id <> me and p.name ilike '%' || term || '%'
      order by p.name limit 20) r), '[]'::json);
end
$body$;

create or replace function public.friend_request(target uuid) returns text
language plpgsql security definer set search_path = public as $body$
declare me uuid := auth.uid(); ex public.friendships;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if target is null or target = me then raise exception 'You can''t friend yourself.'; end if;
  if not exists (select 1 from public.profiles where id = target) then raise exception 'That student doesn''t have an account anymore.'; end if;
  select * into ex from public.friendships
   where (requester = me and addressee = target) or (requester = target and addressee = me);
  if found then
    if ex.status = 'accepted' then return 'friends'; end if;
    if ex.requester = target then  -- they already asked you: accept it
      update public.friendships set status = 'accepted', responded_at = now() where requester = target and addressee = me;
      return 'friends';
    end if;
    return 'sent';
  end if;
  if (select count(*) from public.friendships where requester = me and status = 'pending') >= 50 then
    raise exception 'You have 50 friend requests waiting. Wait for some answers first.';
  end if;
  insert into public.friendships (requester, addressee) values (me, target);
  return 'sent';
end
$body$;

create or replace function public.friend_respond(other uuid, accept boolean) returns text
language plpgsql security definer set search_path = public as $body$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if accept then
    update public.friendships set status = 'accepted', responded_at = now()
     where requester = other and addressee = me and status = 'pending';
    if not found then raise exception 'That friend request is gone.'; end if;
    return 'friends';
  end if;
  delete from public.friendships where requester = other and addressee = me and status = 'pending';
  return 'declined';
end
$body$;

create or replace function public.friend_remove(other uuid) returns text
language plpgsql security definer set search_path = public as $body$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.'; end if;
  delete from public.friendships
   where (requester = me and addressee = other) or (requester = other and addressee = me);
  return 'removed';
end
$body$;

-- ---------- 3. Study groups ----------
create table if not exists public.study_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 60),
  topic text not null default '' check (length(topic) <= 300),
  course text not null default '' check (length(course) <= 40),
  owner uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.group_members (
  group_id uuid not null references public.study_groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  status text not null default 'invited' check (status in ('invited', 'member')),
  invited_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create table if not exists public.group_messages (
  id bigint generated always as identity primary key,
  group_id uuid not null references public.study_groups(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  body text not null check (length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists group_messages_by_group on public.group_messages (group_id, id desc);
create table if not exists public.group_sessions (
  id bigint generated always as identity primary key,
  group_id uuid not null references public.study_groups(id) on delete cascade,
  title text not null check (length(trim(title)) between 2 and 100),
  topic text not null default '' check (length(topic) <= 500),
  course text not null default '' check (length(course) <= 40),
  starts_at timestamptz not null,
  minutes int not null default 60 check (minutes between 5 and 480),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.study_groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_messages enable row level security;
alter table public.group_sessions enable row level security;

create or replace function public.is_group_member(g uuid) returns boolean
language sql stable security definer set search_path = public as $body$
  select exists (select 1 from public.group_members where group_id = g and user_id = auth.uid() and status = 'member');
$body$;

create or replace function public.group_create(gname text, gtopic text, gcourse text) returns uuid
language plpgsql security definer set search_path = public as $body$
declare me uuid := auth.uid(); gid uuid;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if length(trim(coalesce(gname, ''))) < 2 then raise exception 'Give the group a name (at least 2 characters).'; end if;
  if (select count(*) from public.study_groups where owner = me) >= 20 then raise exception 'You can run up to 20 groups.'; end if;
  insert into public.study_groups (name, topic, course, owner)
  values (left(trim(gname), 60), left(trim(coalesce(gtopic, '')), 300), left(coalesce(gcourse, ''), 40), me)
  returning id into gid;
  insert into public.group_members (group_id, user_id, role, status, invited_by) values (gid, me, 'owner', 'member', me);
  return gid;
end
$body$;

create or replace function public.group_update(g uuid, gname text, gtopic text, gcourse text) returns text
language plpgsql security definer set search_path = public as $body$
begin
  if not exists (select 1 from public.study_groups where id = g and owner = auth.uid()) then
    raise exception 'Only the group''s owner can change it.'; end if;
  if length(trim(coalesce(gname, ''))) < 2 then raise exception 'Give the group a name (at least 2 characters).'; end if;
  update public.study_groups set name = left(trim(gname), 60), topic = left(trim(coalesce(gtopic, '')), 300), course = left(coalesce(gcourse, ''), 40) where id = g;
  return 'saved';
end
$body$;

create or replace function public.group_invite(g uuid, target uuid) returns text
language plpgsql security definer set search_path = public as $body$
declare me uuid := auth.uid();
begin
  if not public.is_group_member(g) then raise exception 'Only group members can invite people.'; end if;
  if not public.are_friends(me, target) then raise exception 'You can only invite your friends.'; end if;
  if exists (select 1 from public.group_members where group_id = g and user_id = target) then return 'already'; end if;
  if (select count(*) from public.group_members where group_id = g) >= 30 then raise exception 'Groups can have up to 30 people.'; end if;
  insert into public.group_members (group_id, user_id, role, status, invited_by) values (g, target, 'member', 'invited', me);
  return 'invited';
end
$body$;

create or replace function public.group_respond(g uuid, accept boolean) returns text
language plpgsql security definer set search_path = public as $body$
begin
  if accept then
    update public.group_members set status = 'member' where group_id = g and user_id = auth.uid() and status = 'invited';
    if not found then raise exception 'That invite is gone.'; end if;
    return 'joined';
  end if;
  delete from public.group_members where group_id = g and user_id = auth.uid() and status = 'invited';
  return 'declined';
end
$body$;

create or replace function public.group_leave(g uuid) returns text
language plpgsql security definer set search_path = public as $body$
declare me uuid := auth.uid(); nxt uuid;
begin
  if not exists (select 1 from public.group_members where group_id = g and user_id = me) then return 'gone'; end if;
  delete from public.group_members where group_id = g and user_id = me;
  if exists (select 1 from public.study_groups where id = g and owner = me) then
    select user_id into nxt from public.group_members where group_id = g and status = 'member' order by created_at limit 1;
    if nxt is null then delete from public.study_groups where id = g; return 'deleted'; end if;
    update public.study_groups set owner = nxt where id = g;
    update public.group_members set role = 'owner' where group_id = g and user_id = nxt;
  end if;
  return 'left';
end
$body$;

create or replace function public.group_remove_member(g uuid, target uuid) returns text
language plpgsql security definer set search_path = public as $body$
begin
  if not exists (select 1 from public.study_groups where id = g and owner = auth.uid()) then raise exception 'Only the group''s owner can remove people.'; end if;
  if target = auth.uid() then raise exception 'Use Leave group instead.'; end if;
  delete from public.group_members where group_id = g and user_id = target;
  return 'removed';
end
$body$;

create or replace function public.group_post(g uuid, msg text) returns bigint
language plpgsql security definer set search_path = public as $body$
declare me uuid := auth.uid(); nid bigint; t text := trim(coalesce(msg, ''));
begin
  if not public.is_group_member(g) then raise exception 'Only group members can post.'; end if;
  if length(t) = 0 then raise exception 'Type a message first.'; end if;
  if (select count(*) from public.group_messages where user_id = me and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'Slow down a little: 20 messages a minute is the limit.'; end if;
  insert into public.group_messages (group_id, user_id, body) values (g, me, left(t, 2000)) returning id into nid;
  return nid;
end
$body$;

create or replace function public.group_delete_message(mid bigint) returns text
language plpgsql security definer set search_path = public as $body$
begin
  delete from public.group_messages m
   where m.id = mid and (m.user_id = auth.uid()
     or exists (select 1 from public.study_groups s where s.id = m.group_id and s.owner = auth.uid()));
  return 'deleted';
end
$body$;

create or replace function public.group_session_add(g uuid, stitle text, stopic text, scourse text, sstart timestamptz, smin int) returns bigint
language plpgsql security definer set search_path = public as $body$
declare nid bigint;
begin
  if not public.is_group_member(g) then raise exception 'Only group members can plan sessions.'; end if;
  if sstart is null then raise exception 'Pick a date and time.'; end if;
  if (select count(*) from public.group_sessions where group_id = g and starts_at > now()) >= 50 then raise exception 'This group already has 50 upcoming sessions.'; end if;
  insert into public.group_sessions (group_id, title, topic, course, starts_at, minutes, created_by)
  values (g, left(trim(coalesce(stitle, '')), 100), left(trim(coalesce(stopic, '')), 500), left(coalesce(scourse, ''), 40), sstart, coalesce(smin, 60), auth.uid())
  returning id into nid;
  return nid;
end
$body$;

create or replace function public.group_session_delete(sid bigint) returns text
language plpgsql security definer set search_path = public as $body$
begin
  delete from public.group_sessions s
   where s.id = sid and (s.created_by = auth.uid()
     or exists (select 1 from public.study_groups g where g.id = s.group_id and g.owner = auth.uid()));
  return 'deleted';
end
$body$;

-- Everything the Friends & Groups page needs, in one call.
create or replace function public.my_social() returns json
language plpgsql stable security definer set search_path = public as $body$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.'; end if;
  return json_build_object(
    'friends', coalesce((select json_agg(json_build_object('id', p.id, 'name', p.name, 'total', p.test_pts + p.game_pts + p.cat_pts) order by p.name)
       from public.friendships f join public.profiles p on p.id = case when f.requester = me then f.addressee else f.requester end
       where f.status = 'accepted' and me in (f.requester, f.addressee)), '[]'::json),
    'incoming', coalesce((select json_agg(json_build_object('id', p.id, 'name', p.name, 'at', f.created_at) order by f.created_at desc)
       from public.friendships f join public.profiles p on p.id = f.requester
       where f.addressee = me and f.status = 'pending'), '[]'::json),
    'outgoing', coalesce((select json_agg(json_build_object('id', p.id, 'name', p.name, 'at', f.created_at) order by f.created_at desc)
       from public.friendships f join public.profiles p on p.id = f.addressee
       where f.requester = me and f.status = 'pending'), '[]'::json),
    'groups', coalesce((select json_agg(json_build_object(
         'id', g.id, 'name', g.name, 'topic', g.topic, 'course', g.course, 'owner', g.owner,
         'my_status', gm.status, 'my_role', gm.role,
         'invited_by', (select name from public.profiles where id = gm.invited_by),
         'members', (select json_agg(json_build_object('id', p.id, 'name', p.name, 'role', m.role, 'status', m.status) order by m.role desc, p.name)
                     from public.group_members m join public.profiles p on p.id = m.user_id where m.group_id = g.id),
         'next_session', (select json_build_object('id', s.id, 'title', s.title, 'starts_at', s.starts_at)
                          from public.group_sessions s where s.group_id = g.id and s.starts_at + make_interval(mins => s.minutes) > now()
                          order by s.starts_at limit 1)
       ) order by g.name)
       from public.group_members gm join public.study_groups g on g.id = gm.group_id
       where gm.user_id = me), '[]'::json));
end
$body$;

-- One group's chat and planned sessions. Members only.
create or replace function public.group_feed(g uuid) returns json
language plpgsql stable security definer set search_path = public as $body$
begin
  if not public.is_group_member(g) then raise exception 'Only group members can see this group.'; end if;
  return json_build_object(
    'messages', coalesce((select json_agg(x order by x.id) from (
        select m.id, m.user_id, coalesce(p.name, 'Former member') as name, m.body, m.created_at
        from public.group_messages m left join public.profiles p on p.id = m.user_id
        where m.group_id = g order by m.id desc limit 150) x), '[]'::json),
    'sessions', coalesce((select json_agg(json_build_object('id', s.id, 'title', s.title, 'topic', s.topic, 'course', s.course,
         'starts_at', s.starts_at, 'minutes', s.minutes, 'by', coalesce(p.name, 'Former member'), 'mine', s.created_by = auth.uid()) order by s.starts_at)
        from public.group_sessions s left join public.profiles p on p.id = s.created_by
        where s.group_id = g and s.starts_at + make_interval(mins => s.minutes) > now() - interval '1 day'), '[]'::json));
end
$body$;

-- ---------- 4. Live channels for group chat pings and calls ----------
-- Channels are named 'grp:<group id>' and 'call:<group id>' and are private:
-- only members of that group can listen or send.
create or replace function public.can_use_topic(t text) returns boolean
language plpgsql stable security definer set search_path = public as $body$
declare gid uuid;
begin
  if t is null or not (t like 'grp:%' or t like 'call:%') then return false; end if;
  begin gid := split_part(t, ':', 2)::uuid; exception when others then return false; end;
  return public.is_group_member(gid);
end
$body$;

do $body$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'realtime' and table_name = 'messages') then
    execute 'drop policy if exists "Group members can listen" on realtime.messages';
    execute 'drop policy if exists "Group members can send" on realtime.messages';
    execute 'create policy "Group members can listen" on realtime.messages for select to authenticated using (public.can_use_topic(realtime.topic()))';
    execute 'create policy "Group members can send" on realtime.messages for insert to authenticated with check (public.can_use_topic(realtime.topic()))';
  end if;
end
$body$;

-- ---------- 5. Rhetoric: each student's own rounds, flows, cards, extemp, articles and logs ----------
create table if not exists public.rhet_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('round', 'card', 'extemp', 'article', 'drill', 'session', 'motion')),
  title text not null default '' check (length(title) <= 300),
  data jsonb not null default '{}'::jsonb check (pg_column_size(data) < 300000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists rhet_items_by_user on public.rhet_items (user_id, updated_at desc);
alter table public.rhet_items enable row level security;

create or replace function public.rhet_list() returns json
language sql stable security definer set search_path = public as $body$
  select coalesce(json_agg(json_build_object('id', id, 'kind', kind, 'title', title, 'data', data, 'created_at', created_at, 'updated_at', updated_at) order by updated_at desc), '[]'::json)
  from public.rhet_items where user_id = auth.uid();
$body$;

create or replace function public.rhet_save(rid uuid, rkind text, rtitle text, rdata jsonb) returns uuid
language plpgsql security definer set search_path = public as $body$
declare me uuid := auth.uid(); nid uuid;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if rid is not null then
    update public.rhet_items set title = left(coalesce(rtitle, ''), 300), data = coalesce(rdata, '{}'::jsonb), updated_at = now()
     where id = rid and user_id = me returning id into nid;
    if nid is not null then return nid; end if;
  end if;
  if (select count(*) from public.rhet_items where user_id = me) >= 3000 then raise exception 'You have 3,000 saved Rhetoric items. Delete some old ones first.'; end if;
  insert into public.rhet_items (id, user_id, kind, title, data)
  values (coalesce(rid, gen_random_uuid()), me, rkind, left(coalesce(rtitle, ''), 300), coalesce(rdata, '{}'::jsonb))
  returning id into nid;
  return nid;
end
$body$;

create or replace function public.rhet_delete(rid uuid) returns text
language plpgsql security definer set search_path = public as $body$
begin
  delete from public.rhet_items where id = rid and user_id = auth.uid();
  return 'deleted';
end
$body$;

-- ---------- 6. Permissions: signed-in students may call these; nobody else ----------
do $body$
declare f text;
begin
  foreach f in array array[
    'set_my_name(text)', 'search_students(text)', 'friend_request(uuid)', 'friend_respond(uuid,boolean)', 'friend_remove(uuid)',
    'group_create(text,text,text)', 'group_update(uuid,text,text,text)', 'group_invite(uuid,uuid)', 'group_respond(uuid,boolean)',
    'group_leave(uuid)', 'group_remove_member(uuid,uuid)', 'group_post(uuid,text)', 'group_delete_message(bigint)',
    'group_session_add(uuid,text,text,text,timestamptz,integer)', 'group_session_delete(bigint)', 'my_social()', 'group_feed(uuid)',
    'rhet_list()', 'rhet_save(uuid,text,text,jsonb)', 'rhet_delete(uuid)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end
$body$;

notify pgrst, 'reload schema';

select 'Update 4 is in. New tables: ' ||
  (select string_agg(t, ', ') from unnest(array['friendships','study_groups','group_members','group_messages','group_sessions','rhet_items']) t
   where to_regclass('public.' || t) is not null) as result;