// LIFEOPS logo generator — every logo file is built from these numbers, so all versions stay identical.
// Run: node design-system/tools/build-logos.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, '..', 'project', 'assets', 'Logos');
mkdirSync(OUT, { recursive: true });

// ── Brand inks ────────────────────────────────────────────────────────────
export const C = {
  abyss: '#060b09', // night canvas
  night: '#0c1311', // app-icon ground
  ink: '#0b1411', // text on paper
  paper: '#f4f2ec', // paper canvas
  snow: '#eef2ec', // text on night
  volt: '#c8f25c', // the signal
};

// ── The mark "Orbit": a route (L) bends around a station (O) holding the signal dot ──
// 64 grid · stroke 6 (= wordmark) · station: squircle 26×26, corner r10 · route: concentric bend r22
// (route radius = station corner 10 + 6 stroke + 6 gap) · visual box 45×45, centred on (32,32)
const MARK = {
  route: 'M13 13V29a22 22 0 0 0 22 22H51',
  station: 'M35 13H41a10 10 0 0 1 10 10V29a10 10 0 0 1-10 10H35a10 10 0 0 1-10-10V23a10 10 0 0 1 10-10Z',
  node: { cx: 38, cy: 26, r: 4.6 },
  stroke: 6,
  box: { x: 10, y: 10, w: 44, h: 44 }, // visual bounds
};

function markGroup({ line, node, ring, stroke = MARK.stroke, nodeR = MARK.node.r }) {
  const n = MARK.node;
  const ringAttr = ring ? ` stroke="${ring}" stroke-width="2"` : '';
  return `<path d="${MARK.route}" fill="none" stroke="${line}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="${MARK.station}" fill="none" stroke="${line}" stroke-width="${stroke}" stroke-linejoin="round"/>` +
    `<circle cx="${n.cx}" cy="${n.cy}" r="${nodeR}" fill="${node}"${ringAttr}/>`;
}

// ── The wordmark: LIFEOPS drawn as rail lines (cap height 40, stroke 6) ────
const LETTERS = {
  L: { d: 'M3 3V27a10 10 0 0 0 10 10H27', w: 30 },
  I: { d: 'M3 3V37', w: 6 },
  F: { d: 'M3 37V13a10 10 0 0 1 10-10H27M3 20H22', w: 30 },
  E: { d: 'M27 3H13a10 10 0 0 0-10 10V27a10 10 0 0 0 10 10H27M3 20H22', w: 30 },
  O: { d: 'M15 3H25a12 12 0 0 1 12 12V25a12 12 0 0 1-12 12H15a12 12 0 0 1-12-12V15a12 12 0 0 1 12-12Z', w: 40, dot: { cx: 20, cy: 20, r: 5 } },
  P: { d: 'M3 37V13a10 10 0 0 1 10-10H20.5a8.5 8.5 0 0 1 0 17H3', w: 32 },
  S: { d: 'M30 3H12.5a8.5 8.5 0 0 0 0 17H21.5a8.5 8.5 0 0 1 0 17H4', w: 33, left: 1 },
};
// Optical gaps after each letter (open shapes sit tighter)
const SEQ = [['L', 8], ['I', 12], ['F', 9], ['E', 12], ['O', 12], ['P', 9], ['S', 0]];
const WSTROKE = 6;

function wordGroup({ line, dot, ring }) {
  let x = 0;
  let out = '';
  for (const [ch, gap] of SEQ) {
    const g = LETTERS[ch];
    const ox = x - (g.left || 0);
    out += `<path transform="translate(${ox} 0)" d="${g.d}" fill="none" stroke="${line}" stroke-width="${WSTROKE}" stroke-linecap="round" stroke-linejoin="round"/>`;
    if (g.dot && dot) {
      const r = ring ? `stroke="${ring}" stroke-width="2"` : '';
      out += `<circle cx="${ox + g.dot.cx}" cy="${g.dot.cy}" r="${g.dot.r}" fill="${dot}" ${r}/>`;
    }
    x = ox + g.w + (g.left || 0) + gap;
  }
  return { svg: out, width: x };
}

const WORD = wordGroup({ line: '#000' });
const WORD_W = WORD.width; // 262

function svg(w, h, body, title) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${title}"><title>${title}</title>${body}</svg>\n`;
}

