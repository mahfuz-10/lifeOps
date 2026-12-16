import { vibrate } from '../lib/device';
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';

type Tone = 'info' | 'ok' | 'warn' | 'danger';
export interface ToastAction {
  label: string;
  run: () => void;
}
type Show = (message: string, tone?: Tone, action?: ToastAction) => void;

const Ctx = createContext<Show>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<{ id: number; message: string; tone: Tone; action?: ToastAction }[]>([]);
  const seq = useRef(0);
  const dismiss = useCallback((id: number) => setItems((list) => list.filter((t) => t.id !== id)), []);
  const show = useCallback<Show>(
    (message, tone = 'info', action) => {
      const id = ++seq.current;
      if (tone === 'warn' || tone === 'danger') vibrate([18, 40, 18]);
      setItems((list) => [...list.slice(-1), { id, message, tone, action }]);
      // an undo needs time to be noticed and reached
      setTimeout(() => dismiss(id), action ? 6000 : 3200);
    },
    [dismiss],
  );
  return (
    <Ctx.Provider value={show}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.tone}${t.action ? ' has-action' : ''}`}>
            <span className="dot" aria-hidden="true" />
            <span className="grow">{t.message}</span>
            {t.action && (
              <button
                className="toast-act"
                onClick={() => {
                  t.action!.run();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
