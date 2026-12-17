# LifeOps

**From notice to done.** LifeOps turns official paperwork (admissions, passports, licences, jobs, hospital visits) into clear step-by-step plans, keeps your documents ready in one vault, reminds you before every deadline, and stands by you in an emergency.

English by default, with full Bangla (বাংলা) support.

## Run it

```bash
cd app
npm install
npm run dev      # development server
npm run build    # production build in app/dist
npm run preview  # serve the production build
```

## What's inside

- `app/` — the web app (Vite, React 19, React Router, PWA). Works offline and installs on a phone.
- `design-system/` — the earlier design exploration (superseded by the Shapla Aurora design in `app/`).

## Privacy

Everything stays on the device: profile, plans and vault files live in the browser (localStorage and IndexedDB). Nothing is sent to a server. Users can download a backup file and restore it on another device.

## Status

Phase 1 is complete: onboarding, guest mode, own plans with templates, real vault files, reminders and calendar export, paper expiry reminders, printable plan checklists (PDF), undo and plan editing, install and offline support, light and dark themes, English and Bangla, and account backup and restore. SOS lists the nearest real hospitals, blood banks, pharmacies, police and fire stations anywhere in Bangladesh (OpenStreetMap, with Google Maps), using the phone's location or the area in the profile. Phase 2 has started: AI notice reading. A photo or PDF of a notice goes to a small server endpoint (/api/notice), which asks Claude to read it and returns a plan (deadline, fee, papers, steps, other dates, who can apply, and what to double-check). Sign-in and sync, and the LifeOps donor network come next.

### Turning on AI notice reading

1. Copy app/.env.example to app/.env.local and set GEMINI_API_KEY (free, from aistudio.google.com) or ANTHROPIC_API_KEY (paid). With both, Gemini is used unless NOTICE_PROVIDER=claude. On Gemini's free tier Google may have people review what is sent, so the app asks users to send public notices only.
2. Run npm run build and npm run preview (or npm run dev). The same endpoint runs on Vercel from app/api/notice.ts; set the same key in the Vercel project settings.
3. Without a key the app says so plainly and offers to make the plan by hand. LIFEOPS_NOTICE_MOCK=1 returns a sample answer for testing.
4. Each device (IP) can read 15 notices and ask 60 questions a day, and the server 500 calls in all (LIFEOPS_LIMIT_NOTICE, LIFEOPS_LIMIT_ASK, LIFEOPS_LIMIT_TOTAL). Before going public, also set a spend limit in the Anthropic Console.

### Putting it online (Vercel)

app/vercel.json is ready: set the project root to app, add GEMINI_API_KEY (or ANTHROPIC_API_KEY) in the project settings and deploy. HTTPS also makes "Install app" work on phones.

- A Vercel function accepts at most 4.5 MB per request. Photos are shrunk to fit; a PDF over about 3 MB is refused with a clear message.
- The daily limits count per server instance there, so also set a monthly spend limit in the Anthropic Console.
- The privacy page is at /privacy (Settings → Privacy).

### Sign-in, sync, notifications, SMS and the donor network (optional, Supabase)

Off until configured: the Account sheet then shows "Sign in and sync" instead of "Soon".

1. Create a Supabase project. In SQL Editor, run app/supabase/schema.sql.
2. Authentication → Email: keep e-mail sign-in on. In Email Templates → Magic Link, put the code in the message, e.g. `Your LifeOps code: {{ .Token }}`, so people get a 6-digit code.
3. In app/.env.local (and in Vercel): VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY for the app; SUPABASE_SERVICE_ROLE_KEY for the server only.
4. SMS: set SMS_API_URL (your gateway, as a template) or SMS_PROVIDER=console to test, and CRON_SECRET. On Vercel the daily cron (app/vercel.json, 03:00 UTC = 9 am in Bangladesh) sends due reminders.
5. Notifications and the donor network: make a VAPID key pair once (in app/: `node -e "import('web-push').then(w => console.log(w.generateVAPIDKeys()))"`) and set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT (e.g. mailto:you@example.com). Push reminders come the night before (9 pm) and 2 hours before every date, so the sender must run every 10 minutes: Vercel's free plan runs the cron only once a day, so use the pg_cron snippet at the end of app/supabase/schema.sql (or a 10-minute cron on Vercel Pro). Limits are listed in app/.env.example (BLOOD_*).

How it works: data and files are encrypted on the device with the user's sync password (PBKDF2 + AES-GCM) before upload, so the server cannot read them. A forgotten sync password cannot be recovered; the device keeps its own data. SMS needs the phone number and the short message on the server in plain text, only while SMS is on. Each person gets at most 20 SMS a month and 3 verification codes a day.

Donor network: a donor is stored with blood group, last donation date and a location rounded on the phone to about 1 km; no name or number. A request (group, hospital or area, note) goes by push to up to 30 donors within 10 km whose group fits and who last gave 120 or more days ago. Each donor gets at most 3 requests a day, each person can ask 3 times a day, and a request stays open for 24 hours. A donor who taps "I can give" shares a number, which only the person asking sees. On iPhone, push needs LifeOps added to the Home Screen (iOS 16.4 or later).

### Tests

npm test runs the unit tests (Vitest): reading a notice into a plan, dates, paper expiry, plan progress and the daily limits. On Windows, run it from a path with an upper-case drive letter (D:\…, not d:\…), or Vitest loads itself twice and finds no tests.
