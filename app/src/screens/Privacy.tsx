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
              'আপনি নিজে কোনো নোটিশ পড়াতে দিলে বা নোটিশ নিয়ে প্রশ্ন করলে, শুধু সেই নোটিশটা (ছবি, PDF বা লেখা) আর প্রশ্নটা LifeOps-এর সার্ভার হয়ে একটা AI সেবায় যায়: Google-এর Gemini, বা Anthropic-এর Claude। আপনার নাম, ভল্ট বা অন্য কিছু যায় না।',
              'When you choose to have a notice read, or ask about one, only that notice (photo, PDF or text) and your question go through the LifeOps server to an AI service: Google’s Gemini, or Anthropic’s Claude. Your name, vault and anything else are not sent.',
            )}
          </p>
          <p>
            {tr(
              'LifeOps-এর সার্ভার নোটিশটা রাখে না, শুধু উত্তর ফেরত দেয়। Gemini-এর free সেবায় Google বলে, মান উন্নত করতে তাদের লোক পাঠানো লেখা পড়ে দেখতে পারে, তাই শুধু সবার জন্য প্রকাশিত নোটিশ দিন: NID নম্বর, মার্কশিট বা ফোন নম্বর আছে এমন কাগজ না। Google (ai.google.dev/gemini-api/terms) আর Anthropic (anthropic.com/legal/privacy) নিজেদের নীতিতে বাকিটা বলেছে।',
              'The LifeOps server does not keep the notice; it only passes back the answer. On Gemini’s free service, Google says its people may read what is sent to improve its products, so send only public notices, not papers that show your NID number, marks or phone number. Google (ai.google.dev/gemini-api/terms) and Anthropic (anthropic.com/legal/privacy) set out the rest in their own policies.',
            )}
          </p>
          <p>
            {tr(
              'অপব্যবহার ঠেকাতে সার্ভার দিনে কতবার পড়া হলো তা IP ঠিকানা ধরে গোনে। এই হিসাব শুধু মেমরিতে থাকে, প্রতিদিন মুছে যায়।',
              'To prevent abuse, the server counts reads per IP address each day. The count is kept only in memory and is wiped daily.',
            )}
          </p>
        </Part>

        <Part icon="cloud" title={tr('Sign in, sync, নোটিফিকেশন, SMS আর donor network (নিজে চালু করলে)', 'Sign-in, sync, notifications, SMS and the donor network (only if you turn them on)')}>
          <p>
            {tr(
              'Sync চালু করলে আপনার ইমেইল দিয়ে একটা account হয় (Supabase-এ)। আপনার সব তথ্য আর ফাইল ফোনেই আপনার sync password দিয়ে তালা দেওয়া হয়, তারপর cloud-এ যায়। সার্ভার বা আমরা কেউ এগুলো পড়তে পারি না। Password ভুলে গেলে cloud-এর কপি খোলা যায় না।',
              'Turning on sync makes an account with your e-mail (on Supabase). All your data and files are locked on the phone with your sync password before they go to the cloud; neither the server nor we can read them. A forgotten password cannot be recovered.',
            )}
          </p>
          <p>
            {tr(
              'SMS চালু করলে আপনার মোবাইল নম্বর আর ছোট বার্তা (প্ল্যানের নাম আর শেষ তারিখ) সার্ভারে খোলা অবস্থায় থাকে, কারণ SMS পাঠাতে এগুলো লাগে। SMS বন্ধ করলে নম্বর আর না-পাঠানো বার্তা মুছে যায়।',
              'Turning on SMS keeps your mobile number and the short messages (plan name and last date) on the server unencrypted, because sending needs them. Turning SMS off removes the number and unsent messages.',
            )}
          </p>
          <p>
            {tr(
              'app বন্ধ থাকলেও নোটিফিকেশন চালু করলে ফোনের browser একটা গোপন push ঠিকানা দেয়, সেটা আর মনে করানোর ছোট লেখা সার্ভারে থাকে। বন্ধ করলে মুছে যায়।',
              'Turning on notifications while the app is closed stores the private push address your browser gives, and the short reminder texts, on the server. Turning them off removes them.',
            )}
          </p>
          <p>
            {tr(
              'রক্তদাতা হলে সার্ভারে থাকে শুধু আপনার রক্তের গ্রুপ, শেষ রক্ত দেওয়ার তারিখ আর মোটামুটি ১ কি.মি. পর্যন্ত মেলানো জায়গা (ফোনেই গোল করা হয়)। নাম বা নম্বর না। কেউ রক্ত চাইলে donor-রা দেখেন গ্রুপ, হাসপাতাল বা এলাকা আর তাঁর লেখা, অনুরোধকারীর নাম-নম্বর না। আপনি “দিতে পারব” বললে তবেই আপনার দেওয়া নম্বর শুধু অনুরোধকারী দেখেন। donor বন্ধ করলে বা sign out করলে তালিকা থেকে নাম সরে যায়।',
              'As a donor, the server keeps only your blood group, last donation date and a location rounded to about 1 km on your phone. No name, no number. When someone asks for blood, donors see the group, the hospital or area and their note, not the name or number of the person asking. Only when you say “I can give” does the person asking see the number you enter. Turning donor mode off, or signing out, takes you off the list.',
            )}
          </p>
          <p>
            {tr(
              'Account → Sign in ও sync থেকে যেকোনো সময় account আর cloud-এর সব তথ্য মুছে ফেলা যায়।',
              'You can delete your account and everything in the cloud at any time from Account → Sign in and sync.',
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
            <li>{tr('Account ছাড়াই পুরো app চলে; sync, নোটিফিকেশন, SMS আর donor network ঐচ্ছিক।', 'The whole app works without an account; sync, notifications, SMS and the donor network are optional.')}</li>
          </ul>
        </Part>

        <Part icon="trash" title={tr('সব মুছে ফেলা', 'Deleting everything')}>
          <p>
            {tr(
              'Settings → "সব তথ্য মুছুন" চাপলে এই ফোনের সব তথ্য আর ফাইল মুছে যায়। Sync চালু থাকলে cloud-এর কপি আলাদা করে মুছুন।',
              'Settings → "Erase all data" removes every detail and file from this phone. If sync is on, delete the cloud copy separately.',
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
