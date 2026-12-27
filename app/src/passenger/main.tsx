import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import QRCode from 'qrcode';
import '../shared/ui.css';
import './passenger.css';
import './passenger-lyft.css';
import { AppRoot, useApp, useQuery, useAction, Badge, Modal } from '../shared/ui';
import { plan, type Fares, type Place } from '../shared/planner';
import { MapView } from '../shared/map';
import { Journey } from './journey';
import { MODE_LABEL, MODE_COLOR, STATUS_LABEL, PURPOSE_LABEL, money, time, dateTime, setMoneyCurrency, roundPrice, num } from '../shared/labels';

const ICON = new URL('../shared/assets/ride-icon.png', import.meta.url).href;
type Tab = 'home' | 'travel' | 'trips' | 'pass' | 'account';

function App() {
  const { profile, api, uid, reloadProfile } = useApp();
  // Ville choisie par le voyageur (mémorisée sur l'appareil et dans son profil)
  const [pick, setPick] = useState<string | null>(() => { try { return localStorage.getItem('ride-city'); } catch { return null; } });
  const chooseCity = (id: string) => {
    setPick(id); try { localStorage.setItem('ride-city', id); } catch { /* stockage indisponible */ }
    if (uid) api.update('profiles', { id: uid }, { city_id: id }).then(() => reloadProfile()).catch(() => {});
  };
  const [tab, setTab] = useState<Tab>(() => (location.hash.startsWith('#voyager') ? 'travel' : 'home'));
  const allCities = useQuery((a) => a.select('cities', { eq: { status: 'active' }, order: 'name' })).data;
  const countries = useQuery((a) => a.select('countries')).data ?? [];
  // Villes avec un réseau urbain (les villes étapes desservies seulement par l'autocar restent dans « Voyager »)
  const cities = allCities?.filter((c) => !(c.launch_modes ?? []).length || (c.launch_modes ?? []).some((m: string) => ['bus', 'navette', 'metro', 'bike', 'tram'].includes(m)))
    .map((c: any) => ({ ...c, currency_code: countries.find((k) => k.id === c.country_id)?.currency_code ?? 'XAF', iso: (countries.find((k) => k.id === c.country_id)?.iso_code ?? 'CG').toLowerCase() }));
  const city = cities?.find((c) => c.id === pick) ?? cities?.find((c) => c.id === profile?.city_id) ?? cities?.[0];
  setMoneyCurrency(city?.currency_code);
  const [pay, setPay] = useState<any | null>(null);
  if (!city) return <div className="boot"><span className="spin" />Chargement…</div>;
  return (
    <div className="pax">
      <div className="pax-screen">
        {tab === 'home' && <Home key={city.id} city={city} cities={cities ?? []} onCity={chooseCity} onTab={setTab} onPay={setPay} />}
        {tab === 'travel' && <Journey onPay={setPay} />}
        {tab === 'trips' && <Trips />}
        {tab === 'pass' && <GoPass city={city} onPay={setPay} />}
        {tab === 'account' && <Account key={city.id} cities={cities ?? []} city={city} onCity={chooseCity} />}
      </div>
      <nav className="tabbar">
        {([['home', 'Accueil', '⌂'], ['travel', 'Voyager', '⇄'], ['trips', 'Trajets', '↻'], ['pass', 'Go Pass', '▣'], ['account', 'Compte', '☰']] as const).map(([k, l, i]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><span>{i}</span>{l}</button>))}
      </nav>
      {pay && <CorailPaySheet intent={pay} onClose={() => setPay(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------------
// Accueil (maquette : recherche, carte, destinations, choix du mode)
// ---------------------------------------------------------------------
function Home({ city, cities, onCity, onTab, onPay }: { city: any; cities: any[]; onCity: (id: string) => void; onTab: (t: Tab) => void; onPay: (p: any) => void }) {
  const { uid } = useApp();
  const stops = useQuery((a) => a.select('stops', { eq: { city_id: city.id, status: 'active' }, order: 'name' }), [city.id]).data ?? [];
  const lines = useQuery((a) => a.select('v_lines', { eq: { city_id: city.id, status: 'active' } }), [city.id]).data ?? [];
  const ls = useQuery((a) => a.select('v_line_stops', { order: 'seq' })).data ?? [];
  // Avant l'arrivée d'une compagnie, la carte montre les tracés de référence prêts
  const tpl = useQuery((a) => a.select('v_line_templates', { eq: { city_id: city.id, status: 'active' } }), [city.id]).data ?? [];
  const ts = useQuery((a) => a.select('v_line_template_stops', { order: 'seq' })).data ?? [];
  const veh = useQuery((a) => a.select('vehicles', { eq: { status: 'in_service', city_id: city.id } }), [city.id], ['vehicles']).data ?? [];
  const ride = useQuery((a) => a.select('v_rides', { eq: { passenger_id: uid! }, order: 'requested_at', desc: true, limit: 10 }), [uid], ['ride_requests']);
  const [search, setSearch] = useState<{ mode?: string; to?: any } | null>(null);
  const me = useMe(city);
  // la course à suivre : en cours, réservée, ou terminée mais pas encore payée
  const active = (ride.data ?? []).find((x) => x.city_id === city.id && (!['completed', 'cancelled'].includes(x.status) || (x.status === 'completed' && !x.payment_id && !x.paid_on_account))) ?? null;

  const mapLines = lines.length
    ? lines.map((l) => ({ id: l.id, color: l.color, label: (l.mode === 'navette' ? 'Navette ' : l.mode === 'metro' ? 'Métro ' : 'Ligne ') + l.code, road: l.mode !== 'navette' && l.mode !== 'metro', weight: l.mode === 'metro' ? 6 : undefined,
        dash: l.mode === 'navette' ? '8 6' : undefined,
        points: ls.filter((s) => s.line_id === l.id).map((s) => [s.lat, s.lng] as [number, number]) }))
    : tpl.map((t) => ({ id: t.id, color: t.color, label: `Ligne ${t.code} · bientôt`,
        points: ts.filter((s) => s.template_id === t.id).map((s) => [s.lat, s.lng] as [number, number]) }));
  const open = (m: string) => m !== 'train' && (!(city.launch_modes ?? []).length || city.launch_modes.includes(m));
  // Grandes lignes au départ de la ville (autocar, train) : réservables depuis « Bus » et « Train »
  const routes = useQuery((a) => a.select('intercity_routes', { eq: { status: 'active' } })).data ?? [];
  const allStops = useQuery((a) => a.select('v_stops', { eq: { status: 'active' } })).data ?? [];
  const cityStopIds = new Set(stops.map((s) => s.id));
  const outRoutes = routes.filter((r) => cityStopIds.has(r.origin_stop));
  const destOf = (r: any) => allStops.find((s) => s.id === r.dest_stop)?.city_name;
  const coachTo = [...new Set(outRoutes.filter((r) => r.mode === 'autocar').map(destOf).filter(Boolean))];
  const trainTo = [...new Set(outRoutes.filter((r) => r.mode === 'train').map(destOf).filter(Boolean))];
  const [busPick, setBusPick] = useState(false);
  const goTravel = (mode: string) => {
    const r = outRoutes.find((x) => x.mode === mode); const st = stops.find((s) => s.id === r?.origin_stop);
    location.hash = `#voyager?mode=${mode}${st ? '&from=' + st.code : ''}`; onTab('travel');
  };
  const chips = (['bus', 'taxi', 'navette', 'metro', 'bike', 'train'] as const).filter((m) =>
    m === 'train' ? trainTo.length > 0 : m === 'metro' ? lines.some((l) => l.mode === 'metro') : open(m) || ((m === 'bus' || m === 'taxi') && !(city.launch_modes ?? []).length));
  const hubs = stops.filter((s) => s.is_hub);
  return (
    <>
      <div className="home-hero">
      <div className="pax-map hero-map">
        <MapView center={[city.lat, city.lng]} zoom={14} lines={mapLines} fit fitKey={city.id}
          fitTo={stops.filter((s) => km([s.lat, s.lng], [city.lat, city.lng]) < 15).map((s) => [s.lat, s.lng] as [number, number])}
          points={[...stops.map((s) => ({ id: s.id, lat: s.lat, lng: s.lng, label: s.name, kind: (s.is_hub ? 'hub' : 'stop') as any })),
            ...veh.filter((v) => v.last_lat).map((v) => ({ id: v.id, lat: v.last_lat, lng: v.last_lng, kind: 'vehicle' as const,
              text: v.fleet_number.replace(/^R./, ''), color: MODE_COLOR[v.mode], label: MODE_LABEL[v.mode] + ' ' + v.fleet_number })),
            ...(me ? [{ id: 'me', lat: me[0], lng: me[1], kind: 'me' as const, label: 'Vous' }] : [])]}
          onPoint={(id) => { const s = stops.find((x) => x.id === id); if (s) setSearch({ to: s }); }} height="58vh" />
      </div>
        <div className="hero-top">
      <header className="pax-top float">
        <button className="round" onClick={() => onTab('account')} aria-label="Mon compte">◯</button>
        <div className="pax-brand"><img src={ICON} alt="" /><b>RIDE</b><small>Ride with pride</small></div>
        <button className="round" onClick={() => onTab('pass')} aria-label="Mes titres">🔔</button>
      </header>
      <label className="city-pick"><span>📍</span>
        <select value={city.id} onChange={(e) => onCity(e.target.value)} aria-label="Ma ville">
          {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select></label>
        </div>
      </div>
      <div className="home-sheet">
        <div className="grab" aria-hidden="true" />
      <button className="search" onClick={() => setSearch({})}><span className="sq" aria-hidden="true" /><b>Où allez-vous ?</b></button>
      {!lines.length && tpl.length > 0 && <div className="soon-card"><b>Bientôt à {city.name}</b>
        <small>Lignes {tpl.map((t) => t.code).join(' et ')} en préparation{(city.launch_modes ?? []).includes('taxi') ? ' · le taxi est déjà disponible' : ''}</small></div>}
      {active && <RideStatus r={active} onPay={onPay} reload={ride.reload} />}
      <div className="modes chips">
        {chips.map((m) => (
          <button key={m} className="mode-b" style={{ ['--c' as any]: MODE_COLOR[m] }}
            onClick={() => m === 'train' ? goTravel('train') : m === 'bus' && coachTo.length ? setBusPick(true) : setSearch({ mode: m })}>
            <i><ModeIcon m={m} /></i><span>{m === 'navette' ? 'Navette' : MODE_LABEL[m]}</span>
          </button>))}
      </div>
      <div className="places">
        {hubs.slice(0, 5).map((s) => (
          <button key={s.id} className="place" onClick={() => setSearch({ to: s })}>
            <span className="pl-ic">{s.modes?.includes('navette') ? '⛴' : s.modes?.includes('metro') ? '🚇' : /hôpital|chu/i.test(s.name) ? '✚' : '📍'}</span>
            <span className="pl-tx"><b>{s.name}</b><small>{s.modes?.map((m: string) => MODE_LABEL[m]).join(' · ')}</small></span>
            <span className="pl-go" aria-hidden="true">›</span>
          </button>))}
        <button className="place" onClick={() => onTab('travel')}>
          <span className="pl-ic">🚆</span>
          <span className="pl-tx"><b>Grandes lignes · train et autocar</b><small>Comparez les prix, réservez place et bagages</small></span>
          <span className="pl-go" aria-hidden="true">›</span>
        </button>
      </div>
      </div>
      {busPick && <div className="sheet pick-sheet" role="dialog" aria-label="Quel bus ?">
        <header className="sheet-head"><button className="round" onClick={() => setBusPick(false)} aria-label="Retour">←</button><h2>Quel bus ?</h2></header>
        <div className="places">
          <button className="place" onClick={() => { setBusPick(false); setSearch({ mode: 'bus' }); }}>
            <span className="pl-ic">🚌</span><span className="pl-tx"><b>Bus en ville</b><small>Lignes urbaines de {city.name} · billet valable 90 min</small></span><span className="pl-go">›</span></button>
          <button className="place" onClick={() => { setBusPick(false); goTravel('autocar'); }}>
            <span className="pl-ic">🚍</span><span className="pl-tx"><b>Autocar interurbain</b><small>Vers {coachTo.join(', ')} · réservez place et bagages</small></span><span className="pl-go">›</span></button>
        </div>
      </div>}
      {search && <Search city={city} stops={stops} me={me} init={search} onClose={() => setSearch(null)} onPay={onPay} onTab={onTab} reloadRide={ride.reload} />}
    </>
  );
}

function useMe(city: any): [number, number] | null {
  const [p, setP] = useState<[number, number] | null>(null);
  useEffect(() => {
    navigator.geolocation?.getCurrentPosition((x) => {
      const ll: [number, number] = [x.coords.latitude, x.coords.longitude];
      // Hors de la ville (démo) : on se place au centre-ville
      setP(km(ll, [city.lat, city.lng]) < 40 ? ll : null);
    }, () => {}, { timeout: 5000 });
  }, [city.id]);
  return p;
}
const km = (a: [number, number], b: [number, number]) => {
  const t = Math.PI / 180, h = Math.sin((b[0] - a[0]) * t / 2) ** 2 + Math.cos(a[0] * t) * Math.cos(b[0] * t) * Math.sin((b[1] - a[1]) * t / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
};

function ModeIcon({ m }: { m: string }) {
  const p: Record<string, JSX.Element> = {
    bus: <><rect x="4" y="3" width="16" height="15" rx="3" /><path d="M4 11h16M8 21v-3M16 21v-3" /><circle cx="8" cy="14.5" r="1" /><circle cx="16" cy="14.5" r="1" /></>,
    taxi: <><path d="M5 17h14v-5l-2-5H7l-2 5z" /><path d="M3 12h18M10 4h4v3" /><circle cx="8" cy="17" r="2" /><circle cx="16" cy="17" r="2" /></>,
    navette: <><path d="M3 14h18l-2.5 4h-13z" /><path d="M6 14V9h9l3 5" /><path d="M2 21c2 0 2-1 4-1s2 1 4 1 2-1 4-1 2 1 4 1" /></>,
    bike: <><circle cx="6" cy="16" r="4" /><circle cx="18" cy="16" r="4" /><path d="M6 16l4-8h5l3 8M10 8l2 8M14 5h3" /></>,
    metro: <><rect x="5" y="3" width="14" height="14" rx="4" /><path d="M9 13V7l3 4 3-4v6M8 21l2-4M16 21l-2-4" /></>,
    train: <><rect x="6" y="3" width="12" height="14" rx="3" /><path d="M6 11h12M9 21l1.5-4M15 21l-1.5-4" /></>,
  };
  return <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{p[m]}</svg>;
}

// ---------------------------------------------------------------------
// Recherche d'itinéraire et réservation
// ---------------------------------------------------------------------
function Search({ city, stops, me, init, onClose, onPay, onTab, reloadRide }: {
  city: any; stops: any[]; me: [number, number] | null; init: { mode?: string; to?: any };
  onClose: () => void; onPay: (p: any) => void; onTab: (t: Tab) => void; reloadRide: () => void;
}) {
  const { api } = useApp();
  const act = useAction();
  const mode = init.mode;   // undefined : multimodal (bus, navette, taxi)
  const lines = useQuery((a) => a.select('v_lines', { eq: { city_id: city.id, status: 'active' } }), [city.id]).data ?? [];
  const lineStops = useQuery((a) => a.select('v_line_stops', { order: 'seq' })).data ?? [];
  const transfers = useQuery((a) => a.select('transfers')).data ?? [];
  const fp = useQuery((a) => a.select('fare_policies', { eq: { city_id: city.id } }), [city.id]).data ?? [];
  const modes = mode === 'navette' ? ['navette'] : mode === 'bus' ? ['bus'] : mode === 'metro' ? ['metro'] : mode === 'bike' ? ['bus', 'metro'] : ['bus', 'navette', 'metro'];
  const netLines = lines.filter((l) => modes.includes(l.mode));
  const servedIds = new Set(lineStops.filter((x) => netLines.some((l) => l.id === x.line_id)).map((x) => x.stop_id));
  // Navette : seules les gares desservies ; bus : arrêts desservis ; taxi / multimodal : tous les lieux
  const choice = mode === 'navette' || mode === 'bus' || mode === 'metro' ? stops.filter((s) => servedIds.has(s.id)) : stops;
  const near = useMemo(() => {
    const ref: [number, number] = me ?? [city.lat, city.lng];
    return [...choice].sort((a, b) => km(ref, [a.lat, a.lng]) - km(ref, [b.lat, b.lng]))[0];
  }, [choice.length, me]);
  const isTaxi = mode === 'taxi';
  // Taxi (comme Lyft) : rien n'est prérempli, le client choisit départ ET arrivée
  const [from, setFrom] = useState<any>(isTaxi ? null : me ? 'me' : null);
  const [to, setTo] = useState<any>(isTaxi ? null : init.to ?? null);
  const [field, setField] = useState<'from' | 'to' | null>(isTaxi ? 'from' : init.to ? (me ? null : 'from') : (me ? 'to' : 'from'));
  const [multi, setMulti] = useState(false);
  const [picking, setPicking] = useState<[number, number] | null>(null);
  const [geo, setGeo] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const base = from;
  // la position GPS arrive après l'ouverture : elle devient le départ si rien n'est encore choisi
  useEffect(() => { if (me && !isTaxi && from == null && field === 'from' && !q) { setFrom('me'); setField(to ? null : 'to'); } }, [!!me]);
  const origin: Place | null = from === 'me' && me ? { label: 'Ma position', lat: me[0], lng: me[1] }
    : base && base !== 'me' ? { label: base.name, lat: base.lat, lng: base.lng, stopId: base.id } : null;
  // Recherche d'adresses OpenStreetMap (Nominatim), limitée à la ville
  useEffect(() => {
    if (!field || q.trim().length < 3) { setGeo([]); return; }
    const t = setTimeout(async () => {
      try {
        const d = 0.3;
        const u = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=fr&bounded=1'
          + `&countrycodes=${city.iso ?? 'cg'}&viewbox=${city.lng - d},${city.lat + d},${city.lng + d},${city.lat - d}&q=${encodeURIComponent(q.trim())}`;
        const js = await (await fetch(u)).json();
        setGeo((js ?? []).map((x: any) => { const parts = String(x.display_name).split(',').map((y: string) => y.trim());
          return { key: 'g' + x.place_id, name: x.name || parts[0], sub: parts.slice(1, 3).join(', '), lat: +x.lat, lng: +x.lon }; }));
      } catch { setGeo([]); }
    }, 450);
    return () => clearTimeout(t);
  }, [q, field, city.id]);
  const labelOf = (v: any) => v === 'me' ? 'Ma position' : v?.name ?? '';
  const choose = (v: any) => {
    if (field === 'from') { setFrom(v); setField(to ? null : 'to'); } else { setTo(v); setField(from ? null : 'from'); }
    setQ(''); setGeo([]); setPicking(null);
  };
  const confirmPin = async () => {
    if (!picking) return;
    const [lat, lng] = picking;
    const v: any = { name: 'Point sur la carte', lat, lng };
    choose(v);
    try {
      const r = await (await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&accept-language=fr&lat=${lat}&lon=${lng}`)).json();
      const a = r?.address ?? {};
      const nm = r?.name || [a.road, a.suburb || a.neighbourhood || a.quarter].filter(Boolean).join(', ');
      if (nm) { const nv = { ...v, name: nm }; if (field === 'from') setFrom(nv); else setTo(nv); }
    } catch { /* libellé générique conservé */ }
  };
  const swap = () => { const f = from; setFrom(to); setTo(f); };
  const dest: Place | null = to === 'me' ? (me ? { label: 'Ma position', lat: me[0], lng: me[1] } : null) : to ? { label: to.name, lat: to.lat, lng: to.lng, stopId: to.id } : null;
  const pol = (m: string) => fp.find((f) => f.mode === m && !f.company_id) ?? fp.find((f) => f.mode === m);
  const fares: Fares = {
    bus: Number(pol('bus')?.base_amount ?? 150), navette: Number(pol('navette')?.base_amount ?? 1000), metro: Number(pol('metro')?.base_amount ?? pol('bus')?.base_amount ?? 500),
    window: Number(pol('bus')?.transfer_window_min ?? 90),
    taxi: (k, m) => { const t = pol('taxi'); if (!t) return roundPrice(500 + 150 * k);
      return roundPrice(Math.max(Number(t.min_amount ?? 0), Number(t.base_amount) + Number(t.per_km) * k + Number(t.per_minute) * m)); },
    metroKm: pol('metro')?.fare_type === 'distance' ? (k: number) => { const t = pol('metro')!;
      const v = Math.max(Number(t.min_amount ?? 0), Number(t.base_amount) + Number(t.per_km) * k);
      return roundPrice(t.max_amount != null ? Math.min(Number(t.max_amount), v) : v); } : undefined,
    bike: pol('bike') ? (k: number, m: number) => { const t = pol('bike')!;
      return roundPrice(Math.max(Number(t.min_amount ?? 0), Number(t.base_amount) + Number(t.per_km) * k + Number(t.per_minute) * m)); } : undefined,
  };
  const journeys = useMemo(() => {
    if (!origin || !dest || (!lines.length && !(isTaxi && !multi))) return null;
    if (km([origin.lat, origin.lng], [dest.lat, dest.lng]) < 0.15) return [];
    if (isTaxi && !multi) return plan(origin, dest, { stops: [], lineStops: [], lines: [], transfers: [] }, fares, { allowTaxi: true }).filter((j) => j.id === 'taxi');
    return plan(origin, dest, { stops, lineStops: lineStops as any, lines: netLines as any, transfers: transfers as any },
      mode === 'bike' || isTaxi ? fares : { ...fares, bike: undefined }, { modes, allowTaxi: mode !== 'navette' && mode !== 'bike' });
  }, [origin?.lat, origin?.lng, dest?.lat, dest?.lng, lines.length, lineStops.length, transfers.length, fp.length, mode, multi]);
  useEffect(() => setSel(0), [journeys]);
  // Taxi : devis serveur (péages, supplément aéroport, nuit), réservation à l'avance, numéro de vol
  const [when, setWhen] = useState('');
  const [flight, setFlight] = useState('');
  const [tq, setTq] = useState<any>(null);
  const airportNear = (p: Place | null) => !!p && stops.some((x) => x.kind === 'airport' && km([x.lat, x.lng], [p.lat, p.lng]) < 2);
  const atAirport = isTaxi && (airportNear(origin) || airportNear(dest));
  const fromAirport = isTaxi && airportNear(origin);
  useEffect(() => {
    setTq(null);
    if (!origin || !dest || !(isTaxi || mode === undefined)) return;
    let live = true;
    api.rpc('taxi_quote', { p_city: city.id, p_mode: 'taxi', p_plat: origin.lat, p_plng: origin.lng, p_dlat: dest.lat, p_dlng: dest.lng,
      p_at: when ? new Date(when).toISOString() : null }).then((q: any) => live && setTq(q)).catch(() => {});
    return () => { live = false; };
  }, [origin?.lat, origin?.lng, dest?.lat, dest?.lng, when]);
  const shown = journeys && tq ? journeys.map((x) => x.id === 'taxi'
    ? { ...x, price: Number(tq.total), legs: x.legs.map((l) => ({ ...l, price: Number(tq.total) })) } : x) : journeys;
  const j = shown?.[sel];
  const list = choice.filter((s) => s.name.toLowerCase().includes(q.toLowerCase()) && s.id !== origin?.stopId);
  const LEG_COLOR: Record<string, string> = { walk: '#8b958f', taxi: MODE_COLOR.taxi, bike: MODE_COLOR.bike };
  const mapLines = j ? j.legs.map((l, i) => l.kind === 'ride'
    ? { id: 'leg' + i, color: l.line.color, label: `${MODE_LABEL[l.mode]} ${l.line.code}`, points: l.stops.map((s) => [s.lat, s.lng] as [number, number]), road: l.mode !== 'navette' && l.mode !== 'metro', weight: 6 }
    : { id: 'leg' + i, color: LEG_COLOR[l.kind], dash: l.kind === 'walk' ? '4 8' : '10 6', weight: 4, label: l.kind === 'walk' ? 'À pied' : l.kind === 'bike' ? 'Vélo ou trottinette' : 'Taxi',
        points: [[l.from.lat, l.from.lng], [l.to.lat, l.to.lng]] as [number, number][], road: l.kind === 'taxi' }) : [];
  const mapPoints = j ? [
    { id: 'o', lat: origin!.lat, lng: origin!.lng, kind: (from === 'me' ? 'me' : 'pin') as any, label: origin!.label, color: '#11161a' },
    ...j.legs.flatMap((l, i) => l.kind === 'ride' ? l.stops.map((s, k) => ({ id: `s${i}-${k}`, lat: s.lat, lng: s.lng, label: s.label,
      kind: (k === 0 || k === l.stops.length - 1 ? 'hub' : 'stop') as any, color: l.line.color })) : []),
    { id: 'd', lat: dest!.lat, lng: dest!.lng, kind: 'pin' as const, label: dest!.label, color: '#d43d3d' }] : [];
  // « Ma position » devient une adresse lisible pour le chauffeur : l'arrêt le plus proche
  const readable = (p: Place): Place => {
    if (p.label !== 'Ma position') return p;
    const n = stops.map((s) => ({ s, d: (s.lat - p.lat) ** 2 + ((s.lng - p.lng) * Math.cos(p.lat * Math.PI / 180)) ** 2 })).sort((x, y) => x.d - y.d)[0];
    const m = n ? Math.sqrt(n.d) * 111000 : Infinity;
    return { ...p, label: n && m < 600 ? (m < 60 ? n.s.name : `Près de ${n.s.name}`) : `Position GPS ${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}` };
  };
  const bookTaxi = async (a0: Place, b0: Place) => {
    const direct = a0 === origin && b0 === dest;
    const a = readable(a0), b = readable(b0);
    const r = await act(() => api.rpc('request_ride', { p_city: city.id, p_mode: 'taxi', p_pickup_label: a.label, p_pickup_lat: a.lat,
      p_pickup_lng: a.lng, p_dropoff_label: b.label, p_dropoff_lat: b.lat, p_dropoff_lng: b.lng,
      p_scheduled_at: direct && when ? new Date(when).toISOString() : null, p_flight: direct && atAirport && flight.trim() ? flight.trim() : null }),
      direct && atAirport && flight.trim() ? `Taxi réservé : suivi du vol ${flight.trim().toUpperCase()} activé` : direct && when ? 'Taxi réservé' : 'Taxi demandé : recherche d’un chauffeur');
    if (r) { reloadRide(); onClose(); }
  };
  const title = mode === 'navette' ? 'Navette fluviale' : mode === 'metro' ? 'Itinéraire en métro' : mode === 'bike' ? 'Vélo ou trottinette' : mode === 'bus' ? 'Itinéraire en bus' : mode === 'taxi' ? 'Commander un taxi' : 'Trouver un trajet';
  const hm = (m: number) => m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`;
  const at = (m: number) => new Date(Date.now() + m * 60000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const resultsView = (<>
          {j && <div className="trip-map"><MapView center={[dest!.lat, dest!.lng]} lines={mapLines} points={mapPoints} fit fitKey={shown!.length + ':' + sel + ':' + j.id} height={260} /></div>}
          <h3 className="pax-h3">Itinéraires proposés</h3>
          {shown === null && <p className="muted">Calcul des itinéraires…</p>}
          {shown?.length === 0 && <p className="muted">Aucun itinéraire trouvé pour l’instant : essayez un autre arrêt de départ ou le taxi.</p>}
          <div className="opts">
            {shown?.map((x, i) => (
              <div key={x.id + i} className={'opt jr' + (i === sel ? ' on' : '')} onClick={() => setSel(i)} role="button" tabIndex={0}
                   style={{ ['--c' as any]: (x.legs.find((l) => l.kind === 'ride') as any)?.line?.color ?? MODE_COLOR.taxi }}>
                <div className="row between"><span className="jr-tag">{x.tag}</span><b>{x.price ? money(x.price) : 'Gratuit'}</b></div>
                <div className="row between"><b className="jr-time">{at(0)} → {at(x.minutes)}</b><span>{hm(x.minutes)}</span></div>
                <div className="jr-legs">{x.legs.map((l, k) => (
                  <span key={k} className={'leg ' + l.kind}>
                    {l.kind === 'walk' ? <>🚶 {l.minutes} min</> : l.kind === 'taxi' ? <>🚕 {l.minutes} min</> : l.kind === 'bike' ? <>🚲 {l.minutes} min</>
                      : <><i style={{ background: (l as any).line.color }}>{(l as any).line.code}</i>{(l as any).mode === 'navette' ? '⛴' : (l as any).mode === 'metro' ? '🚇' : '🚌'} {l.minutes} min</>}
                  </span>))}</div>
                <small className="muted">{x.transfers === 0 ? 'Direct' : `${x.transfers} correspondance${x.transfers > 1 ? 's' : ''}`}
                  {x.walkMin ? ` · ${x.walkMin} min à pied` : ''}{x.legs.some((l: any) => l.kind === 'ride' && l.mode === 'bus') ? ` · billet bus valable ${fares.window} min` : ''}</small>
                {i === sel && <ol className="jr-detail">{x.legs.map((l, k) => (
                  <li key={k} className={l.kind}>
                    {l.kind === 'ride' ? <><b>{MODE_LABEL[l.mode]} {l.line.code}</b> direction {l.direction}<br />
                        <small>Montée à <b>{l.from.label}</b> · attente ~{l.wait} min · {l.stops.length - 1} arrêt{l.stops.length > 2 ? 's' : ''} · descente à <b>{l.to.label}</b>{l.price ? ` · ${money(l.price)}` : ' · inclus (correspondance)'}</small></>
                      : l.kind === 'taxi' ? <><b>Taxi</b> {l.from.label} → {l.to.label}<br /><small>{l.minutes} min · {num(l.km)} km · {money(l.price)}</small>
                          {x.id !== 'taxi' && <button className="btn sm" onClick={(e) => { e.stopPropagation(); bookTaxi(l.from, l.to); }}>Commander ce taxi</button>}</>
                      : l.kind === 'bike' ? <><b>Vélo ou trottinette</b> jusqu’à {l.to.label}<br /><small>{l.minutes} min · {num(l.km)} km · {money(l.price)} · en libre-service</small></>
                      : <><b>À pied</b> jusqu’à {l.to.label}<br /><small>{l.minutes} min · {(l.km * 1000).toFixed(0)} m</small></>}
                  </li>))}</ol>}
                {i === sel && x.id === 'taxi' && tq && <div className="fare-bd">
                  <span>Course {money(tq.base)}</span>
                  {(tq.tolls ?? []).map((t: any) => <span key={t.name}>Péage · {t.name} {money(t.amount)}</span>)}
                  {Number(tq.airport_fee) > 0 && <span>Supplément aéroport {money(tq.airport_fee)}</span>}
                  {Number(tq.night) > 0 && <span>Majoration de nuit +{Number(tq.night_pct)} % {money(tq.night)}</span>}
                </div>}
                {i === sel && x.id === 'taxi' && isTaxi && <div className="when" onClick={(e) => e.stopPropagation()}>
                  <div className="fld"><small>Prise en charge</small>
                    <input type="datetime-local" value={when} min={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)}
                      onChange={(e) => setWhen(e.target.value)} aria-label="Heure de prise en charge" />
                    <small>{when ? 'Réservation à l’avance' : 'Maintenant (laisser vide)'}</small></div>
                  {atAirport && <div className="fld"><small>{fromAirport ? 'Numéro de vol (arrivée)' : 'Numéro de vol (départ)'}</small>
                    <input value={flight} onChange={(e) => setFlight(e.target.value)} placeholder="ex. AF886, ET935, UA924" autoCapitalize="characters" aria-label="Numéro de vol" />
                    <small>{fromAirport ? 'Nous suivons le vol : le chauffeur est prévenu à l’atterrissage et vient au bon moment.' : 'Indiquez votre vol : nous vous déposons à temps pour l’enregistrement.'}</small></div>}
                </div>}
                {i === sel && (x.id === 'taxi'
                  ? <button className="cta" onClick={() => bookTaxi(origin!, dest!)}>{when || (atAirport && flight.trim()) ? 'Réserver ce taxi' : 'Commander un taxi'}</button>
                  : x.id === 'bike' ? <p className="muted"><small>Déverrouillez un vélo ou une trottinette en libre-service près de vous ; le prix est indicatif.</small></p>
                  : x.legs.some((l) => l.kind === 'ride') && <button className="cta" onClick={() => { onClose(); onTab('pass'); }}>Voyager avec mon Go Pass</button>)}
              </div>))}
          </div>
  </>);
  return (
    <div className="sheet" role="dialog" aria-label="Itinéraire">
      <header className="sheet-head"><button className="round" onClick={onClose} aria-label="Retour">←</button><h2>{title}</h2></header>
      {(<>
        <div className="route-box">
          <button className={'rb-row' + (field === 'from' ? ' on' : '')} onClick={() => { setField('from'); setQ(''); setPicking(null); }}>
            <i className="rb-dot o" /><span className={from ? '' : 'ph'}>{from ? labelOf(from) : isTaxi ? 'Lieu de prise en charge' : 'Départ'}</span></button>
          <button className={'rb-row' + (field === 'to' ? ' on' : '')} onClick={() => { setField('to'); setQ(''); setPicking(null); }}>
            <i className="rb-dot d" /><span className={to ? '' : 'ph'}>{to ? labelOf(to) : 'Où allez-vous ?'}</span></button>
          {from && to && <button className="rb-swap" onClick={swap} aria-label="Inverser départ et arrivée">⇅</button>}
        </div>
        {field && !picking && <>
          <div className="fld"><small>{field === 'from' ? (isTaxi ? 'Prise en charge' : 'Départ') : 'Destination'}</small>
            <input key={field} autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Adresse, quartier, arrêt, hôpital…" /></div>
          <div className="results">
            {me && !q && (field === 'from' ? to !== 'me' : from !== 'me') && <button className="res" onClick={() => choose('me')}><b>📍 Ma position</b><small>Position GPS actuelle</small></button>}
            {!q && <button className="res" onClick={() => setPicking(me ?? [city.lat, city.lng])}><b>🗺 Choisir sur la carte</b><small>Touchez la carte pour placer le point</small></button>}
            {(isTaxi ? stops : choice).filter((x) => x.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, q ? 12 : 6).map((x) => (
              <button key={x.id} className="res" onClick={() => choose(x)}><b>{x.name}</b><small>{x.modes?.map((m: string) => MODE_LABEL[m]).join(' · ')}</small></button>))}
            {geo.length > 0 && <small className="muted res-h">Adresses · OpenStreetMap</small>}
            {geo.map((g) => <button key={g.key} className="res" onClick={() => choose(g)}><b>{g.name}</b><small>{g.sub}</small></button>)}
            {q && <button className="res" onClick={() => setPicking(me ?? [city.lat, city.lng])}><b>🗺 Choisir sur la carte</b><small>Adresse introuvable ? Placez le point vous-même</small></button>}
          </div>
        </>}
        {picking && <>
          <p className="muted"><small>Touchez la carte pour placer le point de {field === 'from' ? 'prise en charge' : 'destination'}.</small></p>
          <div className="trip-map"><MapView center={picking} zoom={15} onPick={(la, ln) => setPicking([la, ln])} height={300}
            points={[...(me ? [{ id: 'me', lat: me[0], lng: me[1], kind: 'me' as const, label: 'Vous' }] : []),
              { id: 'pin', lat: picking[0], lng: picking[1], kind: 'pin' as const, label: 'Point choisi', color: field === 'from' ? '#11161a' : '#d43d3d' }]} /></div>
          <div className="pick-actions"><button className="btn ghost" onClick={() => setPicking(null)}>Annuler</button>
            <button className="cta" onClick={confirmPin}>Confirmer ce point</button></div>
        </>}
        {!field && from && to && <>
          {isTaxi && <div className="seg" role="tablist">
            <button className={!multi ? 'on' : ''} onClick={() => setMulti(false)}>🚕 Taxi direct</button>
            <button className={multi ? 'on' : ''} onClick={() => setMulti(true)}>🔀 Multimodal</button>
          </div>}
          {isTaxi && multi && <p className="muted"><small>Combinez taxi, bus et navette : par exemple un taxi jusqu’au bon arrêt, puis le réseau. Le billet bus reste valable {fares.window} min.</small></p>}
          {resultsView}
        </>}
      </>)}
    </div>
  );
}

function RideStatus({ r, onPay, reload }: { r: any; onPay: (p: any) => void; reload: () => void }) {
  const { api } = useApp();
  const act = useAction();
  const msg: Record<string, string> = {
    requested: 'Recherche d’un chauffeur…', accepted: `Chauffeur en route · ${r.fleet_number ?? ''}`,
    arrived: 'Votre chauffeur est arrivé', in_progress: 'Course en cours', completed: 'Course terminée',
  };
  const pay = async () => {
    const p = await act(() => api.rpc('create_payment_intent', { p_purpose: 'ride', p_city: r.city_id, p_ride: r.id }));
    if (p) onPay({ ...p, label: `Course ${r.pickup_label} → ${r.dropoff_label}`, after: reload });
  };
  return (
    <div className="ride-card">
      <div><b>{r.status === 'requested' && r.scheduled_at ? `Taxi réservé · ${dateTime(r.scheduled_at)}` : msg[r.status]}</b>
        <small>{r.pickup_label} → {r.dropoff_label} · {money(r.quoted_amount, r.currency_code)}</small>
        {r.flight_number && <small>✈ Vol {r.flight_number} · {({ scheduled: 'prévu', en_route: 'en vol', landed: 'atterri', delayed: 'retardé', cancelled: 'annulé' } as any)[r.flight_status] ?? 'suivi'}
          {r.flight_eta ? ` · ${time(r.flight_eta)}` : ''}</small>}</div>
      {['requested', 'accepted'].includes(r.status) && <button className="btn sm" onClick={async () => { await act(() => api.rpc('cancel_my_ride', { p_ride: r.id }), 'Course annulée'); reload(); }}>Annuler</button>}
      {r.status === 'completed' && !r.payment_id && <button className="btn sm primary" onClick={pay}>Payer</button>}
    </div>
  );
}

// ---------------------------------------------------------------------
// Go Pass : carte, titres, achat
// ---------------------------------------------------------------------
function GoPass({ city, onPay }: { city: any; onPay: (p: any) => void }) {
  const { api, uid, profile } = useApp();
  const act = useAction();
  const gp = useQuery((a) => a.select('go_passes', { eq: { passenger_id: uid! } }), [uid]).data?.[0];
  const tickets = useQuery((a) => a.select('tickets', { eq: { passenger_id: uid! }, order: 'created_at', desc: true, limit: 20 }), [uid], ['tickets', 'payments', 'validations']);
  const passes = useQuery((a) => a.select('v_my_passes', { eq: { passenger_id: uid! }, order: 'ends_at', desc: true }), [uid], ['passenger_passes', 'payments']);
  const products = useQuery((a) => a.select('v_pass_products', { eq: { city_id: city.id, status: 'active' }, order: 'price' }), [city.id]).data;
  const fare = useQuery((a) => a.rpc('quote_fare', { p_city: city.id, p_company: null, p_mode: 'bus' }), [city.id]).data;
  const [qr, setQr] = useState('');
  useEffect(() => { if (gp) QRCode.toDataURL(gp.qr_token, { margin: 1, width: 220, color: { dark: '#14243a' } }).then(setQr); }, [gp?.qr_token]);
  const now = Date.now();
  const running = (tickets.data ?? []).find((t) => t.status === 'active' && new Date(t.window_ends_at).getTime() > now);
  const unused = (tickets.data ?? []).filter((t) => t.status === 'paid').length;
  const pass = (passes.data ?? []).find((p) => p.status === 'active' && new Date(p.ends_at).getTime() > now);
  const buy = async (purpose: 'ticket' | 'pass', product?: any) => {
    const p = await act(() => api.rpc('create_payment_intent', { p_purpose: purpose, p_city: city.id, p_product: product?.id ?? null }));
    if (p) onPay({ ...p, label: product ? product.name : 'Billet ' + city.name, after: () => { tickets.reload(); passes.reload(); } });
  };
  const initials = (profile?.full_name ?? '?').split(' ').map((w: string) => w[0]).slice(0, 2).join('');
  return (
    <div className="pass-page">
      <div className="gocard">
        <div className="gc-top"><span className="gc-logo">RIDE<br />GO<br />PASS</span>
          <div><b>RIDE GO PASS</b><small>{city.name.toUpperCase()}</small></div></div>
        <div className="gc-mid">
          <span className="gc-av">{initials}</span>
          <div className="gc-name"><b>{profile?.full_name}</b><small>N° {gp?.card_number?.replace(/(.{4})/g, '$1 ')}</small></div>
        </div>
        <div className="gc-qr">{qr ? <img src={qr} alt="QR code du Go Pass" /> : <span className="spin" />}</div>
        <p className="gc-code">Code : <code>{gp?.qr_token}</code></p>
      </div>
      <p className="hint">Présentez ce QR code au valideur ou au chauffeur. Un seul billet donne droit aux correspondances pendant 90 minutes.</p>

      <h2 className="pax-h2">Mes titres</h2>
      <div className="titles">
        {pass && <div className="title ok"><b>{pass.product_name}</b><small>Valable jusqu’au {new Date(pass.ends_at).toLocaleDateString('fr-FR')}</small></div>}
        {running && <Countdown until={running.window_ends_at} />}
        <div className="title"><b>{unused} billet{unused > 1 ? 's' : ''} disponible{unused > 1 ? 's' : ''}</b><small>Le premier passage ouvre la franchise de 90 min</small></div>
      </div>
      <h2 className="pax-h2">Acheter</h2>
      <div className="buy">
        <button onClick={() => buy('ticket')}><b>Billet à l’unité</b><small>Tous modes collectifs · 90 min</small><span>{money(fare)}</span></button>
        {(products ?? []).map((p) => (
          <button key={p.id} onClick={() => buy('pass', p)}><b>{p.name}</b><small>{p.duration_days} jours · {(p.modes ?? []).map((m: string) => MODE_LABEL[m]).join(', ')}</small><span>{money(p.price)}</span></button>))}
      </div>
    </div>
  );
}

function Countdown({ until }: { until: string }) {
  const [, t] = useState(0);
  useEffect(() => { const i = setInterval(() => t((x) => x + 1), 1000); return () => clearInterval(i); }, []);
  const s = Math.max(0, Math.floor((new Date(until).getTime() - Date.now()) / 1000));
  return <div className="title live"><b>Correspondances gratuites : {Math.floor(s / 60)} min {String(s % 60).padStart(2, '0')} s</b><small>Jusqu’à {time(until)}</small></div>;
}

// Écran de paiement Corail Pay
function CorailPaySheet({ intent, onClose }: { intent: any; onClose: () => void }) {
  const { api } = useApp();
  const act = useAction();
  const [step, setStep] = useState<'confirm' | 'sim' | 'wait' | 'done'>('confirm');
  const [pay, setPay] = useState<{ url: string; session: string } | null>(null);
  const go = async () => {
    const r = await act(() => api.checkout(intent.id));
    if (!r) return;
    if (r.external && r.url && r.session) { setPay({ url: r.url, session: r.session }); window.open(r.url, '_blank', 'noopener'); setStep('wait'); }
    else if (r.url) location.href = r.url; else if (api.simulatePayment) setStep('sim'); else throw new Error('Paiement indisponible pour le moment, réessayez');
  };
  // Démo : on suit la session Corail Pay de test jusqu'au paiement
  useEffect(() => {
    if (step !== 'wait' || !pay || !api.paymentStatus) return;
    let stop = false;
    const tick = async () => {
      const st = await api.paymentStatus!(pay.session).catch(() => 'unknown');
      if (stop) return;
      if (st === 'paid') { await api.simulatePayment!(intent.id, true); intent.after?.(); setStep('done'); }
      else setTimeout(tick, 4000);
    };
    const t = setTimeout(tick, 4000);
    return () => { stop = true; clearTimeout(t); };
  }, [step, pay?.session]);
  const sim = async (ok: boolean) => {
    if (await act(() => api.simulatePayment!(intent.id, ok).then(() => 1), ok ? 'Paiement accepté' : 'Paiement refusé')) {
      intent.after?.(); ok ? setStep('done') : onClose();
    }
  };
  return (
    <Modal title="Corail Pay" onClose={onClose}>
      <div className="cpay">
        <p className="muted">{intent.label}</p>
        <b className="cpay-amt">{money(intent.amount, intent.currency)}</b>
        {step === 'confirm' && <button className="btn primary" onClick={go}>Payer avec Corail Pay</button>}
        {step === 'sim' && <>
          <p className="muted">Mode démo : simulation de la réponse de Corail Pay (portefeuille, mobile money ou carte).</p>
          <div className="row"><button className="btn primary" onClick={() => sim(true)}>Confirmer le paiement</button>
            <button className="btn danger" onClick={() => sim(false)}>Refuser</button></div></>}
        {step === 'wait' && pay && <>
          <p className="muted">La page de paiement Corail Pay (compte de test Ride Mobility Congo) s’est ouverte dans un nouvel onglet. Ce titre s’active dès que le paiement est accepté.</p>
          <a className="btn primary" href={pay.url} target="_blank" rel="noopener">Rouvrir la page Corail Pay</a>
          <p className="muted"><small>En attente du paiement…</small></p></>}
        {step === 'done' && <><p>✓ Paiement confirmé. {intent.purpose === 'ride' ? 'Merci pour votre course !' : intent.purpose === 'booking' ? 'Vos billets sont dans « Mes voyages ».' : 'Votre titre est disponible dans votre Go Pass.'}</p><button className="btn" onClick={onClose}>Fermer</button></>}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------
function Trips() {
  const { uid } = useApp();
  const v = useQuery((a) => a.select('v_validations', { eq: { passenger_id: uid! }, order: 'validated_at', desc: true, limit: 50 }), [uid], ['validations']).data;
  const r = useQuery((a) => a.select('v_rides', { eq: { passenger_id: uid! }, order: 'requested_at', desc: true, limit: 50 }), [uid], ['ride_requests']).data;
  const p = useQuery((a) => a.select('payments', { eq: { passenger_id: uid! }, order: 'created_at', desc: true, limit: 50 }), [uid], ['payments']).data;
  const items = [
    ...(v ?? []).map((x) => ({ at: x.validated_at, title: `${MODE_LABEL[x.mode]}${x.line_code ? ' · ligne ' + x.line_code : ''}`,
      sub: (x.stop_name ? x.stop_name + ' · ' : '') + ({ pass: 'abonnement', first: 'billet validé', transfer: 'correspondance gratuite' } as any)[x.kind], amount: null, cur: null })),
    ...(r ?? []).map((x) => ({ at: x.requested_at, title: 'Taxi · ' + x.dropoff_label, sub: `${x.pickup_label} · ${STATUS_LABEL[x.status]}`, amount: x.quoted_amount, cur: x.currency_code })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return (
    <div className="list-page">
      <h1>Mes trajets</h1>
      {!v || !r ? <p className="muted">Chargement…</p> : !items.length ? <p className="muted">Aucun trajet pour l’instant.</p> : items.map((i, k) => (
        <div key={k} className="hist"><div><b>{i.title}</b><small>{i.sub}</small></div><div className="hist-r"><small>{dateTime(i.at)}</small>{i.amount != null && <b>{money(i.amount, (i as any).cur)}</b>}</div></div>))}
      <h2 className="pax-h2">Paiements</h2>
      {(p ?? []).map((x) => (
        <div key={x.id} className="hist"><div><b>{PURPOSE_LABEL[x.purpose]}</b><small>{x.provider_ref ?? '—'}</small></div>
          <div className="hist-r"><small>{dateTime(x.created_at)}</small><b>{money(x.amount, x.currency)}</b><Badge v={x.status} /></div></div>))}
    </div>
  );
}

function Account({ cities, city, onCity }: { cities: any[]; city?: any; onCity?: (id: string) => void }) {
  const { api, uid, profile, reloadProfile } = useApp();
  const act = useAction();
  const [v, setV] = useState({ full_name: profile?.full_name ?? '', phone: profile?.phone ?? '', city_id: city?.id ?? profile?.city_id ?? '', marketing_opt_in: !!profile?.marketing_opt_in });
  return (
    <div className="list-page">
      <h1>Mon compte</h1>
      <form className="acct" onSubmit={async (e) => { e.preventDefault(); if (await act(() => api.update('profiles', { id: uid! }, { ...v, city_id: v.city_id || null }), 'Profil enregistré')) { if (v.city_id && onCity) onCity(v.city_id); reloadProfile(); } }}>
        <label>Nom<input value={v.full_name} onChange={(e) => setV({ ...v, full_name: e.target.value })} /></label>
        <label>Téléphone<input value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} /></label>
        <label>Ma ville<select value={v.city_id} onChange={(e) => setV({ ...v, city_id: e.target.value })}>
          {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label className="optin"><input type="checkbox" checked={v.marketing_opt_in} onChange={(e) => setV({ ...v, marketing_opt_in: e.target.checked })} />
          Je souhaite recevoir les offres et nouveautés RIDE par e-mail</label>
        <button className="btn primary">Enregistrer</button>
      </form>
      <p className="muted">{profile?.email}</p>
      <button className="btn" onClick={() => api.signOut()}>Se déconnecter</button>
      {api.mode === 'demo' && <button className="link light" onClick={() => confirm('Remettre la démo à zéro ?') && api.resetDemo!()}>Remettre la démo à zéro</button>}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <AppRoot roles={['passenger']} appName="RIDE" theme="dark"><App /></AppRoot>,
);
