// Tablette embarquée (taxis, bus) : diffusion des campagnes de la régie publicitaire,
// ciblées par mode, ligne et zone ; chaque diffusion est comptée.
import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../devices/devices.css';
import './tablet.css';
import { DeviceRoot } from '../devices/device';

function Player({ api, token, hello }: any) {
  const [pl, setPl] = useState<any | null>(null);
  const [i, setI] = useState(0);
  const [pos, setPos] = useState<[number, number] | null>(null);
  const [now, setNow] = useState(new Date());
  const pending = useRef<string[]>([]);
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => {
    const id = navigator.geolocation?.watchPosition((p) => setPos([p.coords.latitude, p.coords.longitude]), () => {});
    return () => { if (id != null) navigator.geolocation.clearWatch(id); };
  }, []);
  useEffect(() => {
    const load = () => api.rpc('tablet_playlist', { p_token: token, p_lat: pos?.[0] ?? null, p_lng: pos?.[1] ?? null }).then(setPl).catch(() => {});
    load(); const t = setInterval(load, 60000); return () => clearInterval(t);
  }, [pos?.[0]]);
  useEffect(() => {
    const t = setInterval(() => {
      if (!pending.current.length) return;
      const batch = pending.current.splice(0);
      api.rpc('tablet_log', { p_token: token, p_campaigns: batch, p_lat: pos?.[0] ?? null, p_lng: pos?.[1] ?? null }).catch(() => pending.current.push(...batch));
    }, 30000);
    return () => clearInterval(t);
  }, [pos?.[0]]);
  const ads = pl?.ads ?? [];
  const ad = ads.length ? ads[i % ads.length] : null;
  useEffect(() => {
    if (!ad) return;
    pending.current.push(ad.id);
    const t = setTimeout(() => setI((x) => x + 1), ad.duration_s * 1000);
    return () => clearTimeout(t);
  }, [i, ad?.id]);
  return (
    <div className="tab">
      <div className="tab-stage">
        {!ad ? <div className="tab-idle"><b>RIDE</b><span>Bon voyage avec {hello.company?.name}</span></div>
          : ad.media_type === 'video' ? <video key={ad.id + i} src={ad.media_url} autoPlay muted playsInline />
          : <img key={ad.id + i} src={ad.media_url} alt={ad.title} />}
      </div>
      <footer className="tab-bar">
        <b>{pl?.line ? <span className="tab-line" style={{ background: pl.line.color }}>{pl.line.code}</span> : 'RIDE'}</b>
        <span>{pl?.line?.name ?? pl?.vehicle?.fleet_number ?? ''}</span>
        <span style={{ flex: 1 }} />
        <span>Payez avec Corail Pay · TPE à bord</span>
        <b>{now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</b>
      </footer>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <DeviceRoot kind="tablet" title="Tablette RIDE" demoToken="demo-tablette-rt001">{(c) => <Player {...c} />}</DeviceRoot>,
);
