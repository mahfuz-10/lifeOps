-- LifeOps cloud: sign-in, encrypted sync, SMS and push reminders, blood donor network.
-- Paste this whole file into Supabase → SQL Editor → Run. Safe to run again.
--
-- What the server can read:
--   vaults / storage "vault": nothing. The app encrypts everything on the phone
--     with the user's sync password (AES-GCM, key from PBKDF2) before upload.
--   sms_settings / sms_reminders: the phone number and the reminder text, in
--     plain text, because the server has to send them. Only for users who turn
--     SMS on; unsent reminders are replaced whenever the plans change.
--   push_subs / push_reminders: the device's push address and the reminder text,
--     for users who turn notifications on.
--   donors: blood group, last donation date and a location rounded on the phone
--     to about 1 km. No name, no number. Only the server reads it, to match requests.
--   blood_requests / blood_offers: the place a request is for (a hospital or
--     area), and the number a donor chooses to share when they say yes.

-- ---------- encrypted app state, one row per user ----------
create table if not exists public.vaults (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data text not null,           -- base64 AES-GCM ciphertext of the app state
  iv text not null,             -- base64, 12 bytes
  salt text not null,           -- base64, PBKDF2 salt for the sync password
  "check" text not null,        -- encrypted known text: tells a wrong password apart
  device text,
  updated_at timestamptz not null default now()
);
alter table public.vaults enable row level security;

drop policy if exists "own vault" on public.vaults;
create policy "own vault" on public.vaults
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ---------- encrypted files (vault papers, notices) ----------
insert into storage.buckets (id, name, public, file_size_limit)
values ('vault', 'vault', false, 26214400)
on conflict (id) do nothing;

drop policy if exists "own files read" on storage.objects;
drop policy if exists "own files write" on storage.objects;
drop policy if exists "own files update" on storage.objects;
drop policy if exists "own files delete" on storage.objects;
create policy "own files read" on storage.objects for select to authenticated
  using (bucket_id = 'vault' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own files write" on storage.objects for insert to authenticated
  with check (bucket_id = 'vault' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own files update" on storage.objects for update to authenticated
  using (bucket_id = 'vault' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own files delete" on storage.objects for delete to authenticated
  using (bucket_id = 'vault' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- SMS: the verified number ----------
-- Written only by the server (service role), after the user enters the code
-- sent to the number. Users can read their own row.
create table if not exists public.sms_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  phone text not null,           -- 8801XXXXXXXXX
  verified boolean not null default false,
  code_hash text,
  code_expires timestamptz,
  code_tries int not null default 0,
  codes_day date,
  codes_sent int not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.sms_settings enable row level security;

drop policy if exists "read own sms settings" on public.sms_settings;
create policy "read own sms settings" on public.sms_settings
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "remove own sms settings" on public.sms_settings;
create policy "remove own sms settings" on public.sms_settings
  for delete to authenticated using (user_id = auth.uid());

-- the code hash never leaves the server: users may read only these columns
revoke select on public.sms_settings from authenticated, anon;
grant select (user_id, phone, verified, updated_at) on public.sms_settings to authenticated;

-- ---------- SMS: reminders waiting to be sent ----------
create table if not exists public.sms_reminders (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  key text not null,             -- e.g. "<plan id>:d3"
  send_at timestamptz not null,
  body text not null check (char_length(body) <= 300),
  sent_at timestamptz,
  error text,
  unique (user_id, key)
);
create index if not exists sms_reminders_due on public.sms_reminders (send_at) where sent_at is null;
alter table public.sms_reminders enable row level security;

drop policy if exists "read own reminders" on public.sms_reminders;
create policy "read own reminders" on public.sms_reminders
  for select to authenticated using (user_id = auth.uid());

-- reminders only for a verified number, and never more than 60 waiting
drop policy if exists "add own reminders" on public.sms_reminders;
create policy "add own reminders" on public.sms_reminders
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and sent_at is null
    and exists (select 1 from public.sms_settings s where s.user_id = auth.uid() and s.verified)
    and (select count(*) from public.sms_reminders r where r.user_id = auth.uid() and r.sent_at is null) < 60
  );

drop policy if exists "remove own unsent reminders" on public.sms_reminders;
create policy "remove own unsent reminders" on public.sms_reminders
  for delete to authenticated using (user_id = auth.uid() and sent_at is null);

-- ---------- push: one row per device that turned notifications on ----------
create table if not exists public.push_subs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  lang text not null default 'en' check (lang in ('en', 'bn')),
  created_at timestamptz not null default now()
);
create index if not exists push_subs_user on public.push_subs (user_id);
alter table public.push_subs enable row level security;

drop policy if exists "own push devices" on public.push_subs;
create policy "own push devices" on public.push_subs
  for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and (select count(*) from public.push_subs p where p.user_id = auth.uid()) < 10
  );

-- ---------- push: reminders waiting to be sent (same rules as SMS) ----------
create table if not exists public.push_reminders (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  key text not null,
  send_at timestamptz not null,
  title text not null check (char_length(title) <= 120),
  body text not null check (char_length(body) <= 300),
  url text not null default '/' check (url like '/%' and char_length(url) <= 200),
  stale_at timestamptz,          -- not sent after this (the date itself has come)
  sent_at timestamptz,
  error text,
  unique (user_id, key)
);
alter table public.push_reminders add column if not exists stale_at timestamptz;
create index if not exists push_reminders_due on public.push_reminders (send_at) where sent_at is null;
alter table public.push_reminders enable row level security;

drop policy if exists "read own push reminders" on public.push_reminders;
create policy "read own push reminders" on public.push_reminders
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "add own push reminders" on public.push_reminders;
create policy "add own push reminders" on public.push_reminders
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and sent_at is null
    and (select count(*) from public.push_reminders r where r.user_id = auth.uid() and r.sent_at is null) < 120
  );

