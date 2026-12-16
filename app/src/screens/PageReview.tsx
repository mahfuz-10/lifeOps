// Before reading: the photos of a notice as pages, to add more, turn, crop,
// reorder or remove, and to make faint print clearer.
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { Switch, TopBar, useBack } from '../components/bits';
import { bn } from '../lib/bn';
import { tr } from '../lib/i18n';
import { MAX_PAGES, renderPage, type Crop, type Page, type Rotation } from '../lib/notice';

type Pages = Extract<import('../lib/notice').Source, { kind: 'pages' }>;

/** a small preview that follows the page's turn, crop and clearer setting */
function usePreview(page: Page, clearer: boolean, side = 520) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    let made: string | null = null;
    void renderPage(page, clearer, side, 0.8).then((b) => {
      if (!live) return;
      made = URL.createObjectURL(b ?? page.file);
      setUrl(made);
    });
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [page, clearer, side]);
  return url;
}

function PageCard({
  page,
  index,
  count,
  clearer,
  onTurn,
  onCrop,
  onEarlier,
  onRemove,
}: {
  page: Page;
  index: number;
  count: number;
  clearer: boolean;
  onTurn: () => void;
  onCrop: () => void;
  onEarlier: () => void;
  onRemove: () => void;
}) {
  const url = usePreview(page, clearer);
  const n = index + 1;
  return (
    <li className="glass rv-page">
      <div className="rv-img">
        {url ? <img src={url} alt={tr(`পাতা ${bn(n)}`, `Page ${n}`)} /> : <span className="spinner" />}
        <b className="rv-no">{bn(n)}</b>
      </div>
      <div className="rv-tools">
        <button className="ib" onClick={onTurn} aria-label={tr(`পাতা ${bn(n)} ঘোরান`, `Turn page ${n}`)}>
          <Icon name="refresh" size={18} />
        </button>
        <button className="ib" onClick={onCrop} aria-label={tr(`পাতা ${bn(n)} কাটুন`, `Crop page ${n}`)}>
          <Icon name="scan" size={18} />
        </button>
        {count > 1 && index > 0 && (
          <button className="ib" onClick={onEarlier} aria-label={tr(`পাতা ${bn(n)} আগে নিন`, `Move page ${n} earlier`)}>
            <Icon name="back" size={18} />
          </button>
        )}
        <button className="ib" onClick={onRemove} aria-label={tr(`পাতা ${bn(n)} বাদ দিন`, `Remove page ${n}`)}>
          <Icon name="trash" size={18} />
        </button>
      </div>
    </li>
  );
}

