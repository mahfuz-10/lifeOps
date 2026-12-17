// Test accounts for trying LifeOps with many people: blood donors spread over
// Bangladesh, and sign-in links that need no e-mail.
//
//   node scripts/mock-users.mjs create [count]   make them (default 100); safe to run again
//   node scripts/mock-users.mjs list             who they are: group, city, can donate now
//   node scripts/mock-users.mjs link <n>         a one-time sign-in link for mock number n
//   node scripts/mock-users.mjs remove           delete every mock account and its data
//
// Needs VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in app/.env.local. The
// key is read here and never printed. Only accounts made by this script (e-mail
// mockNNN@example.com, marked mock in their metadata) are ever changed or removed.
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split(/\r?\n/)
    .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2].replace(/^["']|["']$/g, '')]),
);
const URL_ = env.VITE_SUPABASE_URL;
const KEY = env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL_ || !KEY) {
  console.error('app/.env.local needs VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (the Secret key). Add it there, then run this again.');
  process.exit(1);
}
const APP = env.LIFEOPS_APP_URL || 'http://localhost:4173';
const db = createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } });

// [city, lat, lng, weight]: more people in the big cities.
const CITIES = [
  ['Dhaka (Mirpur)', 23.81, 90.37, 6], ['Dhaka (Dhanmondi)', 23.75, 90.37, 5], ['Dhaka (Uttara)', 23.87, 90.4, 5],
  ['Dhaka (Gulshan)', 23.79, 90.41, 4], ['Dhaka (Mohammadpur)', 23.76, 90.36, 4], ['Dhaka (Motijheel)', 23.73, 90.42, 3],
  ['Dhaka (Old Dhaka)', 23.71, 90.4, 3], ['Dhaka (Badda)', 23.78, 90.43, 3], ['Savar', 23.85, 90.26, 2],
  ['Gazipur', 24.0, 90.42, 3], ['Narayanganj', 23.62, 90.5, 3], ['Chattogram', 22.36, 91.78, 6],
  ['Cox\'s Bazar', 21.45, 91.98, 2], ['Cumilla', 23.46, 91.18, 3], ['Feni', 23.02, 91.4, 1],
  ['Noakhali', 22.87, 91.1, 1], ['Sylhet', 24.9, 91.87, 4], ['Moulvibazar', 24.48, 91.78, 1],
  ['Rajshahi', 24.37, 88.6, 4], ['Bogura', 24.85, 89.37, 2], ['Pabna', 24.01, 89.24, 1],
  ['Khulna', 22.82, 89.55, 4], ['Jashore', 23.17, 89.21, 2], ['Kushtia', 23.9, 89.12, 1],
  ['Barishal', 22.7, 90.37, 3], ['Patuakhali', 22.36, 90.33, 1], ['Rangpur', 25.75, 89.25, 3],
  ['Dinajpur', 25.63, 88.64, 2], ['Mymensingh', 24.75, 90.41, 3], ['Tangail', 24.25, 89.92, 2],
  ['Faridpur', 23.61, 89.84, 1], ['Brahmanbaria', 23.96, 91.11, 1],
];
// Roughly how blood groups are spread in Bangladesh.
const GROUPS = [['B+', 30], ['O+', 29], ['A+', 24], ['AB+', 9], ['B-', 2.5], ['O-', 2], ['A-', 2], ['AB-', 1.5]];

// The same people every time: a small seeded random.
let seed = 20261217;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (list) => {
  let r = rand() * list.reduce((s, x) => s + x.at(-1), 0);
  for (const x of list) if ((r -= x.at(-1)) < 0) return x;
  return list.at(-1);
};
const pad = (n) => String(n).padStart(3, '0');
const emailOf = (n) => `mock${pad(n)}@example.com`;
const round2 = (x) => Math.round(x * 100) / 100;
const day = (msAgo) => new Date(Date.now() - msAgo).toISOString().slice(0, 10);
const DAY = 86400000;

