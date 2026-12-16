import { useId } from 'react';
import { slogan } from '../lib/i18n';

/** The Shapla mark: three water-lily petals drawn in the aurora gradient, on a glass tile. */
export function ShaplaMark({ size = 40, draw = false }: { size?: number; draw?: boolean }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg className={draw ? 'mark-draw' : undefined} width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`lg${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2EF2C0" />
          <stop offset=".55" stopColor="#8B7BFF" />
          <stop offset="1" stopColor="#FF6FB5" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="38" height="38" rx="13" fill="rgba(255,255,255,.04)" stroke="rgba(255,255,255,.1)" />
      <g fill="none" stroke={`url(#lg${id})`} strokeWidth="1.9" strokeLinejoin="round">
        <path pathLength={1} d="M20 30c-3.5-4-3.5-12 0-18 3.5 6 3.5 14 0 18z" />
        <path pathLength={1} d="M20 30c-5-.5-10-5-10.5-11 5 .8 9 5 10.5 11z" />
        <path pathLength={1} d="M20 30c5-.5 10-5 10.5-11-5 .8-9 5-10.5 11z" />
      </g>
      <circle cx="20" cy="30.5" r="1.6" fill="#2EF2C0" />
    </svg>
  );
}

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className="brand">
      <ShaplaMark />
      <span>
        <span className="name" style={compact ? { fontSize: 19 } : undefined}>
          LifeOps
        </span>
        <span className="tagline" style={{ display: 'block' }}>
          {slogan()}
        </span>
      </span>
    </span>
  );
}
