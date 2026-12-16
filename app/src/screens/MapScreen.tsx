import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { Icon, type IconName } from '../components/Icon';
import { BackButton } from '../components/bits';
import { tr } from '../lib/i18n';
import { mapsEmbedUrl, mapsSearchUrl, useOnline, useWhere, type Where } from '../lib/nearby';
import { useStore } from '../state/store';
import { bn, bnKm, clock } from '../lib/bn';
import { directionsUrl, geocodeArea, nearbyPlaces, placeEmbedUrl, type Place, type PlaceResult } from '../lib/places';

type Kind = 'hospital' | 'blood' | 'pharmacy' | 'police' | 'fire';

interface KindInfo {
  label: string;
  near: string;
  icon: IconName;
  query: string;
  call: { number: string; label: string; sub: string } | { to: string; label: string; sub: string };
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
  blood: {
    label: tr('ব্লাড ব্যাংক', 'Blood bank'),
    near: tr('কাছের ব্লাড ব্যাংক', 'Nearby blood banks'),
    icon: 'drop',
    query: 'blood bank',
    call: { to: '/sos/blood', label: tr('রক্তের অনুরোধ পাঠান', 'Ask people for blood'), sub: tr('গ্রুপ আর হাসপাতাল লিখে শেয়ার করুন', 'Share a request with your group and hospital') },
    tips: [
      tr('যাওয়ার আগে ফোন করে জেনে নিন আপনার গ্রুপ আছে কিনা', 'Call first to check they have your blood group'),
      tr('ডাক্তারের দেওয়া রক্তের চাহিদাপত্র (requisition) সাথে নিন', "Bring the doctor's blood requisition slip"),
      tr('শুধু লাইসেন্সধারী ব্লাড ব্যাংক থেকে পরীক্ষা করা (screened) রক্ত নিন', 'Only take screened blood from a licensed blood bank'),
      tr('বড় সরকারি হাসপাতালের রক্ত পরিসঞ্চালন বিভাগেও রক্ত পাওয়া যায়', 'Large government hospitals have a transfusion department too'),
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
const ORDER: Kind[] = ['hospital', 'blood', 'pharmacy', 'police', 'fire'];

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

/** Nearest hospitals, blood banks, pharmacies, police and fire stations, anywhere in Bangladesh. */
export default function MapScreen() {
  const { kind: raw } = useParams();
  const navigate = useNavigate();
  const { state } = useStore();
  const online = useOnline();
  const { where, retry } = useWhere(state.profile.area);
  const [focus, setFocus] = useState<Place | null>(null);
  const [lastKind, setLastKind] = useState(raw);
  if (raw !== lastKind) {
    setLastKind(raw);
    setFocus(null);
  }
  const list = usePlaces((raw ?? 'hospital') as Kind, where);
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
            key={focus ? focus.id : `${kind}-${where.kind}`}
            title={focus ? focus.name : k.near}
            src={focus ? placeEmbedUrl(focus) : mapsEmbedUrl(k.query, where)}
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

        <NearbyList
          kind={kind}
          label={k.label}
          state={list}
          focus={focus}
          onFocus={(p) => {
            setFocus(p);
            if (window.innerWidth < 1024) window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onLocate={retry}
        />

        <div className="col" style={{ gap: 10 }}>
          <a className="btn bg" href={mapsSearchUrl(k.query, where)} target="_blank" rel="noopener noreferrer">
            <Icon name="navigate" /> {tr('Google Maps-এ আরও দেখুন', 'See more in Google Maps')}
          </a>
          {'number' in k.call ? (
            <a className="btn bw call-row" href={`tel:${k.call.number}`}>
              <Icon name="phone" />
              <span style={{ textAlign: 'left' }}>
                <span style={{ display: 'block' }}>{k.call.label}</span>
                <span className="call-sub">{k.call.sub}</span>
              </span>
            </a>
          ) : (
            <button className="btn bw call-row" onClick={() => navigate('to' in k.call ? k.call.to : '/sos/blood')}>
              <Icon name="drop" />
              <span style={{ textAlign: 'left' }}>
                <span style={{ display: 'block' }}>{k.call.label}</span>
                <span className="call-sub">{k.call.sub}</span>
              </span>
            </button>
          )}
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
            'কাছের জায়গা খুঁজতে আপনার লোকেশন শুধু OpenStreetMap আর Google Maps-এ যায়। LifeOps কোথাও রাখে না।',
            'Your location is used only to search OpenStreetMap and Google Maps for nearby places. LifeOps does not keep it.',
          )}
        </p>
      </section>
    </div>
  );
}

type ListState = { status: 'idle' } | { status: 'loading' } | { status: 'error' } | { status: 'ok'; result: PlaceResult };

/** Finds the nearest places for the current location or profile area. */
function usePlaces(kind: Kind, where: Where): ListState {
  const [state, setState] = useState<ListState>({ status: 'loading' });
  const key =
    where.kind === 'gps' ? `${kind}|${where.lat.toFixed(3)},${where.lng.toFixed(3)}` : where.kind === 'area' ? `${kind}|${where.area}` : `${kind}|${where.kind}`;
  useEffect(() => {
    if (where.kind === 'locating') {
      setState({ status: 'loading' });
      return;
    }
    if (where.kind === 'none') {
      setState({ status: 'idle' });
      return;
    }
    let live = true;
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 30_000);
    setState({ status: 'loading' });
    (async () => {
      try {
        const pos = where.kind === 'gps' ? where : await geocodeArea(where.area, ac.signal);
        if (!pos) throw new Error('area not found');
        const result = await nearbyPlaces(kind, pos.lat, pos.lng, ac.signal);
        if (live) setState({ status: 'ok', result });
      } catch {
        if (live) setState({ status: 'error' });
      } finally {
        clearTimeout(timer);
      }
    })();
    return () => {
      live = false;
      ac.abort();
      clearTimeout(timer);
    };
    // the key covers kind and where
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state;
}

/** 40 m, 850 m, 1.6 km */
function distance(km: number): string {
  if (km < 1) {
    const m = Math.max(10, Math.round((km * 1000) / 10) * 10);
    return tr(`${bn(m)} মি.`, `${m} m`);
  }
  return `${bnKm(km)} ${tr('কি.মি.', 'km')}`;
}

function Meta({ p }: { p: Place }) {
  return (
    <span className="near-meta">
      <b>≈ {distance(p.km)}</b>
      {p.open24 && <span className="near-chip ok">{tr('২৪ ঘণ্টা', '24 hours')}</span>}
      {p.emergency && !p.viaHospital && <span className="near-chip em">{tr('জরুরি বিভাগ', 'Emergency')}</span>}
      {p.viaHospital && <span className="near-chip hosp">{tr('হাসপাতাল · ব্লাড ব্যাংক জিজ্ঞেস করুন', 'Hospital · ask for the blood bank')}</span>}
    </span>
  );
}

function NearbyList({
  kind,
  label,
  state,
  focus,
  onFocus,
  onLocate,
}: {
  kind: Kind;
  label: string;
  state: ListState;
  focus: Place | null;
  onFocus: (p: Place) => void;
  onLocate: () => void;
}) {
  const [all, setAll] = useState(false);
  if (state.status === 'loading') {
    return (
      <div className="near-list" aria-busy="true" aria-label={tr('কাছের জায়গা খুঁজছি', 'Finding nearby places')}>
        <div className="near-skel big" />
        <div className="near-skel" />
        <div className="near-skel" />
      </div>
    );
  }
  if (state.status === 'idle') {
    return (
      <div className="near-empty">
        <Icon name="pin" size={20} />
        <span className="grow">{tr('কাছের তালিকা দেখতে লোকেশন চালু করুন, বা প্রোফাইলে এলাকা দিন।', 'Turn on location, or add your area to your profile, to see the nearest list.')}</span>
        <button className="btn bw sm" onClick={onLocate}>
          {tr('লোকেশন দিন', 'Use location')}
        </button>
      </div>
    );
  }
  if (state.status === 'error') {
    return (
      <div className="near-empty">
        <Icon name="info" size={20} />
        <span className="grow">{tr('তালিকা আনা গেল না। নিচের Google Maps ব্যবহার করুন।', "Couldn't load the list. Use Google Maps below.")}</span>
      </div>
    );
  }
  const { places, radius, saved, at } = state.result;
  if (!places.length) {
    return (
      <div className="near-empty">
        <Icon name="info" size={20} />
        <span className="grow">
          {tr(`${bn(radius)} কি.মি.-এর মধ্যে কোনো ${label} তালিকায় পাওয়া যায়নি। নিচে Google Maps-এ দেখুন।`, `No ${label.toLowerCase()} listed within ${radius} km. Check Google Maps below.`)}
        </span>
      </div>
    );
  }
  const [top, ...rest] = places;
  const shown = all ? rest : rest.slice(0, 3);
  const isFocus = (p: Place) => focus?.id === p.id;
  return (
    <div className="near-list">
      <div className="row between near-head">
        <span>
          {tr(`কাছের ${bn(places.length)}টা · ${bn(radius)} কি.মি.-এর মধ্যে`, `${places.length} nearest · within ${radius} km`)}
        </span>
        {saved && <span className="near-chip">{tr(`সেভ করা · ${clock(at)}`, `Saved · ${clock(at)}`)}</span>}
      </div>

      <div className={`near-top${isFocus(top) ? ' on' : ''}`}>
        <button className="near-top-main" onClick={() => onFocus(top)} aria-label={tr(`${top.name} ম্যাপে দেখুন`, `Show ${top.name} on the map`)}>
          <span className="near-badge">{tr('সবচেয়ে কাছে', 'Nearest')}</span>
          <span className="near-name">{top.name}</span>
          <Meta p={top} />
          {top.address && <span className="near-addr">{top.address}</span>}
        </button>
        <div className="row" style={{ gap: 8 }}>
          <a className="btn be sm grow" href={directionsUrl(top)} target="_blank" rel="noopener noreferrer">
            <Icon name="navigate" size={17} /> {tr('রাস্তা দেখান', 'Directions')}
          </a>
          {top.phone && (
            <a className="btn bw sm grow" href={`tel:${top.phone.replace(/[^\d+]/g, '')}`}>
              <Icon name="phone" size={17} /> {tr('কল করুন', 'Call')}
            </a>
          )}
        </div>
      </div>

      {shown.length > 0 && (
        <ol className="near-rows" start={2}>
          {shown.map((p, i) => (
            <li key={p.id} className={isFocus(p) ? 'on' : undefined}>
              <button className="near-row-main" onClick={() => onFocus(p)}>
                <span className="near-no">{bn(i + 2)}</span>
                <span className="grow" style={{ minWidth: 0 }}>
                  <span className="near-name sm">{p.name}</span>
                  <Meta p={p} />
                </span>
              </button>
              {p.phone && (
                <a className="ib sm" href={`tel:${p.phone.replace(/[^\d+]/g, '')}`} aria-label={tr(`${p.name}-এ কল করুন`, `Call ${p.name}`)}>
                  <Icon name="phone" size={17} />
                </a>
              )}
              <a className="ib sm" href={directionsUrl(p)} target="_blank" rel="noopener noreferrer" aria-label={tr(`${p.name}-এর রাস্তা`, `Directions to ${p.name}`)}>
                <Icon name="navigate" size={17} />
              </a>
            </li>
          ))}
        </ol>
      )}
      {rest.length > 3 && (
        <button className="near-more" onClick={() => setAll((x) => !x)} aria-expanded={all}>
          {all ? tr('কম দেখান', 'Show fewer') : tr(`আরও ${bn(rest.length - 3)}টা দেখুন`, `Show ${rest.length - 3} more`)}
        </button>
      )}
      <p className="near-src">
        {tr('তথ্য: OpenStreetMap · দূরত্ব সোজাসুজি · যাওয়ার আগে ফোন করে নিন', 'Data: OpenStreetMap · straight-line distance · call before you go')}
        {kind === 'hospital' ? tr(' · জরুরি অবস্থায় ৯৯৯', ' · in an emergency, 999') : ''}
        {kind === 'blood' && places.some((p) => p.viaHospital)
          ? tr(' · কাছে ব্লাড ব্যাংক কম তালিকাভুক্ত, তাই বড় হাসপাতালও দেখানো হলো', ' · few blood banks are mapped here, so large hospitals are included')
          : ''}
      </p>
    </div>
  );
}
