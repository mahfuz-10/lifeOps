// A canned answer for testing the app without an API key: set LIFEOPS_NOTICE_MOCK=1.
// The institution and details are made up.
import type { NoticeAnswer, NoticeRead } from './schema';

export function mockNotice(today: string): NoticeRead {
  const t = new Date(`${today}T12:00:00`);
  const plus = (days: number) => {
    const d = new Date(t);
    d.setDate(d.getDate() + days);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  return {
    is_notice: true,
    not_notice_reason: null,
    kind: 'admission',
    title: 'Sample Science University admission 2026-27',
    short: 'SSU admission',
    authority: 'Sample Science University',
    website: 'admission.ssu.example',
    language: 'bn',
    pages: 2,
    deadline: { date: plus(11), time: '23:59', page: 1 },
    fee: { amount: 1100, note: 'Pay by bKash, Rocket or Nagad after submitting the form', page: 1 },
    documents: [
      { key: 'ssc', title: 'SSC transcript', page: 1 },
      { key: 'hsc', title: 'HSC transcript', page: 1 },
      { key: 'photo', title: 'Passport-size photo (300x300)', page: 1 },
      { key: 'birth_certificate', title: 'Birth registration certificate', page: 2 },
    ],
    steps: [
      { title: 'Fill in the online form', detail: 'Use your SSC and HSC roll and registration numbers.', documents: [0, 1], opens_on: null, page: 1 },
      { title: 'Pay the application fee', detail: 'Keep the transaction ID; you will need it to log in.', documents: [], opens_on: null, page: 1 },
      { title: 'Upload your photo and papers', detail: null, documents: [2, 3], opens_on: null, page: 1 },
      { title: 'Download the admit card', detail: 'Print it in colour and bring it to the exam.', documents: [], opens_on: plus(20), page: 2 },
      { title: 'Sit the admission test', detail: null, documents: [], opens_on: plus(30), page: 2 },
    ],
    dates: [
      { label: 'Admit card download', date: plus(20), time: null, page: 2 },
      { label: 'Admission test', date: plus(30), time: '10:00', page: 2 },
    ],
    eligibility: [
      { label: 'Passed HSC or equivalent in 2025 or 2026', page: 1 },
      { label: 'GPA 3.50 or more in both SSC and HSC', page: 1 },
    ],
    warnings: ['The fee for the arts unit may differ; page 2 is partly unreadable.'],
  };
}

export function mockAnswer(question: string): NoticeAnswer {
  if (/fee|ফি|টাকা|pay/i.test(question))
    return { found: true, answer: 'The application fee is Tk 1,100, paid by bKash, Rocket or Nagad after you submit the form. The arts unit fee may differ.', pages: [1] };
  if (/admit|প্রবেশপত্র|exam|পরীক্ষা/i.test(question))
    return { found: true, answer: 'Admit cards can be downloaded from the admission website about three weeks after applications close. Print it in colour.', pages: [2] };
  return { found: false, answer: 'The notice does not mention this. You could ask the admission office of Sample Science University.', pages: [] };
}
