import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { useApp, useQuery, useAction, Badge } from '../shared/ui';
import { MODE_LABEL, MODE_COLOR, money, time, duration } from '../shared/labels';

const ICON: Record<string, string> = { taxi: '🚕', bus: '🚌', train: '🚆', autocar: '🚍', navette: '⛴', tram: '🚊' };
const mins = (a: string, b: string) => (new Date(b).getTime() - new Date(a).getTime()) / 60000;
const dayLabel = (s: string) => new Date(s).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });

/** Onglet « Voyager » : itinéraire multimodal porte à porte, comparateur et réservation */
export function Journey({ onPay }: { onPay: (p: any) => void }) {
  const [view, setView] = useState<'search' | 'trips'>('search');
  return (
    <div className="list-page">
      <div className="seg">
        <button className={view === 'search' ? 'on' : ''} onClick={() => setView('search')}>Rechercher</button>
        <button className={view === 'trips' ? 'on' : ''} onClick={() => setView('trips')}>Mes voyages</button>
      </div>
      {view === 'search' ? <Search onPay={onPay} onDone={() => setView('trips')} /> : <MyTrips />}
    </div>
  );
}

function Search({ onPay, onDone }: { onPay: (p: any) => void; onDone: () => void }) {
  const { api } = useApp();
  const allStops = useQuery((a) => a.select('v_stops', { eq: { status: 'active' }, order: 'city_name' })).data ?? [];
  const routes = useQuery((a) => a.select('intercity_routes', { eq: { status: 'active' } })).data ?? [];
  const rstops = useQuery((a) => a.select('intercity_route_stops')).data ?? [];
  // Seules les villes reliées par une grande ligne (train, autocar) sont proposées
  // … y compris les gares intermédiaires (CFCO : 31 gares entre Pointe-Noire et Brazzaville, branche de Mbinda)
  const served = useMemo(() => new Set([...routes.flatMap((r) => [r.origin_stop, r.dest_stop]), ...rstops.map((x) => x.stop_id)]), [routes.length, rstops.length]);
  const linked = useMemo(() => new Set(allStops.filter((s) => served.has(s.id)).map((s) => s.city_name)), [allStops.length, served]);
  const stops = useMemo(() => routes.length ? allStops.filter((s) => linked.has(s.city_name) && (served.has(s.id) || s.modes?.some((m: string) => m === 'bus' || m === 'taxi'))) : allStops, [allStops.length, routes.length, linked]);
  const cities = useMemo(() => [...new Set(stops.map((s) => s.city_name))], [stops]);
  const [only, setOnly] = useState<string>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const [date, setDate] = useState(tomorrow);
  const [first, setFirst] = useState('taxi');
  const [last, setLast] = useState('taxi');
  const [res, setRes] = useState<any[] | null>(null);
  const [sort, setSort] = useState<'price' | 'time'>('price');
  const [pick, setPick] = useState<any | null>(null);
  const [err, setErr] = useState('');
  // Lien profond depuis le site : #voyager?from=POT&to=ELA&date=2026-12-22&first=taxi&last=bus
  const deep = useMemo(() => {
    const h = location.hash; if (!h.startsWith('#voyager')) return null;
    return new URLSearchParams(h.split('?')[1] ?? '');
  }, []);
  const [auto, setAuto] = useState(false);
  useEffect(() => {
    if (!stops.length || from) return;
    const code = (k: string) => deep?.get(k) ? stops.find((s) => s.code === deep.get(k)!.toUpperCase())?.id : undefined;
    const m = deep?.get('mode');
    if (m === 'autocar' || m === 'train') setOnly(m);
    const f0 = code('from') ?? stops.find((s) => s.code === 'POT')?.id ?? stops[0].id;
    // Destination par défaut : une ville desservie au départ de la gare choisie
    const r0 = routes.find((r) => r.origin_stop === f0 && (!m || r.mode === m));
    setFrom(f0);
    setTo(code('to') ?? (m && r0 ? r0.dest_stop : undefined) ?? stops.find((s) => s.code === 'ELA')?.id ?? stops[stops.length - 1].id);
    if (deep) {
      const d = deep.get('date'); if (d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= new Date().toISOString().slice(0, 10)) setDate(d);
      if (deep.get('first') === 'bus') setFirst('bus');
      if (deep.get('last') === 'bus') setLast('bus');
      if (code('from') && code('to')) setAuto(true);
      history.replaceState(null, '', location.pathname + location.search);
    }
  }, [stops.length, routes.length]);
  const S = (id: string) => stops.find((s) => s.id === id);
  const go = async () => {
    const a = S(from), b = S(to); if (!a || !b) return;
    setErr(''); setRes(null); setPick(null);
    try {
      const r = await api.rpc('plan_journey', { p_from_label: a.name, p_from_lat: a.lat, p_from_lng: a.lng, p_to_label: b.name,
        p_to_lat: b.lat, p_to_lng: b.lng, p_date: date, p_first_mode: first, p_last_mode: last });
      setRes(r ?? []);
    } catch (e: any) { setErr(e.message); setRes([]); }
  };
  useEffect(() => { if (auto && from && to) { setAuto(false); go(); } }, [auto, from, to]);
  const list = [...(res ?? [])].filter((x) => !only || (x.legs ?? []).some((l: any) => l.mode === only)).sort((x, y) => sort === 'price' ? Number(x.total) - Number(y.total) : mins(x.departs_at ?? x.legs[0].departs_at, x.arrives_at ?? x.legs.at(-1).arrives_at) - mins(y.departs_at ?? y.legs[0].departs_at, y.arrives_at ?? y.legs.at(-1).arrives_at));
  if (pick) return <Book it={pick} from={S(from)} to={S(to)} first={first} last={last} onBack={() => setPick(null)} onPay={onPay} onDone={onDone} />;
  const sel = (v: string, set: (x: string) => void, label: string) => (
    <div className="fld"><small>{label}</small>
      <select value={v} onChange={(e) => set(e.target.value)} aria-label={label}>
        {cities.map((c) => <optgroup key={c} label={c}>{stops.filter((s) => s.city_name === c).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>)}
      </select></div>);
  return (
    <>
      <h1>{only === 'autocar' ? 'Autocar interurbain' : only === 'train' ? 'Train grandes lignes' : 'Voyager porte à porte'}</h1>
      <div className="seg sm" role="tablist">
        <button className={!only ? 'on' : ''} onClick={() => setOnly('')}>Tous</button>
        <button className={only === 'autocar' ? 'on' : ''} onClick={() => setOnly('autocar')}>🚍 Autocar</button>
        <button className={only === 'train' ? 'on' : ''} onClick={() => setOnly('train')}>🚆 Train</button>
      </div>
      <p className="hint">Composez votre trajet : taxi ou bus jusqu’à la gare, train ou autocar, puis taxi ou bus jusqu’à destination. Un prix, un billet par étape.</p>
      {sel(from, setFrom, 'Départ')}
      {sel(to, setTo, 'Arrivée')}
      <div className="row2">
        <div className="fld"><small>Date</small><input type="date" value={date} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setDate(e.target.value)} /></div>
        <div className="fld"><small>Vers la gare</small><select value={first} onChange={(e) => setFirst(e.target.value)}><option value="taxi">Taxi</option><option value="bus">Bus si possible</option></select></div>
        <div className="fld"><small>Après la gare</small><select value={last} onChange={(e) => setLast(e.target.value)}><option value="taxi">Taxi</option><option value="bus">Bus si possible</option></select></div>
      </div>
      <button className="cta" onClick={go}>Rechercher</button>
      {err && <p className="error">{err}</p>}
      {res && <>
        <div className="seg sm"><button className={sort === 'price' ? 'on' : ''} onClick={() => setSort('price')}>Moins cher</button>
          <button className={sort === 'time' ? 'on' : ''} onClick={() => setSort('time')}>Plus rapide</button></div>
        {!list.length && <p className="muted">Aucun départ ce jour-là. Essayez une autre date.</p>}
        {list.map((it, i) => {
          const main = it.legs[1] ?? it.legs[0];
          const dep = it.departs_at ?? it.legs[0].departs_at, arr = it.arrives_at ?? it.legs.at(-1).arrives_at;
          return (
            <button key={i} className="itin" onClick={() => setPick(it)}>
              <div className="itin-top"><b>{time(dep)} → {time(arr)}</b><span className="price">{money(it.total)}</span></div>
              <div className="legs">{it.legs.map((l: any, k: number) => <span key={k} className="leg" style={{ ['--c' as any]: MODE_COLOR[l.mode] }}>{ICON[l.mode]} {l.line_code ?? MODE_LABEL[l.mode]}</span>)}</div>
              <small>{main.operator ? `${main.operator} · ${main.class_name} · ` : ''}{duration(mins(dep, arr))}{it.seats_left != null ? ` · ${it.seats_left} places` : ''}{new Date(arr).toDateString() !== new Date(dep).toDateString() ? ' · arrivée ' + dayLabel(arr) : ''}</small>
            </button>);
        })}
      </>}
    </>
  );
}

