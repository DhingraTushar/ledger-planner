# Ledger 2 · Personal Planner

Tasks and recurring lectures, grades with CPI/SPI, exams with a study planner, wellbeing,
reminders, budget with subscriptions and bill splitting, achievements and monthly reports,
all on one shared calendar.

- **Cloud sync** through your own free Supabase project: sign in on any device and your data is there. Changes show up on your other open devices within a second or two.
- **Works offline**: everything is also kept on the device. Edits made offline sync when you reconnect.
- **Installable app** on Windows, Linux and iPad (it's a Progressive Web App), or just use it in the browser.

---

## 1. Run it on this computer

Needs Node.js 18+ (`node --version`).

```bash
cd ledger-planner
npm install
npm run dev
```

Open http://localhost:5173. Without cloud keys it runs in **device-only mode**, which is handy to try it out.

## 2. Cloud setup (Supabase, free, about 5 minutes, once)

1. Go to https://supabase.com, sign up, and click **New project**. Pick any name, a database password (store it in your password manager) and the region closest to you (e.g. Mumbai).
2. When it's ready, open **SQL Editor → New query**, paste the whole of [`supabase/schema.sql`](supabase/schema.sql) and click **Run**. This creates one table, `records`, where each user can only ever read and write their own rows (Row Level Security).
3. Open **Project Settings → API** and copy the **Project URL** and the **anon public** key.
4. In this folder, copy `.env.example` to `.env` and paste both values:
   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJhbGciOi...
   ```
   The anon key is meant to be public. Row Level Security is what protects your data. Never put the `service_role` key here.
5. Restart `npm run dev`, click **Create account**, and confirm the email Supabase sends you.
6. In Supabase **Authentication → URL Configuration**, set **Site URL** to the address you'll host the app at (step 3 below), and add `http://localhost:5173` under **Redirect URLs**. That way confirmation and password-reset links come back to the app.

> If you'd rather not rebuild with a `.env`, you can paste the URL and key in **Settings → Account & sync** on each device instead.

## 3. Put it online (so every device can reach it)

Any static host works. Three free options:

- **Netlify Drop (no account set-up beyond sign-in):** run `npm run build`, then drag the `dist` folder onto https://app.netlify.com/drop. You get a URL like `https://ledger-xyz.netlify.app`.
- **Vercel / Cloudflare Pages:** push this folder to a GitHub repo and import it. Build command `npm run build`, output folder `dist`, and add the two `VITE_SUPABASE_*` variables in the host's environment settings.
- Your own server: serve `dist/` with any web server. Send `index.html` for unknown paths.

After deploying, update the **Site URL** in Supabase (step 2.6), and if you use Google Calendar sync, add the new URL as an authorised JavaScript origin in Google Cloud.

## Letting friends use it with their own database

Anyone can use the hosted site with **their own free Supabase project**, so their data never touches yours:
on the sign-in screen they press **Use your own database instead** and follow the four steps shown
(create a project, run the setup SQL with the Copy button, set the Site URL, paste the Project URL and
publishable key). The app checks the details before switching, then they press **Create account**.
The choice is saved per device; **Settings → Switch to the shared Ledger** undoes it.

Alternatively, invite them to the shared database (Supabase → Authentication → Users → Invite user).
Their records are private to their account in the app, but the database owner can see them in Supabase.

Google Calendar sync on the hosted site uses the owner's Google client, so a friend's Gmail must be added as a
test user there, or they paste their own OAuth Client ID in Settings (with this site's address as an origin).

## 4. Install it as an app

| Device | How |
|---|---|
| **Windows** (Chrome or Edge) | Open your Ledger URL → install icon in the address bar (or ⋮ → *Install Ledger*). It gets a Start-menu entry and its own window. |
| **Linux** (Chrome, Chromium, Edge, Brave) | Same as Windows. Firefox runs it fine as a website but can't install it. |
| **iPad** (Safari) | Open the URL → Share → **Add to Home Screen**. Required for notifications on iPad. |
| **Android** (Chrome) | Open the URL → ⋮ → **Add to Home screen** / **Install app**. Opens full-screen with the phone layout. |

Updates install themselves: a new version loads the next time you open the app.

## 5. Moving over from the first Ledger

**Settings → Your data → Import backup / old Ledger file**, then choose the old `planner-sync.json`
(download it from Google Drive, or take it from your synced folder). Tasks and lectures, budget,
debts, courses, habits, sleep, workouts, reflections and your categories all come across. Old
colours are mapped onto the new colour-blind-safe palette.

If you only ever used the old copy without sync, its data lives in that browser's storage.
Open the old app, open the console (F12), run
`copy(JSON.stringify(Object.fromEntries(['planner-data-v2','budget-data-v1','academic-data-v1','wellbeing-data-v1','reminders-data-v1'].map(k=>[k,localStorage.getItem(k)]))))`,
paste the result into a file named `old.json`, and import that.

---

## What's new compared with the first Ledger

**New features**
- Real cloud sync with sign-in (per-item merging, live updates, no 45-second polling, no “unverified app” screen)
- Offline mode and installable app
- **Search everything** with Ctrl/⌘ K or `/` (tasks, expenses, courses, assessments, exams, debts, reflections, journal notes), which also runs commands
- **Quick add** in plain language: `Lab report fri 5pm 2h #academics !high`, `DSA lecture every mon wed 9:30am 1h`, `Pay mess fee monthly 5th`, `120 lunch #food`
- **Notifications** for timed tasks, reminders, exams and a daily check-in nudge
- **Exams & study planner**: countdowns, prep-hour targets, and study blocks placed in your free time at the time of day you prefer
- **Grade history, SPI and CPI**: semesters, final letter grades, IIT Bombay (AA–FR) or generic 10-point scale, the score you need on the rest of a course, and trend charts
- **Recurring expenses** (rent, mess, subscriptions) logged automatically on due dates, and **bill splitting** that creates the debts for you
- **Trash with Undo**: every delete can be undone from the toast, and items stay restorable for 30 days
- **CSV export** (tasks, expenses, grades, wellbeing) and one-click full JSON backup / restore
- Dark mode (follows the system or set manually), and phone/iPad layouts with a bottom tab bar
- Daily / every-N-weeks / monthly repeats (not just weekly), plus drag-to-reschedule in Week and Month
- Two new badges: *Well Prepared* and *Habit Hero*

**Fixes to things in the old version**
- A failed storage read could replace real data with sample data, and the sample data was then saved over your real data. Sample data is now only added when you ask for it.
- XP and level could *go down* (perfect days only counted for 90 days, budget days reset monthly). XP now counts your whole history.
- Attendance counted today's lecture as missed before it started. Only sessions whose time has passed count now.
- Habits, check-ins and reflections were today/this-week only. They can now be filled in for earlier days and weeks.
- Blocking browser pop-ups (alert/confirm/prompt) were replaced with in-app dialogs that work well on iPad.
- Categories can be renamed, and courses linked to them follow along.
- Overdue one-time tasks now show on the Dashboard with “Move all to today”.
- Google Calendar sync asked for a permission that can't create calendars. It now has the right scope, and skipped sessions sync as exceptions.
- Charts use a palette checked for colour-vision deficiency, with hover tooltips.
- Achievement pop-ups appear once, not again on every device and every load.

## Keyboard shortcuts

`Ctrl/⌘ K` or `/` search · `n` new task · `r` new reminder · `e` log expense · `1`–`9` switch screens · `Esc` closes dialogs

## Google Calendar sync (optional)

1. https://console.cloud.google.com → new project → **APIs & Services → Library** → enable **Google Calendar API**.
2. **OAuth consent screen** → External → add yourself as a test user.
3. **Credentials → Create credentials → OAuth client ID → Web application**, and add your Ledger URL(s) (and `http://localhost:5173`) under **Authorised JavaScript origins**.
   For this deployment the origins are `https://dhingratushar.github.io` and `http://localhost:5173` (origins never include a path).
4. Paste the Client ID in **Settings → Google Calendar sync** and connect. It's saved in your synced settings, so other devices only need to click Connect.

Google sign-ins last about an hour and end when the page reloads; the app then shows a **Reconnect** banner, and one click resumes and re-syncs everything.

Google will show “Google hasn't verified this app”. That's expected for a personal OAuth client: choose Advanced → continue, but only if the app name is the one you created.

## Known limits

- Notifications only fire while Ledger is open (a tab, or the installed app in the background). True closed-app push needs a small server. Until then, Google Calendar sync gives you phone alerts for timed items.
- If two devices edit the *same* item while both are offline, the later sync wins for that item. Edits to different items always merge.
- The free Supabase tier pauses a project after a week with no activity at all. Opening the app counts as activity, and you can un-pause it from the dashboard.

## Project layout

```
src/
  data/       store.js (local-first sync engine), supabase.js, hooks.js, actions.js, idb.js
  lib/        date, recurrence, grades, derived stats, study planner, subscriptions, quick add, notifications, gcal, exporters
  components/ ui widgets, task rows & timeline, modals, quick add, command palette, toasts/dialogs
  views/      Dashboard, Planner (week/month/tasks), Grades, Wellbeing, Money (reminders/budget), Progress (achievements/report), Settings, Auth
supabase/schema.sql
```
