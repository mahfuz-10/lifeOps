import { Navigate, useNavigate, useParams } from 'react-router';
import { Icon, type IconName } from '../components/Icon';
import { BackButton } from '../components/bits';
import { tr } from '../lib/i18n';
import { mapsEmbedUrl, mapsSearchUrl, useOnline, useWhere, type Where } from '../lib/nearby';
import { useStore } from '../state/store';

type Kind = 'hospital' | 'pharmacy' | 'police' | 'fire';

interface KindInfo {
  label: string;
  near: string;
  icon: IconName;
  query: string;
  call: { number: string; label: string; sub: string };
  tips: string[];
}

const kinds = (): Record<Kind, KindInfo> => ({
  hospital: {
    label: tr('হাসপাতাল', 'Hospital'),
    near: tr('কাছের হাসপাতাল', 'Nearby hospitals'),
    icon: 'hospital',
    query: 'hospital',
    call: { number: '999', label: tr('অ্যাম্বুলেন্সের জন্য ৯৯৯', '999 for an ambulance'), sub: tr('বিনামূল্যে, ২৪ ঘণ্টা', 'Free, 24 hours') },
    tips: [
      tr('গিয়ে "জরুরি বিভাগ" বা Emergency খুঁজুন', 'Go straight to the Emergency department'),
      tr('Medical ID আর ওষুধের তালিকা সাথে রাখুন', 'Bring your Medical ID and list of medicines'),
      tr('যাওয়ার আগে ফোন করে জেনে নিন সিট আছে কিনা', 'If you can, call ahead to check they can take you'),
    ],
  },
  pharmacy: {
    label: tr('ফার্মেসি', 'Pharmacy'),
    near: tr('কাছের ফার্মেসি', 'Nearby pharmacies'),
    icon: 'pill',
    query: 'pharmacy',
    call: { number: '16263', label: tr('ডাক্তারের পরামর্শ ১৬২৬৩', 'Doctor advice: 16263'), sub: tr('স্বাস্থ্য বাতায়ন, ২৪ ঘণ্টা', 'Shasthyo Batayon, 24 hours') },
    tips: [
      tr('প্রেসক্রিপশনের ছবি ভল্ট থেকে দেখাতে পারেন', 'You can show your prescription from the vault'),
      tr('রাতে খোলা ফার্মেসি সাধারণত হাসপাতালের কাছে থাকে', 'Pharmacies open late are usually near hospitals'),
    ],
  },
  police: {
    label: tr('পুলিশ', 'Police'),
    near: tr('কাছের থানা', 'Nearby police stations'),
    icon: 'shield',
    query: 'police station',
    call: { number: '999', label: tr('৯৯৯-এ কল করুন', 'Call 999'), sub: tr('পুলিশ, ফায়ার, অ্যাম্বুলেন্স', 'Police, fire and ambulance') },
    tips: [
      tr('বিপদ চলতে থাকলে আগে ৯৯৯-এ কল করুন', 'If you are in danger now, call 999 first'),
      tr('নারী ও শিশু নির্যাতনে ১০৯-এ কল করুন', 'For violence against women and children, call 109'),
    ],
  },
  fire: {
    label: tr('ফায়ার', 'Fire'),
    near: tr('কাছের ফায়ার স্টেশন', 'Nearby fire stations'),
    icon: 'flame',
    query: 'fire service station',
    call: { number: '999', label: tr('৯৯৯-এ কল করুন', 'Call 999'), sub: tr('ফায়ার সার্ভিস সাথে সাথে পাবেন', 'Reaches the fire service right away') },
    tips: [
      tr('আগে সবাইকে নিয়ে বাইরে বের হন, জিনিস নয়', 'Get everyone out first, not belongings'),
      tr('ধোঁয়া থাকলে মাথা নিচু করে হাঁটুন', 'In smoke, stay low as you move'),
    ],
  },
});
const ORDER: Kind[] = ['hospital', 'pharmacy', 'police', 'fire'];

function whereText(w: Where): string {
  switch (w.kind) {
    case 'locating':
      return tr('আপনার লোকেশন খুঁজছি…', 'Finding your location…');
    case 'gps':
      return tr('আপনার এখনকার লোকেশনের কাছে', 'Near where you are now');
    case 'area':
      return tr(`${w.area}-এর কাছে (প্রোফাইল থেকে)`, `Near ${w.area} (from your profile)`);
    default:
      return tr('লোকেশন পাওয়া যায়নি', 'Location not available');
  }
}