function Book({ it, from, to, first, last, onBack, onPay, onDone }: { it: any; from: any; to: any; first: string; last: string; onBack: () => void; onPay: (p: any) => void; onDone: () => void }) {
  const { api, profile } = useApp();
  const act = useAction();
  const main = it.legs[1];
  const bags = useQuery((a) => main?.company_id ? a.select('baggage_options', { eq: { company_id: main.company_id, status: 'active' } }) : Promise.resolve([]), [main?.company_id]).data ?? [];
  const cls = useQuery((a) => main?.class_id ? a.select('trip_classes', { eq: { id: main.class_id } }) : Promise.resolve([]), [main?.class_id]).data?.[0];
  const taken = useQuery((a) => main?.trip_id ? a.rpc('trip_seats', { p_trip: main.trip_id }) : Promise.resolve([]), [main?.trip_id]).data ?? [];
  const [bag, setBag] = useState('');
  const [seat, setSeat] = useState<string | null>(null);
  const [name, setName] = useState(profile?.full_name ?? '');
  const extra = Number(bags.find((b) => b.id === bag)?.price ?? 0);
  const book = async () => {
    const r = await act(() => api.rpc('book_journey', { p_from_label: from.name, p_from_lat: from.lat, p_from_lng: from.lng,
      p_to_label: to.name, p_to_lat: to.lat, p_to_lng: to.lng, p_trip: main.trip_id, p_class: main.class_id,
      p_first_mode: first, p_last_mode: last, p_baggage: bag || null, p_seat: seat, p_traveller: name || null }));
    if (r) onPay({ ...r.payment, label: `Voyage ${from.name} → ${to.name} · réservation ${r.pnr} · place ${r.seat}`, after: onDone });
  };
  const seats = cls ? Array.from({ length: Math.min(cls.seats, 80) }, (_, i) => `${cls.code}-${i + 1}`) : [];
  const cols = (main?.mode === 'autocar' ? 4 : 4);
  return (
    <>
      <div className="row between"><button className="round" onClick={onBack} aria-label="Retour">←</button><h1 style={{ margin: 0 }}>Votre voyage</h1><span /></div>
      <ol className="timeline">
        {it.legs.map((l: any, k: number) => (
          <li key={k} style={{ ['--c' as any]: MODE_COLOR[l.mode] }}>
            <div className="tl-time"><b>{time(l.departs_at)}</b><small>{time(l.arrives_at)}</small></div>
            <div className="tl-body"><b>{ICON[l.mode]} {l.operator ?? MODE_LABEL[l.mode]}{l.line_code ? ' · ligne ' + l.line_code : ''}{l.class_name ? ' · ' + l.class_name : ''}</b>
              <small>{l.from_label} → {l.to_label}</small>
              <small>{l.distance_km ? Number(l.distance_km).toFixed(1) + ' km · ' : ''}{duration(mins(l.departs_at, l.arrives_at))}{l.checkin_min ? ` · présentation ${l.checkin_min} min avant` : ''}</small></div>
            <div className="tl-price">{money(l.price)}</div>
          </li>))}
      </ol>
      {main && <>
        <div className="fld"><small>Voyageur</small><input value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="fld"><small>Bagages · {cls?.baggage_included_kg ?? main.baggage_included_kg} kg inclus</small>
          <select value={bag} onChange={(e) => setBag(e.target.value)}><option value="">Pas de supplément</option>
            {bags.map((b) => <option key={b.id} value={b.id}>{b.name} · +{money(b.price)}</option>)}</select></div>
        {cls && <div className="card light-card"><b>Choisissez votre place</b><small className="muted"> (sinon attribuée automatiquement)</small>
          <div className="seatmap" style={{ gridTemplateColumns: `repeat(${cols}, 38px)` }}>
            {seats.map((s) => { const t = (taken as string[]).includes(s); return <button key={s} disabled={t} className={'seat' + (t ? ' taken' : '') + (seat === s ? ' on' : '')} onClick={() => setSeat(s)}>{s.split('-')[1]}</button>; })}
          </div></div>}
      </>}
      <div className="total"><span>Total</span><b>{money(Number(it.total) + extra)}</b></div>
      <button className="cta" onClick={book} disabled={!main}>Réserver et payer avec Corail Pay</button>
      <p className="hint">Les billets de chaque étape sont émis dès le paiement. Le taxi de chaque étape se commande au moment voulu, déjà payé.</p>
    </>
  );
}

