// Écran d'information voyageurs en station (AVI), à la manière des écrans RATP :
// prochains passages par ligne et direction, thermomètre de la ligne, info trafic.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../devices/devices.css';
import './avi.css';
import { getApi } from '../shared/api';
import type { Api } from '../shared/api';
import { AdSlide, useAdRotation, type Ad } from '../shared/ads';
import '../shared/ads.css';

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
      <AviRows b={b} />
      {api && <AviAds api={api} stop={stop} token={q.get('token')} />}
      <footer className={'avi-msg ' + (b.messages[0]?.severity ?? '')}>
        {b.messages.length ? <div className="avi-scroll">{b.messages.map((m: any, i: number) => <span key={i}><b>{m.line ? 'Ligne ' + m.line + ' · ' : ''}{m.title}</b> {m.message}</span>)}</div>
          : <span>Trafic normal sur l’ensemble du réseau · Payez avec votre Go Pass ou Corail Pay</span>}
      </footer>
    </div>
  );
}

// Prochains passages : si toutes les lignes ne tiennent pas à l'écran, elles défilent par pages
// (8 s chacune, indicateur 1/3) ; le thermomètre suit la ligne affichée, avec tous les arrêts lisibles.
function AviRows({ b }: { b: any }) {
  // Une rangée par ligne, ses deux directions l'une sous l'autre (comme les écrans RATP)
  const rows: any[] = b.departures;
  const box = useRef<HTMLDivElement>(null);
  const [per, setPer] = useState(4);
  const [page, setPage] = useState(0);
  // Nombre de lignes par page : estimation selon la hauteur, puis ajustée sur la mise en page réelle
  // (une direction peut tenir sur deux lignes) pour que rien ne soit coupé
  useEffect(() => {
    const el = box.current; if (!el) return;
    const fit = () => { const rowH = Math.max(96, Math.min(150, window.innerHeight * 0.15)); setPer(Math.max(1, Math.floor((el.clientHeight + 10) / (rowH + 10)))); };
    fit(); const ro = new ResizeObserver(fit); ro.observe(el); return () => ro.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = box.current; const pg = el?.firstElementChild as HTMLElement | null;
    if (el && pg && per > 1 && pg.offsetHeight > el.clientHeight - 12) setPer((n) => n - 1);
  });
  const pages = Math.max(1, Math.ceil(rows.length / per));
  useEffect(() => { if (pages < 2) { setPage(0); return; } const t = setInterval(() => setPage((p) => (p + 1) % pages), 8000); return () => clearInterval(t); }, [pages]);
  const shown = rows.slice((page % pages) * per, (page % pages) * per + per);
  const tl = shown[0]?.d ?? b.departures[0];
  return (
    <main className="avi-main">
      <div className="avi-rows" ref={box}>
        <div className={"avi-page" + (pages > 1 ? " anim" : "")} key={page % pages}>
        {!rows.length && <p className="avi-none">Aucune ligne en service à cette station.</p>}
        {shown.map((d: any) => (
          <div className="avi-row" key={d.line_id}>
            <span className="avi-line" style={{ background: d.color }}>{d.code}</span>
            <div className="avi-dirs">{[...new Set<string>(d.directions)].map((dir: string, k: number) => (
              <div className="avi-dirl" key={k}>
                <b title={dir}><small>vers</small> {dir}</b>
                <div className="avi-times">
                  {!d.in_service ? <span className="avi-off">Service terminé</span>
                    : d.live?.length ? d.live.slice(0, 2).map((m: number, j: number) => <span key={j} className="avi-min">{m <= 1 ? 'À l’approche' : <>{m}<small>min</small></>}</span>)
                    : <span className="avi-freq">Toutes les {d.headway_min} min</span>}
                </div>
              </div>))}</div>
          </div>))}
        </div>
      </div>
      {pages > 1 && <div className="avi-pages" aria-label={`Page ${page % pages + 1} sur ${pages}`}>
        {Array.from({ length: pages }, (_, i) => <i key={i} className={i === page % pages ? 'on' : ''} />)}<span>{page % pages + 1}/{pages}</span></div>}
      {tl?.stops?.length > 0 && <div className="avi-thermo-wrap">
        <span className="avi-line sm" style={{ background: tl.color }}>{tl.code}</span>
        <div className="avi-thermo" style={{ ['--n' as any]: tl.stops.length, ['--l' as any]: tl.stops.length > 14 ? 3 : 2 }}>
          {tl.stops.map((s: any, i: number) => <div key={i} className={'avi-st' + (s.here ? ' here' : '') + (i % 2 ? ' dn' : ' up')} style={{ ['--c' as any]: tl.color }}><i /><span>{s.name}</span></div>)}
        </div></div>}
    </main>
  );
}

// Bandeau d'annonces de la station : écran enregistré (code d'équipement) → diffusions comptées ;
// affichage public sans code → annonces de la ville, sans comptage.
function AviAds({ api, stop, token }: { api: Api; stop: string; token: string | null }) {
  return token ? <AviAdsDevice api={api} token={token} /> : <AviAdsPublic api={api} stop={stop} />;
}
function AviAdsDevice({ api, token }: { api: Api; token: string }) {
  const { ad } = useAdRotation(api, token, null);
  return ad ? <aside className="avi-ad"><AdSlide ad={ad} compact /></aside> : null;
}
function AviAdsPublic({ api, stop }: { api: Api; stop: string }) {
  const [ads, setAds] = useState<Ad[]>([]); const [i, setI] = useState(0);
  useEffect(() => { const load = () => api.rpc('stop_playlist', { p_stop: stop }).then((r: any) => setAds(r?.ads ?? [])).catch(() => {}); load();
    const t = setInterval(load, 60000); return () => clearInterval(t); }, [stop]);
  const ad = ads.length ? ads[i % ads.length] : null;
  useEffect(() => { if (!ad) return; const t = setTimeout(() => setI((x) => x + 1), Math.max(3, ad.duration_s) * 1000); return () => clearTimeout(t); }, [i, ad?.id]);
  return ad ? <aside className="avi-ad"><AdSlide ad={ad} compact /></aside> : null;
}

createRoot(document.getElementById('root')!).render(<Board />);