function person(n) {
  const [city, lat, lng] = pick(CITIES);
  let [group] = pick(GROUPS);
  // a few of each rare group, so they can be tested
  if (n <= 8) group = ['O-', 'A-', 'B-', 'AB-'][(n - 1) % 4];
  const r = rand();
  // a third gave blood in the last 120 days (cannot give yet), some never gave
  const last_donated = r < 0.33 ? day(Math.floor(rand() * 110 + 5) * DAY) : r < 0.75 ? day(Math.floor(rand() * 600 + 125) * DAY) : null;
  return {
    n,
    email: emailOf(n),
    city,
    row: {
      blood_group: group,
      lat: round2(lat + (rand() - 0.5) * 0.04),
      lng: round2(lng + (rand() - 0.5) * 0.04),
      last_donated,
      active: rand() > 0.08, // a few have paused
    },
  };
}

async function mocks() {
  const out = [];
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    out.push(...data.users.filter((u) => u.user_metadata?.mock === true && /^mock\d{3}@example\.com$/.test(u.email ?? '')));
    if (data.users.length < 1000) return out;
  }
}

async function create(count) {
  const have = new Map((await mocks()).map((u) => [u.email, u.id]));
  let made = 0;
  for (let n = 1; n <= count; n++) {
    const p = person(n);
    let id = have.get(p.email);
    if (!id) {
      const { data, error } = await db.auth.admin.createUser({ email: p.email, email_confirm: true, user_metadata: { mock: true, city: p.city } });
      if (error) throw new Error(`${p.email}: ${error.message}`);
      id = data.user.id;
      made++;
    }
    const { error } = await db.from('donors').upsert({ user_id: id, ...p.row, updated_at: new Date().toISOString() });
    if (error) throw new Error(`${p.email} donor row: ${error.message}`);
    process.stdout.write(`\r${n}/${count}`);
  }
  console.log(`\nDone: ${made} new, ${count - made} already there. All are donors. "list" shows them.`);
}

async function list() {
  const users = await mocks();
  const { data, error } = await db.from('donors').select('user_id, blood_group, last_donated, active').in('user_id', users.map((u) => u.id));
  if (error) throw error;
  const byId = new Map(data.map((d) => [d.user_id, d]));
  const rows = users
    .map((u) => ({ u, d: byId.get(u.id) }))
    .sort((a, b) => a.u.email.localeCompare(b.u.email))
    .map(({ u, d }) => {
      const ready = d && d.active && (!d.last_donated || Date.now() - Date.parse(d.last_donated) >= 120 * DAY);
      return `${u.email.slice(4, 7)}  ${(d?.blood_group ?? '-').padEnd(3)}  ${(u.user_metadata.city ?? '').padEnd(20)}  ${!d?.active ? 'paused' : ready ? 'can give' : `gave ${d.last_donated}`}`;
    });
  console.log(`#    grp  city                  status\n${rows.join('\n')}\n${users.length} mock accounts.`);
}

async function link(n) {
  const num = Number(n);
  if (!Number.isInteger(num) || num < 1) throw new Error('Give the mock number, e.g. link 7');
  const { data, error } = await db.auth.admin.generateLink({ type: 'magiclink', email: emailOf(num), options: { redirectTo: `${APP}/` } });
  if (error) throw error;
  console.log(`Sign in as ${emailOf(num)} (one use, about an hour). Open it in a private window to stay signed in as yourself elsewhere:\n${data.properties.action_link}`);
}

async function remove() {
  const users = await mocks();
  for (const [i, u] of users.entries()) {
    const { error } = await db.auth.admin.deleteUser(u.id);
    if (error) throw new Error(`${u.email}: ${error.message}`);
    process.stdout.write(`\r${i + 1}/${users.length}`);
  }
  console.log(`\nRemoved ${users.length} mock accounts and their data.`);
}

const [cmd, arg] = process.argv.slice(2);
const run = { create: () => create(Math.min(Number(arg) || 100, 500)), list, link: () => link(arg), remove }[cmd];
if (!run) {
  console.log('Use: create [count] | list | link <n> | remove');
  process.exit(1);
}
run().catch((e) => {
  console.error(`\n${e.message ?? e}`);
  process.exit(1);
});