/** Drag the corners (or the box) to keep only the notice. */
function CropSheet({ page, onDone, onClose }: { page: Page | null; onDone: (c: Crop | undefined) => void; onClose: () => void }) {
  const [box, setBox] = useState<Crop>({ x: 0, y: 0, w: 1, h: 1 });
  const area = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mode: string; x: number; y: number; start: Crop } | null>(null);
  const shown = page ? { ...page, crop: undefined } : null;
  const url = usePreviewOrNull(shown);
  useEffect(() => {
    if (page) setBox(page.crop ?? { x: 0, y: 0, w: 1, h: 1 });
  }, [page]);

  const down = (mode: string) => (e: RPointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      (e.target as Element).setPointerCapture(e.pointerId);
    } catch {
      /* the pointer is gone already */
    }
    drag.current = { mode, x: e.clientX, y: e.clientY, start: box };
  };
  const move = (e: RPointerEvent) => {
    const d = drag.current;
    const r = area.current?.getBoundingClientRect();
    if (!d || !r) return;
    const dx = (e.clientX - d.x) / r.width;
    const dy = (e.clientY - d.y) / r.height;
    const s = d.start;
    const MIN = 0.12;
    let { x, y, w, h } = s;
    if (d.mode === 'move') {
      x = Math.min(1 - w, Math.max(0, s.x + dx));
      y = Math.min(1 - h, Math.max(0, s.y + dy));
    } else {
      if (d.mode.includes('l')) {
        x = Math.min(s.x + s.w - MIN, Math.max(0, s.x + dx));
        w = s.w + (s.x - x);
      }
      if (d.mode.includes('r')) w = Math.min(1 - s.x, Math.max(MIN, s.w + dx));
      if (d.mode.includes('t')) {
        y = Math.min(s.y + s.h - MIN, Math.max(0, s.y + dy));
        h = s.h + (s.y - y);
      }
      if (d.mode.includes('b')) h = Math.min(1 - s.y, Math.max(MIN, s.h + dy));
    }
    setBox({ x, y, w, h });
  };
  const up = () => (drag.current = null);
  const pct = (v: number) => `${v * 100}%`;

  return (
    <Sheet open={!!page} onClose={onClose} title={tr('পাতা কাটুন', 'Crop the page')}>
      <p className="t2" style={{ marginTop: -4, marginBottom: 12 }}>
        {tr('কোনা টেনে শুধু নোটিশটুকু রাখুন।', 'Drag the corners to keep only the notice.')}
      </p>
      <div className="crop-wrap">
        {url && (
          <div className="crop-area" ref={area} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
            <img src={url} alt="" draggable={false} />
            <div className="crop-box" style={{ left: pct(box.x), top: pct(box.y), width: pct(box.w), height: pct(box.h) }} onPointerDown={down('move')}>
              {['tl', 'tr', 'bl', 'br'].map((c) => (
                <span key={c} className={`crop-h ${c}`} onPointerDown={down(c)} aria-hidden="true" />
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="row" style={{ gap: 8, marginTop: 14 }}>
        <button className="btn bg" style={{ flex: 1 }} onClick={() => onDone(undefined)}>
          {tr('পুরোটা রাখুন', 'Keep it all')}
        </button>
        <button className="btn bp" style={{ flex: 1 }} onClick={() => onDone(box.w > 0.98 && box.h > 0.98 ? undefined : box)} data-autofocus>
          <Icon name="check" size={18} stroke={2.5} /> {tr('ঠিক আছে', 'Done')}
        </button>
      </div>
    </Sheet>
  );
}

function usePreviewOrNull(page: Page | null) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!page) return setUrl(null);
    let live = true;
    let made: string | null = null;
    void renderPage(page, false, 900, 0.8).then((b) => {
      if (!live) return;
      made = URL.createObjectURL(b ?? page.file);
      setUrl(made);
    });
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [page]);
  return url;
}

export default function PageReview({
  source,
  onChange,
  onAdd,
  onRead,
}: {
  source: Pages;
  onChange: (s: Pages) => void;
  onAdd: (camera: boolean) => void;
  onRead: () => void;
}) {
  const close = useBack('/');
  const { pages, clearer } = source;
  const [cropping, setCropping] = useState<Page | null>(null);
  const set = (next: Page[]) => onChange({ ...source, pages: next });
  const update = (id: string, patch: Partial<Page>) => set(pages.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const full = pages.length >= MAX_PAGES;
  const n = pages.length;

  return (
    <div className="screen" data-screen="scan">
      <div className="wrap">
        <TopBar
          left={
            <button className="ib" aria-label={tr('বন্ধ করুন', 'Close')} onClick={close}>
              <Icon name="close" />
            </button>
          }
          title={tr('নোটিশের পাতা', 'Notice pages')}
        />
        <div>
          <h1 className="h1">
            {tr('সব পাতা', 'All the pages')}
            <br />
            <span className="grad">{tr('ঠিক আছে তো?', 'in there?')}</span>
          </h1>
          <p className="mut" style={{ fontSize: 14.5, marginTop: 6 }}>
            {tr(
              'নোটিশ কয়েক পাতার হলে প্রতিটা পাতার ছবি যোগ করুন, তারপর একসাথে পড়ানো হবে।',
              'If the notice has more pages, add a photo of each one. They are read together.',
            )}
          </p>
        </div>

        <ol className="rv-grid">
          {pages.map((p, i) => (
            <PageCard
              key={p.id}
              page={p}
              index={i}
              count={n}
              clearer={clearer}
              onTurn={() => update(p.id, { rotate: (((p.rotate + 90) % 360) as Rotation), crop: undefined })}
              onCrop={() => setCropping(p)}
              onEarlier={() => set([...pages.slice(0, i - 1), p, pages[i - 1], ...pages.slice(i + 1)])}
              onRemove={() => set(pages.filter((x) => x.id !== p.id))}
            />
          ))}
          {!full && (
            <li className="rv-add">
              <button className="glass press" onClick={() => onAdd(true)}>
                <Icon name="camera" size={26} />
                <b>{tr('আরেক পাতা তুলুন', 'Take another page')}</b>
              </button>
              <button className="glass press" onClick={() => onAdd(false)}>
                <Icon name="upload" size={22} />
                <span>{tr('গ্যালারি থেকে', 'From gallery')}</span>
              </button>
            </li>
          )}
        </ol>
        {full && <p className="sm mut">{tr(`সর্বোচ্চ ${bn(MAX_PAGES)} পাতা।`, `Up to ${MAX_PAGES} pages.`)}</p>}

        <div className="glass li" style={{ padding: '12px 16px' }}>
          <span className="sq si">
            <Icon name="sparkle" />
          </span>
          <span className="grow">
            <span className="t1" style={{ display: 'block' }}>
              {tr('লেখা পরিষ্কার করুন', 'Make the print clearer')}
            </span>
            <span className="t2" style={{ display: 'block' }}>
              {tr('অন্ধকার বা হালকা ছবির জন্য: সাদা-কালো, বেশি কনট্রাস্ট', 'For dark or faint photos: black and white, more contrast')}
            </span>
          </span>
          <Switch on={clearer} onToggle={() => onChange({ ...source, clearer: !clearer })} label={tr('লেখা পরিষ্কার করুন', 'Make the print clearer')} />
        </div>
        <div className="d-only">
          <button className="btn bp" onClick={onRead} disabled={!n}>
            <Icon name="sparkle" size={20} /> {n > 1 ? tr(`${bn(n)} পাতা পড়ুন`, `Read ${n} pages`) : tr('নোটিশ পড়ুন', 'Read the notice')}
          </button>
        </div>
      </div>

      <div className="foot m-only">
        <button className="btn bp" onClick={onRead} disabled={!n}>
          <Icon name="sparkle" size={20} /> {n > 1 ? tr(`${bn(n)} পাতা পড়ুন`, `Read ${n} pages`) : tr('নোটিশ পড়ুন', 'Read the notice')}
        </button>
      </div>

      <CropSheet
        page={cropping}
        onClose={() => setCropping(null)}
        onDone={(c) => {
          if (cropping) update(cropping.id, { crop: c });
          setCropping(null);
        }}
      />
    </div>
  );
}