function MyTrips() {
  const { uid } = useApp();
  const b = useQuery((a) => a.select('bookings', { eq: { passenger_id: uid! }, order: 'departs_at', desc: true }), [uid], ['bookings', 'payments']).data;
  const segs = useQuery((a) => a.select('booking_segments', { order: 'seq' }), [], ['booking_segments', 'payments', 'ride_requests']).data ?? [];
  if (!b) return <p className="muted">Chargement…</p>;
  if (!b.length) return <p className="muted">Aucun voyage réservé.</p>;
  return <>{b.map((x) => <BookingCard key={x.id} b={x} segs={segs.filter((s) => s.booking_id === x.id)} />)}</>;
}

function BookingCard({ b, segs }: { b: any; segs: any[] }) {
  return (
    <div className="booking">
      <div className="row between"><b>{b.from_label} → {b.to_label}</b><Badge v={b.status} /></div>
      <small className="muted">Réservation <b>{b.pnr}</b> · {b.traveller_name} · {b.departs_at ? dayLabel(b.departs_at) : ''} · {money(b.total_amount, b.currency)}</small>
      {segs.map((s) => <SegmentTicket key={s.id} s={s} />)}
    </div>
  );
}

function SegmentTicket({ s }: { s: any }) {
  const { api } = useApp();
  const act = useAction();
  const [qr, setQr] = useState('');
  const [open, setOpen] = useState(false);
  useEffect(() => { if (s.ticket_code && open) QRCode.toDataURL(s.ticket_code, { margin: 1, width: 180 }).then(setQr); }, [s.ticket_code, open]);
  return (
    <div className="ticket" style={{ ['--c' as any]: MODE_COLOR[s.mode] }}>
      <div className="row between" onClick={() => setOpen(!open)} style={{ cursor: 'pointer' }}>
        <span><b>{ICON[s.mode]} {MODE_LABEL[s.mode]}{s.line_code ? ' ' + s.line_code : ''}</b> · {time(s.departs_at)}<br /><small>{s.from_label} → {s.to_label}</small></span>
        <span style={{ textAlign: 'right' }}><Badge v={s.status} />{s.seat_no && <><br /><small>Place {s.seat_no}{s.baggage_kg ? ' · ' + s.baggage_kg + ' kg' : ''}</small></>}</span>
      </div>
      {open && s.ticket_code && <div className="ticket-qr">
        {qr && <img src={qr} alt={'Billet ' + s.ticket_code} />}<code>{s.ticket_code}</code>
        {s.mode === 'taxi' && s.status === 'issued' && <button className="cta" onClick={() => act(() => api.rpc('request_segment_ride', { p_segment: s.id }), 'Taxi commandé (déjà payé)')}>Commander le taxi de cette étape</button>}
        {s.mode !== 'taxi' && <small>À présenter au contrôle à bord · valable une fois</small>}
      </div>}
    </div>
  );
}
