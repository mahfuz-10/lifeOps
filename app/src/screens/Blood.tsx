import { Fragment, useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { useToast } from '../components/Toast';
import { BackButton, SectionHead, TopBar } from '../components/bits';
import { bn, bnKm, clock } from '../lib/bn';
import { canListen, listen, shareOrCopy } from '../lib/device';
import { mapsSearchUrl, useWhere } from '../lib/nearby';
import { useStore } from '../state/store';
import { tr } from '../lib/i18n';

const GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
/** Who a patient can receive red cells from. */
const CAN_RECEIVE: Record<string, string[]> = {
  'O-': ['O-'],
  'O+': ['O+', 'O-'],
  'A-': ['A-', 'O-'],
  'A+': ['A+', 'A-', 'O+', 'O-'],
  'B-': ['B-', 'O-'],
  'B+': ['B+', 'B-', 'O+', 'O-'],
  'AB-': ['AB-', 'A-', 'B-', 'O-'],
  'AB+': GROUPS,
};
/** months a donor waits between whole-blood donations */
const GAP_MONTHS = 4;
const RANGE_KM = 3;

interface Donor {
  id: string;
  group: string;
  area: string;
  km: number;
  monthsAgo: number;
  /** position on the radar, degrees (0 = east, negative = north) */
  angle: number;
}
/* Sample donors: no names or numbers, only area and rough distance. */
const donors = (): Donor[] => [
  { id: 'd1', group: 'B+', area: tr('মিরপুর ১০', 'Mirpur 10'), km: 1.2, monthsAgo: 5, angle: -30 },
  { id: 'd2', group: 'O-', area: tr('পল্লবী', 'Pallabi'), km: 2.3, monthsAgo: 8, angle: -145 },
  { id: 'd3', group: 'B+', area: tr('কাজীপাড়া', 'Kazipara'), km: 2.6, monthsAgo: 6, angle: 40 },
  { id: 'd4', group: 'O+', area: tr('মিরপুর ২', 'Mirpur 2'), km: 1.9, monthsAgo: 2, angle: 150 },
  { id: 'd5', group: 'B-', area: tr('মিরপুর ১১', 'Mirpur 11'), km: 1.5, monthsAgo: 1, angle: -95 },
  { id: 'd6', group: 'O+', area: tr('শেওড়াপাড়া', 'Shewrapara'), km: 2.8, monthsAgo: 7, angle: 180 },
  { id: 'd7', group: 'B+', area: tr('রূপনগর', 'Rupnagar'), km: 2.9, monthsAgo: 9, angle: 125 },
  { id: 'd8', group: 'O-', area: tr('মিরপুর ১', 'Mirpur 1'), km: 3.0, monthsAgo: 4, angle: -55 },
  { id: 'd9', group: 'A+', area: tr('মিরপুর ১২', 'Mirpur 12'), km: 1.1, monthsAgo: 6, angle: 110 },
  { id: 'd10', group: 'AB+', area: tr('পল্লবী', 'Pallabi'), km: 2.0, monthsAgo: 5, angle: -120 },
  { id: 'd11', group: 'A-', area: tr('কাজীপাড়া', 'Kazipara'), km: 2.4, monthsAgo: 10, angle: 20 },
  { id: 'd12', group: 'AB-', area: tr('মিরপুর ২', 'Mirpur 2'), km: 2.7, monthsAgo: 3, angle: -170 },
  { id: 'd13', group: 'B+', area: tr('মিরপুর ৬', 'Mirpur 6'), km: 2.1, monthsAgo: 11, angle: 8 },
  { id: 'd14', group: 'O+', area: tr('মিরপুর ১৩', 'Mirpur 13'), km: 1.7, monthsAgo: 5, angle: 75 },
];

function parseGroup(text: string): string | null {
  const latin = text.toUpperCase().match(/(AB|A|B|O)\s*(\+|-|POSITIVE|NEGATIVE|POS|NEG)/);
  if (latin) return latin[1] + (latin[2] === '+' || latin[2].startsWith('POS') ? '+' : '-');
  const bnm = text.match(/(এবি|এ|বি|ও)\s*(পজিটিভ|পজেটিভ|নেগেটিভ|নেগিটিভ)/);
  if (bnm) {
    const g = ({ এবি: 'AB', এ: 'A', বি: 'B', ও: 'O' } as Record<string, string>)[bnm[1]];
    return g + (bnm[2].startsWith('প') ? '+' : '-');
  }
  return null;
}

export default function Blood() {
  const { state, dispatch } = useStore();
  const toast = useToast();
  const [groupOpen, setGroupOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const stopRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopRef.current?.(), []);

  const { group } = state.bloodNeed;
  const quote = state.bloodNeed.quote ?? tr(`আমার এলাকায় ${group} রক্ত দরকার`, `I need ${group} blood near me`);
  const from = CAN_RECEIVE[group] ?? [];
  const compatible = donors().filter((d) => from.includes(d.group));
  const ready = compatible.filter((d) => d.monthsAgo >= GAP_MONTHS).sort((a, b) => a.km - b.km);
  const list = showAll ? ready : ready.slice(0, 2);
  const req = state.bloodRequest;
  const demo = state.mode === 'demo';
  const { where } = useWhere(demo ? '' : state.profile.area);
  const banksUrl = mapsSearchUrl('blood bank', where);

  const shareRequest = async () => {
    const area = state.profile.area.trim();
    const text = tr(
      `জরুরি: ${group} রক্ত দরকার${area ? `, ${area}` : ''}। রোগী নিতে পারবেন: ${from.join(', ')}। আপনি দিতে পারলে বা কাউকে চিনলে যোগাযোগ করুন।`,
      `Urgent: ${group} blood needed${area ? ` in ${area}` : ''}. The patient can receive ${from.join(', ')}. If you can donate or know someone who can, please get in touch.`,
    );
    const r = await shareOrCopy({ title: tr('রক্তের অনুরোধ', 'Blood request'), text });
    if (r === 'copied') toast(tr('অনুরোধ কপি হয়েছে, WhatsApp বা Facebook-এ পাঠান', 'Request copied. Paste it into WhatsApp or Facebook'), 'ok');
    else if (r === 'failed') toast(text, 'info');
  };

  const send = () => {
    if (sending || req || ready.length === 0) return;
    setSending(true);
    setTimeout(() => {
      dispatch({ type: 'bloodRequest', to: ready.length });
      setSending(false);
    }, 1200);
  };

  const mic = () => {
    if (listening) {
      stopRef.current?.();
      return;
    }
    if (!canListen()) {
      toast(tr('এই browser-এ ভয়েস চলে না, গ্রুপ বেছে নিন', "Voice isn't supported here. Please pick the group"), 'warn');
      setGroupOpen(true);
      return;
    }
    let heard = '';
    const stop = listen({
      onText: (t) => {
        heard = t;
      },
      onEnd: (err) => {
        setListening(false);
        stopRef.current = null;
        if (err === 'not-allowed') return toast(tr('মাইক্রোফোনের অনুমতি দিন', 'Please allow the microphone'), 'warn');
        if (!heard) return;
        const g = parseGroup(heard);
        if (g) {
          dispatch({ type: 'bloodNeed', group: g, quote: heard });
          toast(tr(`${g} রক্তের donor খুঁজছি`, `Looking for ${g} donors`), 'ok');
        } else {
          toast(tr('রক্তের গ্রুপ বুঝতে পারিনি, বেছে নিন', "Couldn't catch the blood group. Please pick it"), 'warn');
          setGroupOpen(true);
        }
      },
    });
    if (stop) {
      stopRef.current = stop;
      setListening(true);
    }
  };

  return (
    <div className="screen" data-screen="blood">
      <div className="wrap">
        <TopBar left={<BackButton fallback="/sos" />} title={tr('রক্ত খুঁজুন', 'Find blood')} />

        <div className="split blood-split">
        <div className="col-a">
        <section className="holo e" aria-label={tr('আপনার অনুরোধ', 'Your request')}>
          <div className="in" style={{ padding: 16 }}>
            <div className="row" style={{ gap: 10 }}>
              <button className={`sq need-mic${listening ? ' live' : ''}`} onClick={mic} aria-label={listening ? tr('শোনা বন্ধ করুন', 'Stop listening') : tr('বলে দিন কোন রক্ত দরকার', 'Say which blood group you need')}>
                <Icon name="mic" />
              </button>
              <div className="quote">{listening ? tr('শুনছি… বলুন কোন গ্রুপ দরকার', 'Listening… say the blood group') : `“${quote}”`}</div>
            </div>
            <div className="row" style={{ gap: 6, marginTop: 12, flexWrap: 'wrap' }}>
              <button className="tag te" onClick={() => setGroupOpen(true)} aria-label={tr(`গ্রুপ ${group}, বদলাতে চাপুন`, `Group ${group}, tap to change`)}>
                {tr('গ্রুপ', 'Group')} {group} <Icon name="edit" size={12} />
              </button>
              {state.profile.area && <span className="tag te">{state.profile.area.split(',')[0]}</span>}
              <span className="tag tn">
                {tr('নিতে পারবেন', 'Can receive')}: {from.join(' ')}
              </span>
            </div>
          </div>
        </section>

        {demo ? (
        <div className="glass radar" role="img" aria-label={tr(
            `${bn(compatible.length)} জন donor ${bn(RANGE_KM)} কিলোমিটারের মধ্যে, ${bn(ready.length)} জন এখন দিতে পারবেন`,
            `${compatible.length} donors within ${RANGE_KM} km, ${ready.length} can donate now`,
          )}>
          <div className="ring r1" />
          <div className="ring r2" />
          <div className="ring r3" />
          <div className="sweep" />
          <span className="me-dot" />
          <span className="sm me-label">{tr('আপনি', 'You')}</span>
          {compatible.map((d, i) => {
            const r = (d.km / RANGE_KM) * 108;
            const x = Math.cos((d.angle * Math.PI) / 180) * r;
            const y = Math.sin((d.angle * Math.PI) / 180) * r;
            return (
              <span
                key={d.id}
                className={`blip${d.monthsAgo >= GAP_MONTHS ? '' : ' wait'}`}
                style={{ left: `calc(50% + ${x.toFixed(1)}px)`, top: `calc(50% + ${y.toFixed(1)}px)`, animationDelay: `${i * 90}ms` }}
              >
                {d.group}
              </span>
            );
          })}
          <span className="sm mut radar-l">
            {tr(`${bn(ready.length)} জন donor · ${bn(RANGE_KM)} কি.মি.-এর মধ্যে`, `${ready.length} donors · within ${RANGE_KM} km`)}
          </span>
          <span className="sm mut radar-r">{tr('নাম গোপন', 'Names hidden')}</span>
        </div>

        ) : (
          <WaysCard group={group} from={from} share={shareRequest} banks={banksUrl} />
        )}
        </div>
        <div className="col-b sticky">
        {demo ? (
          <>
        {req && (
          <div className="glass sent" role="status">
            <span className="pulse-dot" aria-hidden="true" />
            <div className="grow">
              <div className="t1">
                {tr(`${bn(req.to)} জনের কাছে অনুরোধ গেছে`, `Request sent to ${req.to} donors`)} · {req.group}
              </div>
              <div className="t2">
                {tr('কেউ রাজি হলে নোটিফিকেশন পাবেন', "You'll be notified when someone agrees")} · {clock(req.sentAt)}
              </div>
              <div className="t2 demo-line">
                {tr('নমুনা: আসল অনুরোধ যায়নি। জরুরি হলে ১৬২৬৩ বা ৯৯৯-এ কল করুন।', 'Sample: no real request was sent. In an emergency, call 16263 or 999.')}
              </div>
            </div>
            <button className="link sm" style={{ color: 'var(--ember-ink)', fontWeight: 600 }} onClick={() => dispatch({ type: 'cancelBlood' })}>
              {tr('বাতিল', 'Cancel')}
            </button>
          </div>
        )}

        {ready.length > 0 ? (
          <div className="glass" style={{ padding: '3px 0' }}>
            {list.map((d, i) => (
              <Fragment key={d.id}>
                {i > 0 && <div className="dv" />}
                <div className="li">
                  <span className="sq se" style={{ fontWeight: 800, fontSize: 15 }}>
                    {d.group}
                  </span>
                  <div className="grow">
                    <div className="t1">
                      {d.area}
                    </div>
                    <div className="t2">
                      {tr(
                        `${bnKm(d.km)} কি.মি. দূরে · শেষ দিয়েছেন ${bn(d.monthsAgo)} মাস আগে`,
                        `${bnKm(d.km)} km away · last gave ${d.monthsAgo} months ago`,
                      )}
                    </div>
                  </div>
                  <span className="tag tj">{tr('দিতে পারবেন', 'Can donate')}</span>
                </div>
              </Fragment>
            ))}
            {ready.length > 2 && (
              <>
                <div className="dv" />
                <button className="li press more" onClick={() => setShowAll((s) => !s)} aria-expanded={showAll}>
                  {showAll ? tr('কম দেখান', 'Show less') : tr(`আরও ${bn(ready.length - 2)} জন দেখুন`, `Show ${ready.length - 2} more`)}
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="glass li">
            <span className="sq se">
              <Icon name="info" />
            </span>
            <div className="t2">
              {tr(
                `এই মুহূর্তে কাছে ${group} দিতে পারেন এমন কেউ নেই। নিচের ব্লাড ব্যাংকে যোগাযোগ করুন।`,
                `No one nearby can give ${group} right now. Contact a blood bank below.`,
              )}
            </div>
          </div>
        )}

        <SectionHead title={tr('ব্লাড ব্যাংক ও সংগঠন', 'Blood banks and groups')} aside={tr('কাছের', 'Nearby')} />
        <div className="glass" style={{ padding: '3px 0' }}>
          {[
            { name: tr('[Blood bank-এর নাম]', '[Blood bank name]'), sub: tr('২.১ কি.মি. · ২৪ ঘণ্টা', '2.1 km · 24 hours'), icon: 'hospital' as const },
            { name: tr('[স্বেচ্ছাসেবী সংগঠনের নাম]', '[Volunteer group name]'), sub: tr('৩.০ কি.মি. · ১২০+ donor', '3.0 km · 120+ donors'), icon: 'users' as const },
          ].map((b, i) => (
            <Fragment key={b.name}>
              {i > 0 && <div className="dv" />}
              <div className="li">
                <span className="sq se">
                  <Icon name={b.icon} />
                </span>
                <div className="grow">
                  <div className="t1">{b.name}</div>
                  <div className="t2">{b.sub}</div>
                </div>
                <button
                  className="ib"
                  aria-label={tr(`${b.name}-এ কল করুন`, `Call ${b.name}`)}
                  style={{ background: 'var(--snow)', color: 'var(--on-snow)', border: 0 }}
                  onClick={() => toast(tr('নমুনা তথ্য: আসল নম্বর যুক্ত হলে সরাসরি কল যাবে', 'Sample data: direct calls arrive with verified numbers'), 'warn')}
                >
                  <Icon name="phone" />
                </button>
              </div>
            </Fragment>
          ))}
        </div>
        <div className="d-only blood-act">
        {req ? (
          <button className="btn bg" disabled>
            <Icon name="check" stroke={2.5} /> {tr('অনুরোধ পাঠানো হয়েছে', 'Request sent')}
          </button>
        ) : (
          <button className="btn be" onClick={send} disabled={sending || ready.length === 0}>
            {sending ? <span className="spinner" /> : <Icon name="send" />} {sending ? tr('পাঠাচ্ছি…', 'Sending…') : tr(`${bn(ready.length)} জনকে একসাথে অনুরোধ পাঠান`, `Ask all ${ready.length} donors at once`)}
          </button>
        )}
        <div className="note sm mut">
          <Icon name="lock" size={16} /> {tr('donor রাজি হলে তবেই নম্বর দেখা যাবে', 'You only see a number once the donor agrees')}
        </div>
        </div>
          </>
        ) : (
          <>
            <NetworkCard donor={state.donor.active} />
            <button className="btn be d-only" onClick={shareRequest}>
              <Icon name="share" /> {tr(`${group} রক্তের অনুরোধ শেয়ার করুন`, `Share a request for ${group} blood`)}
            </button>
          </>
        )}
        </div>
        </div>
      </div>

      <div className="foot m-only">
        {demo ? (
          <>
        {req ? (
          <button className="btn bg" disabled>
            <Icon name="check" stroke={2.5} /> {tr('অনুরোধ পাঠানো হয়েছে', 'Request sent')}
          </button>
        ) : (
          <button className="btn be" onClick={send} disabled={sending || ready.length === 0}>
            {sending ? <span className="spinner" /> : <Icon name="send" />} {sending ? tr('পাঠাচ্ছি…', 'Sending…') : tr(`${bn(ready.length)} জনকে একসাথে অনুরোধ পাঠান`, `Ask all ${ready.length} donors at once`)}
          </button>
        )}
        <div className="note sm mut">
          <Icon name="lock" size={16} /> {tr('donor রাজি হলে তবেই নম্বর দেখা যাবে', 'You only see a number once the donor agrees')}
        </div>
          </>
        ) : (
          <button className="btn be" onClick={shareRequest}>
            <Icon name="share" /> {tr(`${group} রক্তের অনুরোধ শেয়ার করুন`, `Share a request for ${group} blood`)}
          </button>
        )}
      </div>

      <Sheet open={groupOpen} onClose={() => setGroupOpen(false)} title={tr('কোন গ্রুপের রক্ত দরকার?', 'Which blood group do you need?')} tone="crisis">
        <div className="groups" role="radiogroup" aria-label={tr('রক্তের গ্রুপ', 'Blood group')}>
          {GROUPS.map((g) => (
            <button
              key={g}
              role="radio"
              aria-checked={g === group}
              className={`group-btn press${g === group ? ' on' : ''}`}
              onClick={() => {
                dispatch({ type: 'bloodNeed', group: g });
                setGroupOpen(false);
                setShowAll(false);
              }}
            >
              {g}
            </button>
          ))}
        </div>
        <p className="sm mut" style={{ lineHeight: 1.5 }}>
          {tr(
            'গ্রুপ বদলালে কারা দিতে পারবেন সেটা নিজে থেকে হিসাব হবে। যেমন B+ রোগী B+, B-, O+ আর O- থেকে নিতে পারেন।',
            'Change the group and we work out who can donate. For example, a B+ patient can receive B+, B-, O+ and O-.',
          )}
        </p>
      </Sheet>
    </div>
  );
}

/** Real ways to find blood today, anywhere in the country. */
function WaysCard({ group, from, share, banks }: { group: string; from: string[]; share: () => void; banks: string }) {
  return (
    <section className="glass ways" aria-label={tr('এখনই রক্ত পাওয়ার উপায়', 'Ways to find blood now')}>
      <h2 className="t1">{tr('এখনই রক্ত পাওয়ার উপায়', 'Ways to find blood now')}</h2>
      <ol>
        <li>
          <span className="way-no">1</span>
          <span className="grow">
            <b>{tr('অনুরোধ শেয়ার করুন', 'Share a request')}</b>
            <span className="t2">{tr(`WhatsApp, Facebook-এর রক্তদান গ্রুপ বা SMS-এ। ${from.join(', ')} গ্রুপের যে কেউ দিতে পারবেন।`, `On WhatsApp, Facebook blood groups or SMS. Anyone with ${from.join(', ')} can give.`)}</span>
          </span>
          <button className="ib" onClick={share} aria-label={tr('অনুরোধ শেয়ার করুন', 'Share a request')}>
            <Icon name="share" />
          </button>
        </li>
        <li>
          <span className="way-no">2</span>
          <span className="grow">
            <b>{tr('কাছের ব্লাড ব্যাংক', 'Nearest blood banks')}</b>
            <span className="t2">{tr(`ফোন করে জেনে নিন ${group} আছে কিনা`, `Call to ask whether they have ${group}`)}</span>
          </span>
          <a className="ib" href={banks} target="_blank" rel="noopener noreferrer" aria-label={tr('ম্যাপে ব্লাড ব্যাংক দেখুন', 'See blood banks on the map')}>
            <Icon name="navigate" />
          </a>
        </li>
        <li>
          <span className="way-no">3</span>
          <span className="grow">
            <b>{tr('স্বাস্থ্য বাতায়ন ১৬২৬৩', 'Health helpline 16263')}</b>
            <span className="t2">{tr('ডাক্তার পরামর্শ দেবেন কোথায় পাবেন', 'A doctor can advise where to go')}</span>
          </span>
          <a className="ib" href="tel:16263" aria-label={tr('১৬২৬৩-এ কল করুন', 'Call 16263')}>
            <Icon name="phone" />
          </a>
        </li>
      </ol>
    </section>
  );
}

function NetworkCard({ donor }: { donor: boolean }) {
  return (
    <div className="glass li" style={{ alignItems: 'flex-start', padding: 16 }}>
      <span className="sq se">
        <Icon name="users" />
      </span>
      <div className="grow">
        <div className="t1">{tr('LifeOps donor network আসছে', 'The LifeOps donor network is coming')}</div>
        <div className="t2" style={{ lineHeight: 1.5, marginTop: 2 }}>
          {tr(
            'চালু হলে আপনার অনুরোধ কাছের রাজি donor-দের কাছে নিজে থেকে যাবে, নাম-নম্বর গোপন রেখে।',
            'When it launches, your request will reach willing donors nearby automatically, with names and numbers kept private.',
          )}
        </div>
        <div className="t2" style={{ marginTop: 8, color: donor ? 'var(--jade)' : undefined }}>
          {donor
            ? tr('আপনি donor হিসেবে আছেন। ধন্যবাদ!', "You're signed up as a donor. Thank you!")
            : tr('ভল্ট থেকে donor হিসেবে নাম দিতে পারেন।', 'You can sign up as a donor from the Vault.')}
        </div>
      </div>
    </div>
  );
}
