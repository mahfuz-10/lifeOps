import type { IconName } from '../components/Icon';
import { tr } from '../lib/i18n';

export interface Guide {
  id: string;
  title: string;
  sub: string;
  icon: IconName;
  tone: string;
  glow: string;
  /** search words in both languages */
  keys: string;
}

export const guides = (): Guide[] => [
  {
    id: 'admission',
    title: tr('বিশ্ববিদ্যালয় ভর্তি', 'University admission'),
    sub: tr('পাবলিক, গুচ্ছ, প্রকৌশল', 'Public, cluster, engineering'),
    icon: 'cap',
    tone: 'sj',
    glow: 'rgba(46,242,192,.5)',
    keys: 'ভর্তি বিশ্ববিদ্যালয় admission university রাবি gst buet গুচ্ছ',
  },
  {
    id: 'passport',
    title: tr('পাসপোর্ট', 'Passport'),
    sub: tr('নতুন বা নবায়ন · ৬ ধাপ', 'New or renewal · 6 steps'),
    icon: 'passport',
    tone: 'si',
    glow: 'rgba(139,123,255,.6)',
    keys: 'পাসপোর্ট passport নবায়ন renewal ই-পাসপোর্ট e-passport',
  },
  {
    id: 'license',
    title: tr('ড্রাইভিং লাইসেন্স', 'Driving licence'),
    sub: tr('লার্নার থেকে স্মার্ট কার্ড', 'From learner to smart card'),
    icon: 'idcard',
    tone: 'sb',
    glow: 'rgba(111,180,255,.5)',
    keys: 'লাইসেন্স license licence ড্রাইভিং driving brta গাড়ি car',
  },
  {
    id: 'job',
    title: tr('চাকরির notice', 'Job circular'),
    sub: tr('কী লাগবে, বুঝিয়ে দেব', 'What you need, explained'),
    icon: 'briefcase',
    tone: 'sp',
    glow: 'rgba(255,111,181,.5)',
    keys: 'চাকরি job নিয়োগ recruitment বিজ্ঞপ্তি সার্কুলার circular',
  },
];
