# Grade A

A study hub for students with @bcp.org emails. After signing in, students see their courses as rounded boxes they can open or pin (⋮ menu). Inside a course, each unit has notes, key terms, the clickable timeline, games, flashcards, a practice test and a leaderboard. Right now there are three courses: **Rhetoric** (Debate Bible, drills with voice recording, practice rounds with flows, NYPDL motions, card grader, extemp, speech reader, grades vs. effort, study sessions), plus **AP U.S. History, Unit 5 (1844–1890)** and **CP Biology**, with seven units from the CP Biology BCP FlexBook (Intro to Biology, Evolution, Chemistry of Biology, Cells, Cell Processes, Genetics and Ecology). Each Biology unit has notes, key terms, flashcards, a practice test, seven games (the timeline games become "put the process in order" games) and the leaderboard. Biology study content lives in the `BIO.unit({...})` blocks inside `content.js`.

It's plain HTML, CSS and JavaScript with no build step. It installs on a phone or computer like an app and works offline after the first visit.

## Grade A 2 (this version)

### What changed

- **Dark blue, white and red, with a top bar.** Every page has a dark-blue bar across the top: the **Grade A** logo (now a bold modern sans, Space Grotesk), a **Messages** button, a **notifications bell**, a **Home** button and your **profile**. No left sidebar.
- **Home opens to your courses.** After signing in you land on: the leaderboard (top of the board plus your own row), then your course boxes. Course boxes are deep-blue cards with a red underline, and you can still pin one to the top with the **⋮** button. A "Jump back in" bar reopens the exact page you were last on, and a day-streak counter sits up top.
- **Notifications bell = announcements + messages.** The bell shows admin announcements and new study-group messages together, with a red count for anything unread. Opening a message jumps to that group's chat.
- **Messages button** on the top bar opens Friends & study groups, with its own unread count.
- **Profile menu** (top right) lets you change your name and change your password, and both actually take effect. Change-password asks for your current password first. (Name and password changes work in the live site and in device-only mode.)
- **In a course,** a menu bar under the top bar switches between its pages (notes, timeline, games, practice test, and so on).
- **Faster.** `index.html` used to be one ~940 KB file; it's now split into `styles.css`, `unit.js`, `content.js` and `app.js`, which the browser caches separately. The page-open animation is **off by default**; turn it on in the profile menu.
- **Security fixes** (run `grade-a-update-5.sql`, see below).

### Upgrading from Grade A 1

1. In Supabase, open **SQL Editor → New query**, paste all of `grade-a-update-5.sql`, and click **Run**. It keeps every account, point, group and message. Running it twice is safe.
2. In your GitHub repo, replace `index.html`, `sw.js` and `manifest.webmanifest`, and add `styles.css`, `unit.js`, `content.js`, `app.js` and `grade-a-update-5.sql`. Keep `config.js`, `supabase.js`, the icons and the `img` folder you already have.
3. Push. Installed copies pick up the new version on their next visit (the service worker cache is now `grade-a-v9`).

### What update 5 fixes

- **Unlimited leaderboard points.** Before, a student could call `record_activity` in a loop from the browser console and farm points. The database now has daily limits:
  - 400 counted practice answers a day
  - a test only counts after 5 new answers, at most 20 tests a day
  - each game at most 40 times a day, with at least 10 seconds between finished games
  - at most 15 new categories a day
  - a game an admin turned off earns nothing

  Anything over a limit is accepted but earns 0 points, and the app quietly corrects the points it shows. You can change the limits at the top of `record_activity` in the file.
- **Admin invites could be grabbed.** Before, if an admin invited `teacher@bcp.org` before that person had an account, whoever signed up with that email first became an admin. With "Confirm email" off, anyone can type any `@bcp.org` address. Now an invite waits: once the person has signed up, the admin page shows **Signed up** next to their email with a **Make admin** button. Check it's really them, then press it.
- **Copycat names.** Two students can no longer use the same name. Before, someone could rename themselves to match a classmate on the leaderboard and in friend search. New accounts with a taken name get a number added, and `<` and `>` are removed from names.
- **Suggestions.** The `suggestions` table and `review_suggestion` function are created if your database doesn't have them yet. Only admins can approve. Each student can have at most 25 waiting. The sender's name is filled in by the database, so nobody can send a suggestion under someone else's name.
- Helper functions that were never meant to be called directly (`handle_new_user`, `are_friends`, `is_group_member`, …) can no longer be called from the browser.


