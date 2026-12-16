// Checks every text/mark pair LIFEOPS promises in README against WCAG 2 contrast, in both themes.
// Run: node design-system/tools/check-contrast.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const tokens = JSON.parse(readFileSync(join(here, '..', 'project', 'tokens.json'), 'utf8'));
const themes = tokens.color.themes.map((t) => t.id);
const byName = Object.fromEntries(tokens.color.tokens.map((t) => [t.name, t]));

function value(name, theme) {
  const t = byName[name];
  if (!t) throw new Error(`no token ${name}`);
  let v = typeof t.value === 'string' ? t.value : (t.value[theme] ?? t.value[themes[0]]);
  const alias = /^\{(.+)\}$/.exec(v);
  return alias ? value(alias[1], theme) : v;
}
function lum(hex) {
  const h = hex.replace('#', '').slice(0, 6);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

const grounds = ['canvas', 'surface', 'surface-raised', 'surface-sunken'];
const checks = [
  // [fg, grounds[], minimum]
  ['ink', grounds, 4.5],
  ['ink-muted', grounds, 4.5],
  ['ink-faint', ['canvas', 'surface', 'surface-raised'], 4.5],
  ['volt-ink', ['canvas', 'surface', 'surface-raised', 'volt-tint'], 4.5],
  ['on-volt', ['volt'], 4.5],
  ['official', ['canvas', 'surface', 'surface-raised', 'official-tint'], 4.5],
  ['community', ['canvas', 'surface', 'surface-raised', 'community-tint'], 4.5],
  ['ai', ['canvas', 'surface', 'surface-raised', 'ai-tint'], 4.5],
  ['warning', ['canvas', 'surface', 'surface-raised', 'warning-tint'], 4.5],
  ['danger', ['canvas', 'surface', 'surface-raised', 'danger-tint'], 4.5],
  ['ink-inverse', ['surface-inverse'], 4.5],
  ['line-strong', ['canvas', 'surface', 'surface-raised'], 3],
  ['focus', ['canvas', 'surface', 'surface-raised', 'surface-sunken'], 3],
];

let fails = 0;
for (const theme of themes) {
  console.log(`\n── ${theme}`);
  for (const [fg, gs, min] of checks) {
    const row = gs.map((g) => {
      const r = ratio(value(fg, theme), value(g, theme));
      if (r < min) fails++;
      return `${g} ${r.toFixed(2)}${r < min ? ' ✗' : ''}`;
    });
    console.log(`${fg.padEnd(12)} ≥${min}: ${row.join(' · ')}`);
  }
}
console.log(fails ? `\n${fails} pair(s) below their floor` : '\nall pairs pass');
process.exit(fails ? 1 : 0);
