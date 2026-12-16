import { prefersReducedMotion, vibrate } from './device';

const COLORS = ['#2EF2C0', '#6FD3FF', '#8B7BFF', '#FF6FB5', '#FFC15E'];

/**
 * A short burst of shapla petals from an element (or the screen centre) to mark
 * real progress: a step finished, a plan complete. Plain DOM so any screen can call it.
 */
export function celebrate(from?: Element | null, { big = false } = {}) {
  vibrate(big ? [14, 60, 14, 60, 30] : [12, 50, 18]);
  if (prefersReducedMotion()) return;

  const r = from?.getBoundingClientRect();
  const x = r ? r.left + r.width / 2 : window.innerWidth / 2;
  const y = r ? r.top + r.height / 2 : window.innerHeight / 2;

  const layer = document.createElement('div');
  layer.className = 'burst';
  layer.setAttribute('aria-hidden', 'true');
  layer.style.left = `${x}px`;
  layer.style.top = `${y}px`;

  const ring = document.createElement('i');
  ring.className = 'burst-ring';
  layer.appendChild(ring);

  const n = big ? 30 : 18;
  for (let i = 0; i < n; i++) {
    const p = document.createElement('i');
    p.className = 'petal';
    const angle = (360 / n) * i + (Math.random() * 16 - 8);
    const dist = (big ? 120 : 80) + Math.random() * (big ? 110 : 60);
    p.style.setProperty('--a', `${angle}deg`);
    p.style.setProperty('--d', `${dist}px`);
    p.style.setProperty('--s', `${0.7 + Math.random() * 0.7}`);
    p.style.setProperty('--r', `${Math.random() * 240 - 120}deg`);
    p.style.setProperty('--c', COLORS[i % COLORS.length]);
    p.style.animationDelay = `${Math.random() * 60}ms`;
    layer.appendChild(p);
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 1400);
}
