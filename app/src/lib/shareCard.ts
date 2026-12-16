// A plan as one picture, to send on WhatsApp or Messenger: the last date, fee,
// progress and papers, readable at a glance on any phone.
import { bn, bnNum, dayDiff, dayMonth } from './bn';
import { tr } from './i18n';
import type { PlanView } from '../state/derive';

const W = 1080;
const H = 1350;
const FONT = "'Anek Bangla Variable', 'Anek Bangla', 'Noto Sans Bengali', system-ui, sans-serif";

/** wraps text to the width; returns the lines, at most `max` (the last one ends with …) */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, max: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width <= width || !line) line = next;
    else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  if (lines.length > max) {
    const cut = lines.slice(0, max);
    let last = cut[max - 1];
    while (last && ctx.measureText(`${last}…`).width > width) last = last.slice(0, -1);
    cut[max - 1] = `${last}…`;
    return cut;
  }
  return lines;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export async function planPicture(v: PlanView, now: number): Promise<Blob | null> {
  const plan = v.plan;
  await Promise.all([document.fonts.load(`700 60px ${FONT}`), document.fonts.load(`500 30px ${FONT}`)]).catch(() => undefined);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  // aurora background
  ctx.fillStyle = '#06070F';
  ctx.fillRect(0, 0, W, H);
  const glow = (x: number, y: number, r: number, color: string) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(6,7,15,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  };
  glow(140, 120, 620, 'rgba(46,242,192,0.30)');
  glow(980, 260, 560, 'rgba(139,123,255,0.32)');
  glow(860, 1280, 640, 'rgba(255,111,181,0.20)');

  const X = 80;
  const inner = W - X * 2;
  let y = 120;
  ctx.textBaseline = 'alphabetic';

  // label
  ctx.font = `600 30px ${FONT}`;
  ctx.fillStyle = '#2EF2C0';
  ctx.fillText((plan.label || tr('প্ল্যান', 'Plan')).toUpperCase(), X, y);
  y += 78;

  // title
  ctx.font = `700 68px ${FONT}`;
  ctx.fillStyle = '#FFFFFF';
  for (const l of wrap(ctx, `${plan.title}${plan.titleAccent ? ` ${plan.titleAccent}` : ''}`, inner, 3)) {
    ctx.fillText(l, X, y);
    y += 84;
  }
  y += 26;

  // last date card
  const left = dayDiff(plan.deadline, now);
  const leftText =
    plan.deadline < now
      ? tr('সময় শেষ', 'Closed')
      : left <= 0
        ? tr('আজই শেষ দিন', 'Last day is today')
        : tr(`আর ${bn(left)} দিন বাকি`, `${left} ${left === 1 ? 'day' : 'days'} left`);
  roundRect(ctx, X, y, inner, 230, 36);
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.font = `500 32px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.fillText(tr('শেষ তারিখ', 'Last date'), X + 44, y + 70);
  ctx.font = `700 84px ${FONT}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(dayMonth(plan.deadline), X + 44, y + 165);
  ctx.font = `600 34px ${FONT}`;
  ctx.fillStyle = left <= 3 && plan.deadline >= now ? '#FF8A7A' : '#2EF2C0';
  ctx.textAlign = 'right';
  ctx.fillText(leftText, X + inner - 44, y + 165);
  ctx.textAlign = 'left';
  y += 230 + 34;

  // fee and progress
  const half = (inner - 24) / 2;
  const tile = (x: number, label: string, value: string) => {
    roundRect(ctx, x, y, half, 170, 32);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fill();
    ctx.font = `500 30px ${FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillText(label, x + 36, y + 62);
    ctx.font = `700 54px ${FONT}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(value, x + 36, y + 132);
  };
  tile(X, tr('আবেদন ফি', 'Fee'), plan.fee ? tr(`${bnNum(plan.fee)} টাকা`, `Tk ${bnNum(plan.fee)}`) : tr('নেই', 'None'));
  tile(X + half + 24, tr('ধাপ শেষ', 'Steps done'), tr(`${bn(v.done)}/${bn(v.total)}`, `${v.done} of ${v.total}`));
  y += 170 + 76;

  // papers
  const papers = [...new Set(v.steps.flatMap((s) => [...s.papers.map((p) => p.doc.title), ...(s.bring ?? [])]))];
  if (papers.length) {
    ctx.font = `600 32px ${FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText(tr('যা লাগবে', 'You will need'), X, y);
    y += 56;
    ctx.font = `500 36px ${FONT}`;
    for (const p of papers.slice(0, 5)) {
      if (y > H - 170) break;
      ctx.fillStyle = '#8B7BFF';
      ctx.beginPath();
      ctx.arc(X + 10, y - 12, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(wrap(ctx, p, inner - 40, 1)[0], X + 36, y);
      y += 56;
    }
    if (papers.length > 5) {
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.fillText(tr(`আরও ${bn(papers.length - 5)}টা`, `and ${papers.length - 5} more`), X + 36, y);
    }
  }

  // footer
  ctx.font = `700 34px ${FONT}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('LifeOps', X, H - 80);
  ctx.font = `500 30px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.textAlign = 'right';
  ctx.fillText(tr('নোটিশ থেকে সমাধান', 'From notice to done'), W - X, H - 80);
  ctx.textAlign = 'left';

  return new Promise((resolve) => c.toBlob(resolve, 'image/png'));
}

/** Shares the picture where the phone can, otherwise downloads it. */
export async function sharePlanPicture(v: PlanView, now: number): Promise<'shared' | 'saved' | 'cancelled' | 'failed'> {
  const blob = await planPicture(v, now);
  if (!blob) return 'failed';
  const name = `${(v.plan.short || 'plan').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'plan'}.png`;
  const file = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: v.plan.short });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'saved';
}
