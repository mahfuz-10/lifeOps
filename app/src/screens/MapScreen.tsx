import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { Icon, type IconName } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { useToast } from '../components/Toast';
import { BackButton } from '../components/bits';
import { bn, bnKm, dayMonthShort } from '../lib/bn';
import { useNow } from '../state/store';
import { tr } from '../lib/i18n';

type Kind = 'hospital' | 'pharmacy' | 'police' | 'fire';
interface Place {
  name: string;
  sub: string;
  km: number;
  min: number;
  /** days since the details were last checked */
  checked: number;
  pin: [number, number];
  route: string;
}

/* Sample places. Names stay as placeholders until a verified directory is connected. */
const kinds = (): Record<Kind, { label: string; near: string; icon: IconName; query: string; call?: string; places: Place[] }> => ({
  hospital: {
    label: tr('হাসপাতাল', 'Hospital'),
    near: tr('কাছের হাসপাতাল', 'Nearby hospitals'),
    icon: 'hospital',
    query: 'hospital',
    places: [
      { name: tr('[হাসপাতালের নাম]', '[Hospital name]'), sub: tr('জরুরি বিভাগ ২৪ ঘণ্টা খোলা', 'Emergency department open 24 hours'), km: 1.2, min: 6, checked: 4, pin: [300, 140], route: 'M120 420 V355 H220 V195 H300 V140' },
      { name: tr('[দ্বিতীয় হাসপাতাল]', '[Second hospital]'), sub: tr('জরুরি বিভাগ ২৪ ঘণ্টা খোলা', 'Emergency department open 24 hours'), km: 1.8, min: 9, checked: 9, pin: [60, 285], route: 'M120 420 V355 H60 V285' },
      { name: tr('[তৃতীয় হাসপাতাল]', '[Third hospital]'), sub: tr('সকাল ৮টা থেকে রাত ১০টা', '8 AM to 10 PM'), km: 2.0, min: 10, checked: 15, pin: [345, 380], route: 'M120 420 V355 H345 V380' },
    ],
  },
  pharmacy: {
    label: tr('ফার্মেসি', 'Pharmacy'),
    near: tr('কাছের ফার্মেসি', 'Nearby pharmacies'),
    icon: 'pill',
    query: 'pharmacy',
    places: [
      { name: tr('[ফার্মেসির নাম]', '[Pharmacy name]'), sub: tr('২৪ ঘণ্টা খোলা', 'Open 24 hours'), km: 0.5, min: 3, checked: 2, pin: [220, 300], route: 'M120 420 V355 H220 V300' },
      { name: tr('[দ্বিতীয় ফার্মেসি]', '[Second pharmacy]'), sub: tr('রাত ১২টা পর্যন্ত খোলা', 'Open until midnight'), km: 0.9, min: 5, checked: 6, pin: [300, 250], route: 'M120 420 V355 H300 V250' },
      { name: tr('[তৃতীয় ফার্মেসি]', '[Third pharmacy]'), sub: tr('২৪ ঘণ্টা খোলা', 'Open 24 hours'), km: 1.4, min: 8, checked: 11, pin: [45, 115], route: 'M120 420 V115 H45' },
    ],
  },
  police: {
    label: tr('পুলিশ', 'Police'),
    near: tr('কাছের থানা', 'Nearby police stations'),
    icon: 'shield',
    query: 'police station',
    call: '999',
    places: [
      { name: tr('[থানার নাম]', '[Police station name]'), sub: tr('২৪ ঘণ্টা খোলা · ৯৯৯-এও পাবেন', 'Open 24 hours · also via 999'), km: 0.9, min: 5, checked: 3, pin: [220, 160], route: 'M120 420 V355 H220 V160' },
      { name: tr('[পুলিশ ফাঁড়ি]', '[Police outpost]'), sub: tr('২৪ ঘণ্টা খোলা', 'Open 24 hours'), km: 1.6, min: 8, checked: 8, pin: [350, 115], route: 'M120 420 V115 H350' },
      { name: tr('[ট্রাফিক বক্স]', '[Traffic box]'), sub: tr('সকাল ৭টা থেকে রাত ১১টা', '7 AM to 11 PM'), km: 2.2, min: 11, checked: 20, pin: [15, 300], route: 'M120 420 V355 H15 V300' },
    ],
  },
  fire: {
    label: tr('ফায়ার', 'Fire'),
    near: tr('কাছের ফায়ার স্টেশন', 'Nearby fire stations'),
    icon: 'flame',
    query: 'fire station',
    call: '999',
    places: [
      { name: tr('[ফায়ার স্টেশনের নাম]', '[Fire station name]'), sub: tr('২৪ ঘণ্টা · ৯৯৯-এও পাবেন', '24 hours · also via 999'), km: 2.4, min: 9, checked: 5, pin: [300, 330], route: 'M120 420 V355 H300 V330' },
      { name: tr('[দ্বিতীয় স্টেশন]', '[Second station]'), sub: tr('২৪ ঘণ্টা খোলা', 'Open 24 hours'), km: 3.1, min: 12, checked: 12, pin: [120, 60], route: 'M120 420 V60' },
      { name: tr('[তৃতীয় স্টেশন]', '[Third station]'), sub: tr('২৪ ঘণ্টা খোলা', 'Open 24 hours'), km: 3.6, min: 14, checked: 18, pin: [380, 195], route: 'M120 420 V355 H220 V195 H380' },
    ],
  },
});
const ORDER: Kind[] = ['hospital', 'pharmacy', 'police', 'fire'];
const DAY = 86_400_000;

