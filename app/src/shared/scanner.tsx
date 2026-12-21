import { useEffect, useRef, useState } from 'react';

/** Lecture du QR code Go Pass par la caméra (BarcodeDetector), avec saisie manuelle en secours. */
export function Scanner({ onCode, busy }: { onCode: (code: string) => void; busy?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [cam, setCam] = useState(false);
  const [manual, setManual] = useState('');
  const supported = typeof window !== 'undefined' && 'BarcodeDetector' in window;
  const last = useRef({ code: '', at: 0 });

  useEffect(() => {
    if (!cam) return;
    let stream: MediaStream | null = null;
    let stop = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (!video.current) return;
        video.current.srcObject = stream; await video.current.play();
        const det = new (window as any).BarcodeDetector({ formats: ['qr_code'] });
        const loop = async () => {
          if (stop || !video.current) return;
          try {
            const r = await det.detect(video.current);
            const code = r[0]?.rawValue;
            if (code && (code !== last.current.code || Date.now() - last.current.at > 4000)) {
              last.current = { code, at: Date.now() }; onCode(code);
            }
          } catch { /* image pas prête */ }
          setTimeout(loop, 350);
        };
        loop();
      } catch { setCam(false); alert('Caméra indisponible : saisissez le code du Go Pass.'); }
    })();
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, [cam]);

  return (
    <div className="scanner">
      {cam ? <video ref={video} playsInline muted className="scan-video" /> : supported && (
        <button className="big-btn navy" onClick={() => setCam(true)}>📷 Scanner un Go Pass</button>)}
      {cam && <button className="btn" onClick={() => setCam(false)}>Fermer la caméra</button>}
      <form className="scan-manual" onSubmit={(e) => { e.preventDefault(); if (manual.trim()) { onCode(manual.trim()); setManual(''); } }}>
        <input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="Code du Go Pass" aria-label="Code du Go Pass" />
        <button className="btn primary" disabled={busy}>Valider</button>
      </form>
    </div>
  );
}
