// Compiles project/tokens.json to CSS custom properties, laid out like the design-system page compiles it.
// Used for local preview checks and by the web app. Run: node design-system/tools/build-tokens-css.mjs [out.css]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const t = JSON.parse(readFileSync(join(here, '..', 'project', 'tokens.json'), 'utf8'));
const out = process.argv[2] || join(here, '.out', 'tokens.css');

const themes = t.color.themes.map((x) => x.id);
const first = themes[0];
const val = (v, theme) => {
  const raw = typeof v === 'string' ? v : (v[theme] ?? v[first]);
  const alias = /^\{(.+)\}$/.exec(raw);
  return alias ? `var(--${alias[1]})` : raw;
};
const perTheme = [...t.color.tokens, ...(t.shadow?.tokens || [])];

let css = `/* ${t.name} — generated from tokens.json */\n`;
for (const theme of themes) {
  const sel = theme === first ? `:root, [data-theme="${theme}"]` : `[data-theme="${theme}"]`;
  const lines = perTheme
    .filter((tok) => theme === first || typeof tok.value !== 'string')
    .map((tok) => `  --${tok.name}: ${val(tok.value, theme)};`);
  css += `${sel} {\n${lines.join('\n')}\n}\n`;
}
const flat = Object.entries(t)
  .filter(([k, v]) => !['color', 'type', 'shadow', 'name', 'version'].includes(k) && v && Array.isArray(v.tokens))
  .flatMap(([, v]) => v.tokens.map((tok) => `  --${tok.name}: ${tok.value};`));
const fams = Object.entries(t.type.families).map(([k, v]) => `  --font-${k}: ${v};`);
css += `:root {\n${[...flat, ...fams].join('\n')}\n}\n`;
for (const g of t.type.groups) {
  for (const s of g.styles) {
    const fam = s.family || g.family;
    const decl = [`font-family: var(--font-${fam})`, `font-size: ${s.fontSize}`, `line-height: ${s.lineHeight}`, `font-weight: ${s.fontWeight}`];
    if (s.letterSpacing) decl.push(`letter-spacing: ${s.letterSpacing}`);
    css += `.${s.name} { ${decl.join('; ')}; }\n`;
  }
}
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, css);
console.log(`wrote ${out} (${css.length} bytes)`);
