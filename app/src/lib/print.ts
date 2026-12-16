// Print a plan as a clean paper checklist, or "Save as PDF" from the print dialog.
// The sheet is built with DOM nodes (textContent only) and shown only while printing.

import { tr } from './i18n';
import { bn, bnNum, dayMonth } from './bn';
import type { Plan, VaultDoc } from '../state/types';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};

const fullDate = (t: number) => `${dayMonth(t)} ${bn(new Date(t).getFullYear())}`;

export function printPlan(plan: Plan, docs: VaultDoc[], owner?: string): void {
  document.getElementById('print-root')?.remove();
  const root = el('div');
  root.id = 'print-root';

  const head = el('header', 'pr-head');
  const brand = el('div', 'pr-brand');
  brand.append(el('b', '', 'LifeOps'), el('span', '', tr('নোটিশ থেকে সমাধান', 'From notice to done')));
  head.append(brand, el('div', 'pr-date', tr(`ছাপা: ${fullDate(Date.now())}`, `Printed ${fullDate(Date.now())}`)));
  root.append(head);

  root.append(el('h1', 'pr-title', plan.title));
  const meta = el('div', 'pr-meta');
  const facts: [string, string][] = [
    [tr('শেষ তারিখ', 'Deadline'), fullDate(plan.deadline)],
    [tr('ফি', 'Fee'), plan.fee ? `${tr('৳', 'Tk ')}${bnNum(plan.fee)} · ${plan.feePaid ? tr('জমা হয়েছে', 'paid') : tr('বাকি', 'not paid')}` : tr('নেই', 'None')],
    [tr('অগ্রগতি', 'Progress'), tr(`${bn(plan.steps.filter((s) => s.doneAt).length)}/${bn(plan.steps.length)} ধাপ শেষ`, `${plan.steps.filter((s) => s.doneAt).length} of ${plan.steps.length} steps done`)],
  ];
  if (owner) facts.unshift([tr('নাম', 'Name'), owner]);
  for (const [k, v] of facts) {
    const f = el('div', 'pr-fact');
    f.append(el('span', '', k), el('b', '', v));
    meta.append(f);
  }
  root.append(meta);

  root.append(el('h2', 'pr-h', tr('ধাপগুলো', 'Steps')));
  const list = el('ol', 'pr-steps');
  plan.steps.forEach((s, i) => {
    const li = el('li', s.doneAt ? 'done' : '');
    li.append(el('span', 'pr-box', s.doneAt ? '✓' : ''));
    const body = el('div', 'pr-body');
    body.append(el('div', 'pr-step', `${bn(i + 1)}. ${s.title}`));
    if (s.doneAt) body.append(el('div', 'pr-sub', tr(`শেষ হয়েছে ${fullDate(s.doneAt)}`, `Done ${fullDate(s.doneAt)}`)));
    else if (s.detail) body.append(el('div', 'pr-sub', s.detail));
    else if (s.doIt && s.doIt !== s.title) body.append(el('div', 'pr-sub', s.doIt));
    const need = (s.docs ?? []).map((id) => docs.find((d) => d.id === id)).filter((d): d is VaultDoc => !!d);
    const items = [
      ...need.map((d) => ({ text: `${d.title}${d.addedAt ? '' : tr(' (নেই)', ' (missing)')}`, cls: d.addedAt ? 'have' : 'miss' })),
      ...(s.bring ?? []).map((t) => ({ text: t, cls: '' })),
    ];
    if (items.length) {
      const row = el('div', 'pr-docs');
      row.append(el('span', '', tr('সাথে রাখুন: ', 'Bring: ')));
      items.forEach((it, j) => {
        row.append(el('span', it.cls, it.text));
        if (j < items.length - 1) row.append(document.createTextNode(', '));
      });
      body.append(row);
    }
    if (!s.doneAt) body.append(el('div', 'pr-line'));
    li.append(body);
    list.append(li);
  });
  root.append(list);

  const notes = el('section', 'pr-notes');
  notes.append(el('h2', 'pr-h', tr('নোট', 'Notes')));
  for (let i = 0; i < 4; i++) notes.append(el('div', 'pr-line'));
  root.append(notes);

  if (plan.source) root.append(el('p', 'pr-src', tr(`তথ্যসূত্র: ${plan.source.site}`, `Source: ${plan.source.site}`)));
  root.append(el('footer', 'pr-foot', tr('LifeOps দিয়ে তৈরি · তথ্য আপনার ফোনেই থাকে', 'Made with LifeOps · your data stays on your phone')));

  document.body.append(root);
  document.documentElement.classList.add('printing');
  const prevTitle = document.title;
  document.title = `${plan.title} · LifeOps`;
  const done = () => {
    document.documentElement.classList.remove('printing');
    document.title = prevTitle;
    root.remove();
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  // let the browser lay the sheet out before the dialog opens
  setTimeout(() => window.print(), 60);
}
