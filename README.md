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

Phase 1 is complete: onboarding, guest mode, own plans with templates, real vault files, reminders and calendar export, paper expiry reminders, printable plan checklists (PDF), undo and plan editing, install and offline support, light and dark themes, English and Bangla, and account backup and restore. SOS lists the nearest real hospitals, blood banks, pharmacies, police and fire stations anywhere in Bangladesh (OpenStreetMap, with Google Maps), using the phone's location or the area in the profile. Notice reading with AI, sign-in and sync, and the LifeOps donor network come next.