/** Nearest hospitals, pharmacies, police and fire stations, anywhere in Bangladesh. */
export default function MapScreen() {
  const { kind: raw } = useParams();
  const navigate = useNavigate();
  const { state } = useStore();
  const online = useOnline();
  const { where, retry } = useWhere(state.profile.area);
  const KINDS = kinds();
  if (raw && !(raw in KINDS)) return <Navigate to="/sos/map/hospital" replace />;
  const kind = (raw ?? 'hospital') as Kind;
  const k = KINDS[kind];
  const exact = where.kind === 'gps';

  return (
    <div className="screen map-screen" data-screen="map">
      <div className="map-stage live-map">
        {!online ? (
          <div className="map-empty">
            <Icon name="globe" size={34} />
            <b>{tr('ম্যাপের জন্য ইন্টারনেট লাগবে', 'The map needs internet')}</b>
            <span>{tr('৯৯৯-এ কল ইন্টারনেট ছাড়াই যায়', 'Calling 999 works without internet')}</span>
          </div>
        ) : where.kind === 'locating' ? (
          <div className="map-empty">
            <span className="spinner" />
            <span>{whereText(where)}</span>
          </div>
        ) : (
          <iframe
            key={`${kind}-${where.kind}`}
            title={k.near}
            src={mapsEmbedUrl(k.query, where)}
            loading="eager"
            referrerPolicy="no-referrer-when-downgrade"
          />
        )}
      </div>

      <div className="wrap map-top">
        <div className="row" style={{ gap: 10 }}>
          <BackButton fallback="/sos" style={{ background: 'var(--crisis-panel)' }} />
          <div className="glass row map-pill">
            <span style={{ color: 'var(--ember-ink)', display: 'flex' }}>
              <Icon name={k.icon} />
            </span>
            <span>{k.near}</span>
          </div>
        </div>
        <div className="row map-chips" role="group" aria-label={tr('কী খুঁজছেন', 'What are you looking for')}>
          {ORDER.map((o) => (
            <button
              key={o}
              className={`chip${o === kind ? ' on' : ''}`}
              aria-pressed={o === kind}
              style={o === kind ? undefined : { background: 'var(--crisis-panel)' }}
              onClick={() => navigate(`/sos/map/${o}`, { replace: true })}
            >
              {KINDS[o].label}
            </button>
          ))}
        </div>
      </div>

      <section className="map-sheet" aria-live="polite" aria-label={k.near}>
        <div className="grip" aria-hidden="true" />
        <div>
          <h1 className="place-n">{k.near}</h1>
          <div className="row where-line" style={{ gap: 6 }}>
            <Icon name="pin" size={15} />
            <span className="grow">{whereText(where)}</span>
            {!exact && where.kind !== 'locating' && (
              <button className="link where-retry" onClick={retry}>
                {tr('লোকেশন চালু করুন', 'Use my location')}
              </button>
            )}
          </div>
        </div>

        <div className="col" style={{ gap: 10 }}>
          <a className="btn be" href={mapsSearchUrl(k.query, where)} target="_blank" rel="noopener noreferrer">
            <Icon name="navigate" /> {tr('Google Maps-এ খুলুন ও রাস্তা দেখুন', 'Open in Google Maps for directions')}
          </a>
          <a className="btn bw call-row" href={`tel:${k.call.number}`}>
            <Icon name="phone" />
            <span style={{ textAlign: 'left' }}>
              <span style={{ display: 'block' }}>{k.call.label}</span>
              <span className="call-sub">{k.call.sub}</span>
            </span>
          </a>
        </div>

        <ul className="map-tips">
          {k.tips.map((t) => (
            <li key={t}>
              <Icon name="info" size={15} /> {t}
            </li>
          ))}
        </ul>

        <p className="sm mut map-note">
          <Icon name="lock" size={14} />{' '}
          {tr(
            'ম্যাপ দেখাতে শুধু এই পাতায় আপনার লোকেশন Google Maps-এ যায়। LifeOps কোথাও রাখে না।',
            'Your location goes to Google Maps only to show this map. LifeOps does not keep it.',
          )}
        </p>
      </section>
    </div>
  );
}
