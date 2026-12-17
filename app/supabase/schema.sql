-- LifeOps cloud: sign-in, encrypted sync and SMS reminders.
-- Paste this whole file into Supabase → SQL Editor → Run. Safe to run again.
--
-- What the server can read:
--   vaults / storage "vault": nothing. The app encrypts everything on the phone
--     with the user's sync password (AES-GCM, key from PBKDF2) before upload.
--   sms_settings / sms_reminders: the phone number and the reminder text, in
--     plain text, because the server has to send them. Only for users who turn
--     SMS on; unsent reminders are replaced whenever the plans change.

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
