import { useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import { tr } from '../lib/i18n';

/**
 * Bottom sheet on phones, centred dialog on desktop.
 * Escape and the backdrop close it; focus moves in on open and back out on close.
 */
export function Sheet({
  open,
  onClose,
  title,
  tone,
  children,
  label,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  /** accessible name when there is no visible title */
  label?: string;
  tone?: 'crisis';
  children: ReactNode;
}) {
  const [mounted, setMounted] = useState(open);
  const [leaving, setLeaving] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    if (open) {
      opener.current = document.activeElement;
      setMounted(true);
      setLeaving(false);
      return;
    }
    if (!mounted) return;
    setLeaving(true);
    const t = setTimeout(() => {
      setMounted(false);
      setLeaving(false);
      (opener.current as HTMLElement | null)?.focus?.();
    }, 200);
    return () => clearTimeout(t);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!mounted || leaving) return;
    const el = panel.current;
    const first = el?.querySelector<HTMLElement>('[data-autofocus]') ?? el;
    first?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab' && el) {
        const items = el.querySelectorAll<HTMLElement>(
          'a[href],button:not([disabled]),input:not([disabled]),textarea,select,[tabindex]:not([tabindex="-1"])',
        );
        if (!items.length) return;
        const a = items[0];
        const z = items[items.length - 1];
        if (e.shiftKey && document.activeElement === a) {
          e.preventDefault();
          z.focus();
        } else if (!e.shiftKey && document.activeElement === z) {
          e.preventDefault();
          a.focus();
        }
      }
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKey);
    };
  }, [mounted, leaving, onClose]);

  /* phones: pull the sheet down by its top (grip or title) to close it */
  const drag = useRef<{ y: number; t: number; dy: number } | null>(null);
  const onDown = (e: RPointerEvent) => {
    if (e.pointerType === 'mouse' || window.matchMedia('(min-width: 1024px)').matches) return;
    const t = e.target as Element;
    if (!t.closest('.grip, .sheet-head') || t.closest('button, a, input')) return;
    drag.current = { y: e.clientY, t: performance.now(), dy: 0 };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    panel.current?.classList.add('dragging');
  };
  const onMove = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d || !panel.current) return;
    d.dy = Math.max(0, e.clientY - d.y);
    // a little resistance so it feels attached to the finger
    panel.current.style.transform = `translateY(${d.dy < 60 ? d.dy : 60 + (d.dy - 60) * 0.85}px)`;
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    const el = panel.current;
    if (!d || !el) return;
    el.classList.remove('dragging');
    const speed = d.dy / Math.max(1, performance.now() - d.t);
    if (d.dy > 110 || (d.dy > 40 && speed > 0.6)) {
      el.style.transform = `translateY(${el.offsetHeight}px)`;
      onClose();
    } else {
      el.style.transform = '';
    }
  };

  if (!mounted) return null;
  return createPortal(
    <div
      className={`sheet-layer${tone ? ' ' + tone : ''}${leaving ? ' out' : ''}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panel}
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={label ?? (typeof title === 'string' ? title : undefined)}
        tabIndex={-1}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <div className="grip" aria-hidden="true" />
        {title !== undefined && (
          <div className="sheet-head">
            <h2>{title}</h2>
            <button className="ib sm" onClick={onClose} aria-label={tr('বন্ধ করুন', 'Close')}>
              <Icon name="close" size={20} />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>,
    document.body,
  );
}