drop policy if exists "remove own unsent push reminders" on public.push_reminders;
create policy "remove own unsent push reminders" on public.push_reminders
  for delete to authenticated using (user_id = auth.uid() and sent_at is null);

-- ---------- blood donor network ----------
-- A donor's own row: written by the app, read by the server when matching.
create table if not exists public.donors (
  user_id uuid primary key references auth.users (id) on delete cascade,
  blood_group text not null check (blood_group in ('A+','A-','B+','B-','AB+','AB-','O+','O-')),
  lat numeric(5, 2) not null check (lat between 20.3 and 26.8),
  lng numeric(5, 2) not null check (lng between 87.9 and 92.8),
  last_donated date,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);
create index if not exists donors_near on public.donors (blood_group, lat, lng) where active;
alter table public.donors enable row level security;

drop policy if exists "own donor row" on public.donors;
create policy "own donor row" on public.donors
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Requests are made only by the server (it checks the daily limit and finds
-- the donors). The person asking can read their own.
create table if not exists public.blood_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  blood_group text not null,
  lat numeric(5, 2) not null,
  lng numeric(5, 2) not null,
  place text not null check (char_length(place) <= 80),
  note text check (char_length(note) <= 200),
  matched int not null default 0,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  closed_at timestamptz
);
create index if not exists blood_requests_user on public.blood_requests (user_id, created_at desc);
alter table public.blood_requests enable row level security;

drop policy if exists "read own blood requests" on public.blood_requests;
create policy "read own blood requests" on public.blood_requests
  for select to authenticated using (user_id = auth.uid());

-- Which donors a request reached (server only).
create table if not exists public.blood_matches (
  request_id uuid not null references public.blood_requests (id) on delete cascade,
  donor_id uuid not null references auth.users (id) on delete cascade,
  km numeric(5, 1) not null,
  created_at timestamptz not null default now(),
  primary key (request_id, donor_id)
);
create index if not exists blood_matches_donor on public.blood_matches (donor_id, created_at desc);
alter table public.blood_matches enable row level security;

-- A donor's "yes", with the number they chose to share (server only).
create table if not exists public.blood_offers (
  request_id uuid not null references public.blood_requests (id) on delete cascade,
  donor_id uuid not null references auth.users (id) on delete cascade,
  blood_group text,
  km numeric(5, 1),
  phone text not null,
  created_at timestamptz not null default now(),
  primary key (request_id, donor_id)
);
alter table public.blood_offers enable row level security;
-- blood_matches and blood_offers have no policies: only the server (service role) reads or writes them.

-- ---------- who may touch which table ----------
-- Newer Supabase projects give no table rights by default. The rules above
-- (row level security) still decide which rows; these say which tables at all.
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant select, insert, update, delete on public.vaults, public.push_subs, public.donors to authenticated;
grant select, insert, delete on public.sms_reminders, public.push_reminders to authenticated;
grant delete on public.sms_settings to authenticated;
grant select (user_id, phone, verified, updated_at) on public.sms_settings to authenticated;
grant select on public.blood_requests to authenticated;

-- ---------- sending on time ----------
-- Reminders come the night before (9 pm) and 2 hours before each date, so the
-- sender has to run often. Vercel's free plan runs app/vercel.json's cron only
-- once a day, so let Supabase call it every 10 minutes instead. After the app is
-- online, put in its address and your CRON_SECRET, then run these lines:
--
--   create extension if not exists pg_cron;
--   create extension if not exists pg_net;
--   select cron.schedule('lifeops-reminders', '*/10 * * * *', $$
--     select net.http_get(
--       url := 'https://YOUR-APP.vercel.app/api/sms-cron',
--       headers := jsonb_build_object('Authorization', 'Bearer YOUR_CRON_SECRET'))
--   $$);
--
-- To stop it:  select cron.unschedule('lifeops-reminders');
