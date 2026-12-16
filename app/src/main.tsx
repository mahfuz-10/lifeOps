import '@fontsource-variable/anek-bangla';
import './styles/tokens.css';
import './styles/base.css';
import './styles/ui.css';
import './styles/shell.css';
import './styles/screens.css';
import './styles/premium.css';
import './styles/desktop.css';
import './styles/features.css';
import './styles/light.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Navigate, createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { registerSW } from 'virtual:pwa-register';
import { Shell } from './components/Shell';
import { ToastProvider } from './components/Toast';
import { StoreProvider, useStore } from './state/store';
import { PrefsProvider } from './lib/i18n';
import type { ReactNode } from 'react';
import Home from './screens/Home';
import { Crash } from './components/Crash';
// listen for the install prompt from the first moment
import './lib/install';

const router = createBrowserRouter([
  {
    element: <Shell />,
    errorElement: <Crash />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/scan', lazy: () => import('./screens/Scan').then((m) => ({ Component: m.default })) },
      { path: '/plan/:id', lazy: () => import('./screens/ActionPlan').then((m) => ({ Component: m.default })) },
      { path: '/plans', lazy: () => import('./screens/Library').then((m) => ({ Component: m.default })) },
      { path: '/timeline', lazy: () => import('./screens/Timeline').then((m) => ({ Component: m.default })) },
      { path: '/vault', lazy: () => import('./screens/Vault').then((m) => ({ Component: m.default })) },
      { path: '/sos', lazy: () => import('./screens/Crisis').then((m) => ({ Component: m.default })) },
      { path: '/sos/map/:kind?', lazy: () => import('./screens/MapScreen').then((m) => ({ Component: m.default })) },
      { path: '/privacy', lazy: () => import('./screens/Privacy').then((m) => ({ Component: m.default })) },
      { path: '/sos/blood', lazy: () => import('./screens/Blood').then((m) => ({ Component: m.default })) },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);

// a new build takes over at once and the page reloads into it, so nobody is left on an old version
registerSW({ immediate: true });

/** Language changes also rewrite the app's own sample text in the store. */
function Prefs({ children }: { children: ReactNode }) {
  const { dispatch } = useStore();
  return <PrefsProvider onLang={() => dispatch({ type: 'relocalize' })}>{children}</PrefsProvider>;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider>
      <Prefs>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </Prefs>
    </StoreProvider>
  </StrictMode>,
);

// tidy up: notice copies of deleted plans, and offline notices nobody is waiting for
setTimeout(() => void import('./lib/notice').then((m) => m.pruneNoticeFiles()), 8000);
