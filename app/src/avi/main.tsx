// Écran d'information voyageurs en station (AVI), à la manière des écrans RATP :
// prochains passages par ligne et direction, thermomètre de la ligne, info trafic.
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../devices/devices.css';
import './avi.css';
import { getApi } from '../shared/api';
import type { Api } from '../shared/api';

function Board() {
  const q = new URLSearchParams(location.search);
  const [api, setApi] = useState<Api | null>(null);
  const [stop, setStop] = useState<string | null>(q.get('stop'));
  const [b, setB] = useState<any | null>(null);
  const [now, setNow] = useState(new Date());
  const [stops, setStops] = useState<any[]>([]);
  useEffect(() => { getApi().then(setApi); const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  const [pickCity, setPickCity] = useState('Brazzaville');
  useEffect(() => {
    if (!api) return;
    const tok = q.get('token');
    if (!stop && tok) api.rpc('device_hello', { p_token: tok }).then((h) => setStop(h.stop?.id ?? null)).catch(() => {});
    if (!stop && !tok) api.select('v_stops', { eq: { is_hub: true }, order: 'city_name' }).then(setStops).catch(() => {});
  }, [api]);
  useEffect(() => {
    if (!api || !stop) return;
    const load = () => api.rpc('avi_board', { p_stop: stop }).then(setB).catch(() => {});
    load(); const t = setInterval(load, 20000); return () => clearInterval(t);
  }, [api, stop]);
  if (!stop) {
    const cities = [...new Set(stops.map((s) => s.city_name))].sort();
    const shown = stops.filter((s) => s.city_name === (pickCity || cities[0])).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    return (
      <div className="dv-setup"><h1>Écran d’information voyageurs</h1><p>Choisissez la ville puis la station affichée par cet écran.</p>
        <select className="avi-city" value={pickCity || cities[0] || ''} onChange={(e) => setPickCity(e.target.value)} aria-label="Ville">
          {cities.map((c) => <option key={c}>{c}</option>)}</select>
        <div className="avi-pick">{shown.map((s) => <button key={s.id} onClick={() => { history.replaceState(null, '', '?stop=' + s.id); setStop(s.id); }}>{s.name}</button>)}</div></div>);
  }
  if (!b) return <div className="dv-boot">Chargement…</div>;
  return (
    <div className="avi">
      <header className="avi-top"><div><small>{b.stop?.city}</small><h1>{b.stop?.name}</h1></div>
        <b className="avi-clock">{now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</b></header>
      <main className="avi-rows">
        {!b.departures.length && <p className="avi-none">Aucune ligne en service à cette station.</p>}
        {b.departures.map((d: any) => d.directions.map((dir: string, k: number) => (
          <div className="avi-row" key={d.line_id + k}>
            <span className="avi-line" style={{ background: d.color }}>{d.code}</span>
            <div className="avi-dir"><small>Direction</small><b>{dir}</b></div>
            <div className="avi-times">
              {!d.in_service ? <span className="avi-off">Service terminé</span>
                : d.live?.length ? d.live.slice(0, 2).map((m: number, j: number) => <span key={j} className="avi-min">{m <= 1 ? 'À l’approche' : <>{m}<small>min</small></>}</span>)
                : <span className="avi-freq">Toutes les {d.headway_min} min</span>}
            </div>
          </div>)))}
        {b.departures[0]?.stops && <div className="avi-thermo">
          {b.departures[0].stops.map((s: any, i: number) => <div key={i} className={'avi-st' + (s.here ? ' here' : '')} style={{ ['--c' as any]: b.departures[0].color }}><i /><span>{s.name}</span></div>)}
        </div>}
      </main>
      <footer className={'avi-msg ' + (b.messages[0]?.severity ?? '')}>
        {b.messages.length ? <div className="avi-scroll">{b.messages.map((m: any, i: number) => <span key={i}><b>{m.line ? 'Ligne ' + m.line + ' · ' : ''}{m.title}</b> {m.message}</span>)}</div>
          : <span>Trafic normal sur l’ensemble du réseau · Payez avec votre Go Pass ou Corail Pay</span>}
      </footer>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Board />);