function Glyph({ kind, size, color }: { kind: Kind; size: number; color: string }) {
  if (kind === 'hospital') {
    const a = size / 2.2;
    return <path d={`M0 ${-a} V${a} M${-a} 0 H${a}`} stroke={color} strokeWidth={size > 12 ? 3 : 2} strokeLinecap="round" />;
  }
  return (
    <g transform={`translate(${-size / 2} ${-size / 2})`} style={{ color }}>
      <Icon name={kinds()[kind].icon} size={size} stroke={2.4} />
    </g>
  );
}

export default function MapScreen() {
  const { kind: raw } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const now = useNow();
  const [sel, setSel] = useState(0);
  const [lastKind, setLastKind] = useState(raw);
  const [report, setReport] = useState(false);
  if (raw !== lastKind) {
    setLastKind(raw);
    setSel(0);
  }
  const KINDS = kinds();
  if (raw && !(raw in KINDS)) return <Navigate to="/sos/map/hospital" replace />;
  const kind = (raw ?? 'hospital') as Kind;
  const k = KINDS[kind];
  const p = k.places[sel];
  const others = k.places.filter((_, i) => i !== sel);
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${k.query} near me`)}`;

  return (
    <div className="screen map-screen" data-screen="map">
      <div className="map-stage">
        {/* "meet" keeps every pin in view; the city is drawn past the edges to fill wider screens */}
        <svg viewBox="0 0 390 560" preserveAspectRatio="xMidYMid meet" width="100%" height="100%" role="img" aria-label={tr(`${k.near}-এর ম্যাপ`, `Map of ${k.near.toLowerCase()}`)}>
          <defs>
            <linearGradient id="rt" x1="0" y1="1" x2="1" y2="0">
              <stop offset="0" stopColor="#2EF2C0" />
              <stop offset="1" stopColor="#6FD3FF" />
            </linearGradient>
            <radialGradient id="vg" cx=".5" cy=".4" r=".7">
              <stop offset=".55" stopColor="#0D0609" stopOpacity="0" />
              <stop offset="1" stopColor="#0D0609" />
            </radialGradient>
          </defs>
          <rect x="-200" y="-200" width="790" height="960" fill="#0F0C14" />
          <path d="M-220 470 C 80 430, 120 520, 230 480 S 380 420, 620 450" stroke="rgba(111,162,255,.16)" strokeWidth="30" fill="none" />
          <g fill="#17131F">
            <rect x="20" y="130" width="90" height="70" rx="10" />
            <rect x="130" y="150" width="70" height="90" rx="10" />
            <rect x="230" y="120" width="120" height="60" rx="10" />
            <rect x="30" y="240" width="80" height="100" rx="10" />
            <rect x="230" y="210" width="60" height="80" rx="10" />
            <rect x="310" y="210" width="70" height="110" rx="10" />
            <rect x="140" y="280" width="70" height="70" rx="10" />
            <rect x="20" y="370" width="110" height="60" rx="10" />
            <rect x="240" y="330" width="60" height="70" rx="10" />
            <rect x="-90" y="120" width="90" height="80" rx="10" />
            <rect x="400" y="140" width="90" height="120" rx="10" />
            <rect x="400" y="360" width="80" height="70" rx="10" />
          </g>
          <rect x="130" y="370" width="90" height="60" rx="12" fill="rgba(46,242,192,.07)" />
          <g stroke="#221C2C" strokeWidth="12" fill="none" strokeLinecap="round">
            <path d="M-200 115 H590" />
            <path d="M120 -200 V760" />
            <path d="M220 100 V460" />
            <path d="M-200 355 H590" />
            <path d="M300 110 V340" />
          </g>
          <g stroke="#1B1624" strokeWidth="6" fill="none">
            <path d="M-200 225 H220" />
            <path d="M220 195 H590" />
            <path d="M15 -200 V760" />
          </g>

          <path key={`g${kind}${sel}`} className="route" d={p.route} pathLength={1} stroke="url(#rt)" strokeWidth="14" opacity=".22" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <path key={`r${kind}${sel}`} className="route" d={p.route} pathLength={1} stroke="url(#rt)" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" />

          <circle cx="120" cy="420" r="26" fill="rgba(46,242,192,.14)" className="me-pulse" />
          <circle cx="120" cy="420" r="10" fill="#2EF2C0" stroke="#0D0609" strokeWidth="3" />
          <g>
            <rect x="80" y="440" width="80" height="26" rx="13" fill="#EEF0FF" />
            <text x="120" y="458" textAnchor="middle" fontFamily="var(--font)" fontWeight="700" fontSize="13" fill="#0D0609">
              {tr('আপনি', 'You')}
            </text>
          </g>

          {k.places.map((pl, i) =>
            i === sel ? null : (
              <g
                key={pl.name}
                transform={`translate(${pl.pin[0]} ${pl.pin[1]})`}
                className="pin-small"
                role="button"
                tabIndex={0}
                aria-label={tr(`${pl.name}, ${bnKm(pl.km)} কিলোমিটার`, `${pl.name}, ${bnKm(pl.km)} km`)}
                onClick={() => setSel(i)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSel(i);
                  }
                }}
              >
                <circle r="18" fill="transparent" />
                <circle r="12" fill="#3A1A22" stroke="#FF6A78" strokeWidth="2" />
                <Glyph kind={kind} size={kind === 'hospital' ? 11 : 12} color="#FF8F9B" />
              </g>
            ),
          )}
          <g transform={`translate(${p.pin[0]} ${p.pin[1]})`} key={`pin${kind}${sel}`} className="pin-main">
            <circle r="30" fill="rgba(255,77,94,.18)" className="pin-halo" />
            <circle r="18" fill="#FF4D5E" stroke="#fff" strokeWidth="3" />
            <Glyph kind={kind} size={kind === 'hospital' ? 18 : 18} color="#fff" />
          </g>
          <rect x="-200" y="-200" width="790" height="960" fill="url(#vg)" pointerEvents="none" />
        </svg>
      </div>

      <div className="wrap map-top">
        <div className="row" style={{ gap: 10 }}>
          <BackButton fallback="/sos" style={{ background: 'var(--crisis-panel)' }} />
          <div className="glass row map-pill">
            <span style={{ color: 'var(--ember-ink)', display: 'flex' }}>
              <Icon name={k.icon} />
            </span>
            <span>
              {k.near} · {bn(k.places.length)}
            </span>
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

      <section className="map-sheet" aria-live="polite" aria-label={tr('বাছাই করা জায়গা', 'Selected place')}>
        <div className="grip" aria-hidden="true" />
        <div className="row between" style={{ gap: 10, alignItems: 'flex-start' }}>
          <div style={{ minWidth: 0 }}>
            <h1 className="place-n">{p.name}</h1>
            <div className="t2" style={{ fontSize: 14 }}>
              {p.sub}
            </div>
          </div>
          <span className="tag tj">
            <Icon name="info" size={13} /> {tr('নমুনা', 'Sample')}
          </span>
        </div>
        <div className="glass row facts">
          <div>
            <div className="sm mut">{tr('দূরত্ব', 'Distance')}</div>
            <div className="fact">{bnKm(p.km)} {tr('কি.মি.', 'km')}</div>
          </div>
          <i aria-hidden="true" />
          <div>
            <div className="sm mut">{tr('সময়', 'Time')}</div>
            <div className="fact">{bn(p.min)} {tr('মিনিট', 'min')}</div>
          </div>
          <i aria-hidden="true" />
          <div>
            <div className="sm mut">{tr('তথ্য যাচাই', 'Checked')}</div>
            <div className="fact">{dayMonthShort(now - p.checked * DAY)}</div>
          </div>
        </div>
        <div className="row" style={{ gap: 10 }}>
          <a className="btn be" style={{ flex: 1 }} href={mapsUrl} target="_blank" rel="noopener noreferrer">
            <Icon name="navigate" /> {tr('রাস্তা দেখান', 'Directions')}
          </a>
          {k.call ? (
            <a className="btn bw" style={{ flex: 1 }} href={`tel:${k.call}`}>
              <Icon name="phone" /> {tr('৯৯৯-এ কল', 'Call 999')}
            </a>
          ) : (
            <button className="btn bw" style={{ flex: 1 }} onClick={() => toast(tr('নমুনা তথ্য: আসল নম্বর যুক্ত হলে সরাসরি কল যাবে। জরুরি হলে ৯৯৯-এ কল করুন', 'Sample data: direct calls arrive with verified numbers. In an emergency, call 999'), 'warn')}>
              <Icon name="phone" /> {tr('কল করুন', 'Call')}
            </button>
          )}
        </div>
        <div className="d-only place-list" role="group" aria-label={tr(`কাছের সব ${k.label}`, k.near)}>
          <div className="sm mut" style={{ padding: '0 4px 6px' }}>
            {k.near} · {bn(k.places.length)}
          </div>
          {k.places.map((pl, i) => (
            <button key={pl.name + i} className={`place-row${i === sel ? ' on' : ''}`} aria-pressed={i === sel} onClick={() => setSel(i)}>
              <span className="place-no">{bn(i + 1)}</span>
              <span className="grow">
                <span className="t1" style={{ display: 'block' }}>
                  {pl.name}
                </span>
                <span className="t2" style={{ display: 'block' }}>
                  {pl.sub}
                </span>
              </span>
              <span className="place-km">
                <b>{bnKm(pl.km)}</b> {tr('কি.মি.', 'km')}
                <span>
                  {bn(pl.min)} {tr('মিনিট', 'min')}
                </span>
              </span>
            </button>
          ))}
        </div>
        <div className="row between sm" style={{ gap: 10 }}>
          <button className="mut more-places m-only" onClick={() => setSel((sel + 1) % k.places.length)}>
            {tr(
              `আরও ${bn(others.length)}টা ${k.label} · ${others.map((o) => bnKm(o.km)).join(' ও ')} কি.মি.`,
              `${others.length} more · ${others.map((o) => bnKm(o.km)).join(' and ')} km`,
            )}
          </button>
          <button className="report" onClick={() => setReport(true)}>
            {tr('ভুল তথ্য জানান', 'Report a problem')}
          </button>
        </div>
      </section>

      <ReportSheet
        open={report}
        place={p.name}
        onClose={() => setReport(false)}
        onSend={() => {
          setReport(false);
          toast(tr('ধন্যবাদ! (নমুনা: রিপোর্টটা এখন কোথাও পাঠানো হয়নি)', 'Thank you! (Sample: the report was not sent anywhere yet)'), 'ok');
        }}
      />
    </div>
  );
}

