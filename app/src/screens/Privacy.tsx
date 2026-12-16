// What LifeOps keeps, where, and what leaves the phone. Plain words, both languages.
import type { ReactNode } from 'react';
import { Icon, type IconName } from '../components/Icon';
import { BackButton, TopBar } from '../components/bits';
import { tr } from '../lib/i18n';

const UPDATED = { bn: '১৭ ডিসেম্বর ২০২৬', en: '17 December 2026' };

function Part({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) {
  return (
    <section className="glass priv-part">
      <div className="row" style={{ gap: 12 }}>
        <span className="sq si">
          <Icon name={icon} />
        </span>
        <h2 className="priv-h">{title}</h2>
      </div>
      <div className="priv-body">{children}</div>
    </section>
  );
}

export default function Privacy() {
  return (
    <div className="screen" data-screen="privacy">
      <div className="wrap" style={{ maxWidth: 760 }}>
        <TopBar left={<BackButton fallback="/" />} title={tr('গোপনীয়তা', 'Privacy')} />
        <div>
          <h1 className="h1">
            {tr('আপনার তথ্য,', 'Your data')}
            <br />
            <span className="grad">{tr('আপনার ফোনে।', 'stays on your phone.')}</span>
          </h1>
          <p className="mut" style={{ fontSize: 14.5, marginTop: 6 }}>
            {tr(`শেষ হালনাগাদ: ${UPDATED.bn}`, `Last updated: ${UPDATED.en}`)}
          </p>
        </div>

        <Part icon="lock" title={tr('যা এই ফোনেই থাকে', 'What stays on this phone')}>
          <p>
            {tr(
              'আপনার নাম, রক্তের গ্রুপ, জরুরি যোগাযোগ, প্ল্যান, টাইমলাইন, ভল্টের কাগজ আর নোটিশের কপি শুধু এই ফোনের browser-এ থাকে। LifeOps-এর কোনো account বা সার্ভারে এগুলো রাখা হয় না।',
              'Your name, blood group, emergency contacts, plans, timeline, vault papers and copies of your notices are kept only in this phone’s browser. LifeOps has no account or server that stores them.',
            )}
          </p>
          <p>
            {tr(
              'Browser-এর তথ্য মুছলে বা app মুছে দিলে এগুলোও মুছে যায়। তাই মাঝে মাঝে Account থেকে backup নিয়ে রাখুন।',
              'Clearing the browser’s data or removing the app deletes them too, so take a backup from Account now and then.',
            )}
          </p>
        </Part>

        <Part icon="sparkle" title={tr('AI দিয়ে নোটিশ পড়া', 'Reading a notice with AI')}>
          <p>
            {tr(
              'আপনি নিজে কোনো নোটিশ পড়াতে দিলে বা নোটিশ নিয়ে প্রশ্ন করলে, শুধু সেই নোটিশটা (ছবি, PDF বা লেখা) আর প্রশ্নটা LifeOps-এর সার্ভার হয়ে Anthropic-এর Claude AI-তে যায়। আপনার নাম, ভল্ট বা অন্য কিছু যায় না।',
              'When you choose to have a notice read, or ask about one, only that notice (photo, PDF or text) and your question go through the LifeOps server to Anthropic’s Claude AI. Your name, vault and anything else are not sent.',
            )}
          </p>
          <p>
            {tr(
              'LifeOps-এর সার্ভার নোটিশটা রাখে না, শুধু উত্তর ফেরত দেয়। Anthropic নোটিশটা কীভাবে সামলায় তা তাদের নিজস্ব নীতিতে বলা আছে (anthropic.com/legal/privacy)।',
              'The LifeOps server does not keep the notice; it only passes back the answer. How Anthropic handles it is set out in its own policy (anthropic.com/legal/privacy).',
            )}
          </p>
          <p>
            {tr(
              'অপব্যবহার ঠেকাতে সার্ভার দিনে কতবার পড়া হলো তা IP ঠিকানা ধরে গোনে। এই হিসাব শুধু মেমরিতে থাকে, প্রতিদিন মুছে যায়।',
              'To prevent abuse, the server counts reads per IP address each day. The count is kept only in memory and is wiped daily.',
            )}
          </p>
        </Part>

        <Part icon="pin" title={tr('লোকেশন', 'Location')}>
          <p>
            {tr(
              'কাছের হাসপাতাল, ব্লাড ব্যাংক বা থানা খুঁজতে আপনি অনুমতি দিলে ফোনের লোকেশন নেওয়া হয়। খোঁজার জন্য সেই জায়গার আশেপাশের এলাকা OpenStreetMap-এর সার্ভারে (Overpass, Nominatim) পাঠানো হয়। লোকেশন কোথাও জমা রাখা হয় না।',
              'To find the nearest hospital, blood bank or police station, the app uses your phone’s location if you allow it. The area around it is sent to OpenStreetMap servers (Overpass, Nominatim) to search. Your location is not stored anywhere.',
            )}
          </p>
          <p>
            {tr('পথ দেখতে চাইলে Google Maps খোলে; তখন Google-এর নিজস্ব নীতি প্রযোজ্য।', 'Directions open in Google Maps, where Google’s own policy applies.')}
          </p>
        </Part>

        <Part icon="shield" title={tr('যা LifeOps করে না', 'What LifeOps does not do')}>
          <ul>
            <li>{tr('কোনো বিজ্ঞাপন নেই, তথ্য বিক্রি হয় না।', 'No ads, and no data is sold.')}</li>
            <li>{tr('কোনো tracking বা analytics নেই।', 'No tracking or analytics.')}</li>
            <li>{tr('Account খুলতে হয় না, ফোন নম্বর বা ইমেইল লাগে না।', 'No account, phone number or email needed.')}</li>
          </ul>
        </Part>

        <Part icon="trash" title={tr('সব মুছে ফেলা', 'Deleting everything')}>
          <p>
            {tr(
              'Settings → "সব তথ্য মুছুন" চাপলে এই ফোনের সব তথ্য আর ফাইল মুছে যায়। যেহেতু LifeOps কোথাও কিছু রাখে না, এর বাইরে মোছার কিছু নেই।',
              'Settings → "Erase all data" removes every detail and file from this phone. LifeOps keeps nothing elsewhere, so there is nothing else to delete.',
            )}
          </p>
        </Part>

        <p className="sm mut" style={{ lineHeight: 1.55 }}>
          {tr(
            'জরুরি অবস্থায় সবসময় ৯৯৯-এ ফোন করুন। LifeOps-এর দেওয়া তারিখ, ফি আর ঠিকানা অফিসিয়াল নোটিশের সাথে মিলিয়ে নিন।',
            'In an emergency, always call 999. Check the dates, fees and addresses LifeOps shows against the official notice.',
          )}
        </p>
      </div>
    </div>
  );
}
