-- =====================================================================
-- Grade A: make a ready-to-use admin account to check the site.
-- For the LIVE site (Supabase connected). Paste into Supabase > SQL Editor > New query.
-- Change the email and password on the next three lines if you like, then Run.
-- Running it again just resets the password and keeps the account an admin.
-- Run supabase-setup.sql (and the updates) first.
-- =====================================================================
create extension if not exists pgcrypto;

do $$
declare
  admin_email text := 'checker@bcp.org';      -- must end in @bcp.org
  admin_pass  text := 'GradeACheck2026!';     -- change this, then tell no one you don't trust
  admin_name  text := 'Site Checker';
  uid uuid;
begin
  select id into uid from auth.users where lower(email) = lower(admin_email);

  if uid is null then
    -- create the login, already email-confirmed so you can sign in right away
    uid := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
    values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated',
        lower(admin_email), crypt(admin_pass, gen_salt('bf')), now(), now(), now(),
        '{"provider":"email","providers":["email"]}'::jsonb,
        jsonb_build_object('name', admin_name));
    -- the matching identity row that email sign-in needs
    insert into auth.identities (id, user_id, provider_id, identity_data, provider,
        last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), uid, uid::text,
        jsonb_build_object('sub', uid::text, 'email', lower(admin_email)), 'email',
        now(), now(), now());
  else
    -- account already exists: just (re)set its password and confirm it
    update auth.users
       set encrypted_password = crypt(admin_pass, gen_salt('bf')),
           email_confirmed_at = coalesce(email_confirmed_at, now())
     where id = uid;
  end if;

  -- give it a Grade A profile and make it an admin
  insert into public.profiles (id, name, is_admin) values (uid, admin_name, true)
    on conflict (id) do update set is_admin = true;
  insert into public.user_data (id) values (uid) on conflict (id) do nothing;
  delete from public.admin_emails where email = lower(admin_email);

  raise notice 'Admin ready: % (password set)', admin_email;
end $$;

-- If anything above errors on your Supabase version, use the reliable way instead:
--   1. Open Grade A, press Create account, and sign up with checker@bcp.org and a password.
--   2. Run this one line:
--        update public.profiles set is_admin = true
--        where id = (select id from auth.users where email = 'checker@bcp.org');