### A ready-made admin account for checking the site

Want to look over everything, including the Admin page, without making your own account admin first?

- **On the live (Supabase) site:** run `grade-a-admin-account.sql` in the Supabase SQL Editor. It makes an admin login, `checker@bcp.org` with password `GradeACheck2026!` (change these at the top of the file first). Sign in with it. Delete the account in **Authentication → Users** when you're done.
- **In the preview / device-only mode:** `checker@bcp.org` is already listed as an admin in `GA_CONFIG.admins` in `app.js`. Create an account with that email and any 8-character password, and you'll have the Admin page. This line is ignored on the real Supabase site (there, admins live in the database), so it's safe to leave in; remove it from `app.js` if you'd rather.

### Still on your list

- **Turn email confirmation on.** As long as "Confirm email" is off, anyone can create an account with an `@bcp.org` address they don't own. Connect an email service (see "Email confirmation" below) and turn it back on. Update 5 limits the damage, but this closes the hole.
- Game scores are still worked out in the browser, so a determined student can still fake a score up to each game's cap, within the daily limits above.

## Features carried over from Grade A 1

- **Sign-in screen titled Grade A.** Create an account with a name, a school email that must end in `@bcp.org`, and a password (8+ characters). The browser offers to save the password, and "Keep me signed in" keeps you signed in on that device.
- **Course boxes** after sign-in. Tap a box to open it; the ⋮ button pins it to the top. Unit boxes inside a course work the same way.
- **Sidebar and top bar on every page.** The sidebar has Home, Friends & groups, Suggest, Admin and your courses; the top bar shows where you are, announcements and the account menu (Leaderboard, Page animations on/off, Sign out, Delete account).
- **Unit 5 is split into pages.** The unit opens on its own **Timeline** page (search plus the clickable 1844–1877 timeline). Everything else is grouped in the menu bar:
  - **Notes:** Big picture, Ch 12, Ch 13, Ch 14, The West
  - **Terms & tables:** Key terms, Terms timeline, Laws, Elections, Court cases, Battles, People, Numbers, Full chronology
  - **Sources:** Historians, Sources & images, Exam tips
  - **Practice:** Flashcards, MCQ strategy, Practice test, SAQ & DBQ
  - **Games:** Arcade, Category builder
  - **Leaderboard**

  Search on the Timeline page still searches every page at once.
- **3D page animation** (off by default in Grade A 2; turn it on in the account menu). Opening a page plays a short 3D animation: an 1863 Union flag with 35 stars flies in and waves, and then the page name appears. Tap or press any key to skip it. It can be turned off in the account menu, and it never plays when the device is set to reduce motion.
- **Arcade with 7 games:**
  - Categories: Category Blitz, Odd One Out
  - Memorization: Memory Flip, Term Rush, Who Am I?
  - Timeline: Which Came First?, Timeline Builder

  Timed games have streak multipliers and time penalties. Your best score for each game is saved.
- **Leaderboard ranks performance,** with Overall, Practice tests, Games and Categories tabs:
  - Practice tests: 2 points per correct answer, plus a 10-point bonus for scoring 80% or better on a test
  - Games: the points you score
  - Categories: 25 points for each new category that passes the relevance check (10 if it overlaps an existing one)

  Points per item are set in `GA_CONFIG` near the top of the Grade A script in `index.html`.
- **Categories need an explanation.** A new category can't be saved without a "why does this category exist?" explanation. The explanation is checked first: if the page is opened inside claude.ai, Claude checks it, and anywhere else Grade A's built-in checker does. The check confirms the explanation actually connects the terms, flags categories that overlap existing ones, and blocks duplicates and off-topic ones.
- **Admins** can publish official categories that everyone on the device sees. To make someone an admin, add their email to `admins:[]` in `GA_CONFIG`.
- **Delete account** in the account menu. You re-enter your password, then the account and all of its progress, categories, pins and leaderboard spot are removed from the device.
- Each student's progress is kept separately.

## Shared accounts and leaderboard (Supabase)

Grade A runs in one of two modes:

