import { useRouteError } from 'react-router';
import { tr } from '../lib/i18n';
import { Icon } from './Icon';
import { ShaplaMark } from './Logo';

/** Shown if a screen fails to draw. Help (999) stays one tap away, and nothing is lost. */
export function Crash() {
  const error = useRouteError();
  console.error(error);
  return (
    <div className="crash" role="alert">
      <ShaplaMark size={56} />
      <h1>{tr('কিছু একটা ঠিকমতো খুলল না', "Something didn't open properly")}</h1>
      <p>{tr('আপনার তথ্য নিরাপদে আছে। আবার চেষ্টা করুন।', 'Your information is safe. Please try again.')}</p>
      <div className="crash-actions">
        <button className="btn bp" onClick={() => window.location.reload()}>
          <Icon name="refresh" size={18} /> {tr('আবার চেষ্টা করুন', 'Try again')}
        </button>
        <button className="btn bg" onClick={() => window.location.assign('/')}>
          <Icon name="home" size={18} /> {tr('হোমে যান', 'Go home')}
        </button>
        <a className="btn be" href="tel:999">
          <Icon name="phone" size={18} /> {tr('জরুরি হলে ৯৯৯', 'Emergency: call 999')}
        </a>
      </div>
    </div>
  );
}
