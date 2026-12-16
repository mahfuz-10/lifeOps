import { useEffect, useState } from 'react';

/** The QR library loads on first use (it is precached, so this works offline too). */
type QRLib = typeof import('qrcode-generator');
let lib: Promise<QRLib> | null = null;
const loadQR = () => (lib ??= import('qrcode-generator').then((m) => ((m as { default?: QRLib }).default ?? m) as QRLib));

/** A real, scannable QR code drawn as SVG modules on a white rounded card. */
export function QR({ text, size = 92, label }: { text: string; size?: number; label: string }) {
  const [code, setCode] = useState<{ n: number; path: string } | null>(null);
  useEffect(() => {
    let live = true;
    void loadQR().then((qrcode) => {
      const qr = qrcode(0, 'M');
      // the library writes one byte per char code, so hand it the UTF-8 bytes (Bangla stays readable)
      qr.addData(String.fromCharCode(...new TextEncoder().encode(text)), 'Byte');
      qr.make();
      const count = qr.getModuleCount();
      let d = '';
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
        }
      }
      if (live) setCode({ n: count, path: d });
    });
    return () => {
      live = false;
    };
  }, [text]);
  const pad = 3;
  const n = code?.n ?? 25;
  return (
    <svg width={size} height={size} viewBox={`${-pad} ${-pad} ${n + pad * 2} ${n + pad * 2}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect x={-pad} y={-pad} width={n + pad * 2} height={n + pad * 2} rx={(n + pad * 2) * 0.11} fill="#fff" />
      {code && <path d={code.path} fill="#0A0B16" />}
    </svg>
  );
}
