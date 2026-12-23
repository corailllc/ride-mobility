// Tablette embarquée (taxis, bus) : diffusion des campagnes de la régie publicitaire (CMS de la console),
// ciblées par écran, ville, mode, ligne, zone, jour et heure ; chaque diffusion est comptée.
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../devices/devices.css';
import './tablet.css';
import { DeviceRoot } from '../devices/device';
import { AdSlide, useAdRotation } from '../shared/ads';
import '../shared/ads.css';

function Player({ api, token, hello }: any) {
  const [pos, setPos] = useState<[number, number] | null>(null);
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => {
    const id = navigator.geolocation?.watchPosition((p) => setPos([p.coords.latitude, p.coords.longitude]), () => {});
    return () => { if (id != null) navigator.geolocation.clearWatch(id); };
  }, []);
  const { playlist: pl, ad } = useAdRotation(api, token, pos);
  return (
    <div className="tab">
      <div className="tab-stage">
        {!ad ? <div className="tab-idle"><b>RIDE</b><span>Bon voyage avec {hello.company?.name}</span></div> : <AdSlide key={ad.id + now.getMinutes()} ad={ad} />}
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