- **Shared mode (Supabase connected):** one account works on every device. The leaderboard shows every student, @bcp.org is enforced by the database itself, and study progress, pins and settings follow you between devices.
- **Device-only mode (config.js left empty):** accounts, progress and the leaderboard stay on each device.

### Set up Supabase (about 10 minutes, free)

1. Go to supabase.com, sign up, and create a **New project** (any name; pick the region closest to you; save the database password somewhere safe).
2. Open **SQL Editor → New query**, paste the whole of `supabase-setup.sql`, and click **Run**. Then do the same with `grade-a-update-2.sql`, `grade-a-update-4.sql` and `grade-a-update-5.sql`, in that order.
3. In **Authentication**, open the **Email** sign-in provider and turn **Confirm email** off for now. Supabase's built-in email service only sends 2 emails an hour, and only to members of your Supabase team, so classmates would never get a confirmation email. See "Email confirmation" below for turning it back on.
4. In **Authentication → URL Configuration**, set **Site URL** to your Vercel link.
5. In **Project Settings → API Keys**, copy the **Project URL** and the **Publishable key** (`sb_publishable_...`) into `config.js`. Never put the **secret** key (`sb_secret_...`) or `service_role` key in the app.
6. Publish the folder again.
7. Create your own account in Grade A, then make yourself an admin. In SQL Editor, run:

   ```sql
   update public.profiles set is_admin = true
   where id = (select id from auth.users where email = 'you@bcp.org');
   ```

### What the database enforces

- Only emails ending in `@bcp.org` can create an account, even if someone bypasses the app.
- Students can see everyone's name and points, but only their own progress and settings. Emails aren't shown on the leaderboard.
- Points only change through the database's own `record_activity` function, which decides what each activity is worth and caps game scores. Scores are still worked out in the student's browser, so a determined student with coding skills could fake game results within those caps. For a class leaderboard that's usually fine.
- **Delete account** removes the login, points and progress.

### Email confirmation and "Forgot your password?"

Both need email. To turn them on, connect an email service in **Authentication → SMTP Settings**; Resend, Postmark and SendGrid have free tiers. Then turn **Confirm email** back on. After that:

- new students get a confirmation link, which proves they own the @bcp.org address
- "Forgot your password?" sends a reset link

Until then, if a student forgets their password, you can delete their account in **Authentication → Users** and they can sign up again.

## Put it on GitHub Pages

1. Create a new repository on GitHub (for example `grade-a`).
2. Upload everything in this folder, keeping the folder structure (`index.html`, `styles.css`, `unit.js`, `content.js`, `app.js`, `config.js`, `supabase.js`, `sw.js`, `manifest.webmanifest`, the icons, `img/`, `.github/`, `.nojekyll`). The `.github` and `.nojekyll` items are hidden on some computers; upload with Git if they don't show up.
3. In the repository, open **Settings → Pages** and set **Source** to **GitHub Actions**.
4. The included workflow deploys the site on every push to `main`. It goes live at `https://<your-username>.github.io/<repo-name>/`.

```bash
cd "Grade A"
git init
git add .
git commit -m "Grade A"
git branch -M main
git remote add origin https://github.com/<your-username>/<repo-name>.git
git push -u origin main
```

## Put it on Vercel

Drag the whole folder onto vercel.com/drop, or connect it to a GitHub repository in Vercel so every push updates the same link. No build settings are needed.

## Run it locally

Serve the folder; sign-in needs `http://localhost` or `https`:

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Updating

After editing any of `index.html`, `styles.css`, `unit.js`, `content.js` or `app.js`, change `CACHE` in `sw.js` (for example `grade-a-v9`) so installed copies pick up the new version. Notes and APUSH study content are in `index.html` and `unit.js`; Biology and Rhetoric content is in `content.js` (the `BIO.unit({...})` blocks and `window.RHET`); the app itself is in `app.js`; the look is in `styles.css` (the Grade A 2 skin is the last section).


## Friends, study groups and calls

Students can change their display name, find classmates by name, send friend requests, and make study groups with chat, planned sessions and built-in calls (audio, video, screen sharing, up to 6 people, browser to browser). These need `grade-a-update-4.sql` to have been run in Supabase. Run `grade-a-update-5.sql` after it. Practice recordings stay on the device they were made on.