// Lockup: the mark at 1:1 (same 6-unit stroke as the letters), 44 tall, centred on the 40-unit caps.
const MARK_W = MARK.box.w;
const LOCK_GAP = 16;
const LOCK_H = MARK.box.h;

function lockup({ line, node, ring, dot, dotRing }) {
  const m = `<g transform="translate(${-MARK.box.x} ${-MARK.box.y})">${markGroup({ line, node, ring })}</g>`;
  const w = wordGroup({ line, dot, ring: dotRing });
  const x = MARK_W + LOCK_GAP;
  return { body: m + `<g transform="translate(${x} ${(LOCK_H - 40) / 2})">${w.svg}</g>`, width: Math.ceil(x + w.width) };
}

const files = {};

// Marks
files['lifeops-mark-night.svg'] = svg(64, 64, markGroup({ line: C.snow, node: C.volt }), 'LIFEOPS mark');
files['lifeops-mark-paper.svg'] = svg(64, 64, markGroup({ line: C.ink, node: C.volt, ring: C.ink }), 'LIFEOPS mark');
files['lifeops-mark-mono-ink.svg'] = svg(64, 64, markGroup({ line: C.ink, node: C.ink }), 'LIFEOPS mark');
files['lifeops-mark-mono-snow.svg'] = svg(64, 64, markGroup({ line: C.snow, node: C.snow }), 'LIFEOPS mark');

// Wordmarks
const wNight = wordGroup({ line: C.snow, dot: C.volt });
const wPaper = wordGroup({ line: C.ink, dot: C.volt, ring: C.ink });
const wInk = wordGroup({ line: C.ink, dot: C.ink });
files['lifeops-wordmark-night.svg'] = svg(WORD_W, 40, wNight.svg, 'LIFEOPS');
files['lifeops-wordmark-paper.svg'] = svg(WORD_W, 40, wPaper.svg, 'LIFEOPS');
files['lifeops-wordmark-mono-ink.svg'] = svg(WORD_W, 40, wInk.svg, 'LIFEOPS');

// Horizontal lockups
const lNight = lockup({ line: C.snow, node: C.volt, dot: C.volt });
const lPaper = lockup({ line: C.ink, node: C.volt, ring: C.ink, dot: C.volt, dotRing: C.ink });
const lInk = lockup({ line: C.ink, node: C.ink, dot: C.ink });
const lSnow = lockup({ line: C.snow, node: C.snow, dot: C.snow });
files['lifeops-lockup-night.svg'] = svg(lNight.width, LOCK_H, lNight.body, 'LIFEOPS');
files['lifeops-lockup-paper.svg'] = svg(lPaper.width, LOCK_H, lPaper.body, 'LIFEOPS');
files['lifeops-lockup-mono-ink.svg'] = svg(lInk.width, LOCK_H, lInk.body, 'LIFEOPS');
files['lifeops-lockup-mono-snow.svg'] = svg(lSnow.width, LOCK_H, lSnow.body, 'LIFEOPS');

// App icons: 64 tile, corner 14.5 (iOS-like squircle ratio), mark at 82%
function appIcon(bg, line, node, ring, k = 0.82, extra = {}) {
  const inner = markGroup({ line, node, ring, ...extra });
  const tx = 32 - 32 * k;
  return svg(64, 64, `<rect width="64" height="64" rx="14.5" fill="${bg}"/><g transform="translate(${tx.toFixed(3)} ${tx.toFixed(3)}) scale(${k})">${inner}</g>`, 'LIFEOPS app icon');
}
files['lifeops-app-icon-night.svg'] = appIcon(C.night, C.snow, C.volt);
files['lifeops-app-icon-volt.svg'] = appIcon(C.volt, C.ink, C.ink);

// Favicon: heavier pen (8) and a bigger dot so it survives 16px
files['lifeops-favicon.svg'] = appIcon(C.night, C.snow, C.volt, undefined, 0.96, { stroke: 8, nodeR: 5.6 });

for (const [name, text] of Object.entries(files)) writeFileSync(join(OUT, name), text);
console.log(`wrote ${Object.keys(files).length} files to ${OUT}`);
console.log({ WORD_W, MARK_W: MARK_W.toFixed(2), lockupW: lNight.width });
