// Diffusion des annonces de la régie sur les écrans (tablette, borne, AVI) et aperçu dans la console.
// Une annonce : image, vidéo ou texte seul, avec titre, message, QR code d'action et mention « Publicité ».
import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';

export type Ad = {
  id: string; title: string; media_url?: string | null; media_type: 'image' | 'video' | 'text'; duration_s: number;
  headline?: string | null; body?: string | null; cta_label?: string | null; cta_url?: string | null; bg_color?: string | null;
  weight?: number; advertiser?: string | null;
};

function Qr({ url }: { url: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => { QRCode.toDataURL(url, { margin: 1, width: 220 }).then(setSrc).catch(() => setSrc('')); }, [url]);
  return src ? <img className="ad-qr" src={src} alt="QR code de l'annonce" /> : null;
}

export function AdSlide({ ad, compact = false }: { ad: Ad; compact?: boolean }) {
  const text = ad.headline || ad.body;
  return (
    <div className={'ad-slide' + (compact ? ' compact' : '') + (ad.media_type === 'text' ? ' text-only' : '')} style={{ background: ad.bg_color || undefined }}>
      {ad.media_type === 'video' && ad.media_url ? <video className="ad-media" src={ad.media_url} autoPlay muted playsInline loop />
        : ad.media_type === 'image' && ad.media_url ? <img className="ad-media" src={ad.media_url} alt={ad.title} /> : null}
      {(text || ad.cta_url) && <div className="ad-over">
        <div className="ad-txt">{ad.headline && <b>{ad.headline}</b>}{ad.body && <span>{ad.body}</span>}
          {ad.cta_label && <em>{ad.cta_label}</em>}</div>
        {ad.cta_url && <Qr url={ad.cta_url} />}
      </div>}
      <small className="ad-tag">Publicité{ad.advertiser ? ' · ' + ad.advertiser : ''}</small>
    </div>
  );
}

// Rotation pondérée (le poids donne la part d'antenne) et comptage des diffusions par lots
export function useAdRotation(api: any, token: string, pos: [number, number] | null) {
  const [pl, setPl] = useState<any | null>(null);
  const [cur, setCur] = useState<Ad | null>(null);
  const pending = useRef<string[]>([]);
  const lastId = useRef<string | null>(null);
  useEffect(() => {
    const load = () => api.rpc('device_playlist', { p_token: token, p_lat: pos?.[0] ?? null, p_lng: pos?.[1] ?? null }).then(setPl).catch(() => {});
    load(); const t = setInterval(load, 60000); return () => clearInterval(t);
  }, [token, pos?.[0]]);
  useEffect(() => {
    const t = setInterval(() => {
      if (!pending.current.length) return;
      const batch = pending.current.splice(0, 50);
      api.rpc('device_ad_log', { p_token: token, p_campaigns: batch, p_lat: pos?.[0] ?? null, p_lng: pos?.[1] ?? null }).catch(() => pending.current.push(...batch));
    }, 30000);
    return () => clearInterval(t);
  }, [token, pos?.[0]]);
  const ads: Ad[] = pl?.ads ?? [];
  const pick = () => {
    if (!ads.length) return null;
    const pool = ads.length > 1 ? ads.filter((a) => a.id !== lastId.current) : ads;
    const tot = pool.reduce((s, a) => s + (a.weight ?? 1), 0); let r = Math.random() * tot;
    for (const a of pool) { r -= a.weight ?? 1; if (r <= 0) return a; }
    return pool[0];
  };
  useEffect(() => {
    if (!ads.length) { setCur(null); return; }
    let t: any;
    const next = () => { const a = pick(); if (!a) return; lastId.current = a.id; setCur(a); pending.current.push(a.id); t = setTimeout(next, Math.max(3, a.duration_s) * 1000); };
    next();
    return () => clearTimeout(t);
  }, [ads.map((a) => a.id).join()]);
  return { playlist: pl, ad: cur, count: ads.length };
}