function ReportSheet({ open, place, onClose, onSend }: { open: boolean; place: string; onClose: () => void; onSend: () => void }) {
  const [pick, setPick] = useState<string | null>(null);
  const options = [tr('নাম বা ঠিকানা ভুল', 'Wrong name or address'), tr('এখন খোলা নেই', 'Not open now'), tr('ফোন নম্বর কাজ করে না', "Phone number doesn't work"), tr('অন্য কিছু', 'Something else')];
  return (
    <Sheet open={open} onClose={onClose} title={tr('ভুল তথ্য জানান', 'Report a problem')} tone="crisis">
      <p className="sm mut" style={{ lineHeight: 1.5 }}>
        {tr(`${place} সম্পর্কে কী ভুল? আপনার জানানো তথ্য যাচাই করে সবার জন্য ঠিক করা হবে।`, `What's wrong about ${place}? We'll check your report and fix it for everyone.`)}
      </p>
      <div className="col" style={{ gap: 8 }} role="radiogroup" aria-label={tr('কী ভুল', 'What is wrong')}>
        {options.map((o) => (
          <button key={o} role="radio" aria-checked={pick === o} className={`glass option press${pick === o ? ' on' : ''}`} onClick={() => setPick(o)}>
            <span className="radio" aria-hidden="true" />
            {o}
          </button>
        ))}
      </div>
      <button className="btn be" disabled={!pick} onClick={onSend}>
        <Icon name="flag" /> {tr('জানান', 'Send report')}
      </button>
    </Sheet>
  );
}
