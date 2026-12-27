import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { createRoot } from 'react-dom/client';
import '../shared/ui.css';
import './driver.css';
import { AppRoot, useApp, useQuery, useAction, Badge } from '../shared/ui';
import { Scanner } from '../shared/scanner';
import { MapView } from '../shared/map';
import { DRIVER_JOB, MODE_LABEL, money, time, setMoneyCurrency, currentCurrency, RISK_LABEL, SEVERITY_LABEL, APP_STATUS, num } from '../shared/labels';
import { DocField } from '../shared/docs';

type Tab = 'drive' | 'earn' | 'rides' | 'account';
const TABS: [Tab, string, string][] = [['drive', '◉', 'Conduire'], ['earn', '＄', 'Gains'], ['rides', '☰', 'Courses'], ['account', '☺', 'Compte']];

// App chauffeur façon Lyft : carte plein écran, bouton En ligne, demandes de course avec compte à rebours,
// navigation, notes, gains, historique, mode destination, bouton SOS. Les métiers bus, navette et train
// gardent leur écran de service (ligne arrêt par arrêt, validation des Go Pass).
function App() {
  const { profile } = useApp();
  if (profile && profile.role !== 'driver') return <Enroll />;
  return <DriverApp />;
}

function DriverApp() {
  const { uid } = useApp();
  const me = useQuery((a) => a.select('drivers', { eq: { id: uid! } }), [uid], ['drivers']).data?.[0];
  const since = new Date(); since.setHours(0, 0, 0, 0);
  const asg = useQuery((a) => a.select('v_assignments', { eq: { driver_id: uid! }, gte: { ends_at: since.toISOString() }, order: 'starts_at' }), [uid], ['assignments']);
  const [tab, setTab] = useState<Tab>('drive');
  const [openId, setOpenId] = useState<string | null>(null);
  const rows = asg.data ?? [];
  const live = rows.find((a) => a.status === 'in_progress');
  const current = openId === 'list' ? undefined : rows.find((a) => a.id === (openId ?? live?.id));
  const mode = current?.vehicle_mode ?? live?.vehicle_mode ?? me?.modes?.[0] ?? 'bus';
  const isTaxi = (m: string) => m === 'taxi' || m === 'scooter';
  const taxiAsg = live && isTaxi(live.vehicle_mode) ? live : rows.find((a) => isTaxi(a.vehicle_mode) && a.status === 'planned');
  const cityId = current?.city_id ?? taxiAsg?.city_id ?? rows[0]?.city_id;
  const cur = useQuery((a) => cityId ? a.rpc('city_currency', { p_city: cityId }) : Promise.resolve(null), [cityId]).data as any;
  setMoneyCurrency(typeof cur === 'string' ? cur : null);
  const taxiDriver = isTaxi(mode) || (!!taxiAsg && !current);

  return (
    <div className={'drv mode-' + mode + (tab === 'drive' && taxiDriver ? ' full' : '')}>
      {tab === 'drive' && (taxiDriver
        ? <Drive me={me} asg={taxiAsg} cityId={cityId} reload={asg.reload} />
        : !current ? <main className="drv-body"><DrvHead me={me} mode={mode} /><Services rows={rows} onOpen={setOpenId} reload={asg.reload} /></main>
        : <Service a={current} onBack={() => { setOpenId('list'); asg.reload(); }} reload={asg.reload} />)}
      {tab === 'earn' && <main className="drv-body"><Earnings /><WeekChart /></main>}
      {tab === 'rides' && <main className="drv-body"><History rows={rows} /></main>}
      {tab === 'account' && <main className="drv-body"><Account me={me} mode={mode} cityId={cityId} /></main>}
      <nav className="drv-tabs">{TABS.map(([k, ic, l]) => (
        <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><span>{ic}</span>{l}</button>))}</nav>
    </div>
  );
}

function DrvHead({ me, mode }: { me: any; mode: string }) {
  const { profile } = useApp();
  return <header className="drv-head"><img src={new URL('../shared/assets/ride-icon.png', import.meta.url).href} alt="" />
    <div><b>{DRIVER_JOB[mode]}{me?.call_sign ? ' · ' + me.call_sign : ''}</b><small>{profile?.full_name} · {profile?.company_name}</small></div></header>;
}

function Services({ rows, onOpen, reload }: { rows: any[] | null; onOpen: (id: string) => void; reload: () => void }) {
  const { api } = useApp();
  const act = useAction();
  const start = async (a: any) => { if (await act(() => api.rpc('start_assignment', { p_assignment: a.id }), 'Service démarré')) { reload(); onOpen(a.id); } };
  return (
    <>
      <h1>Mes services du jour</h1>
      {!rows ? <p className="muted">Chargement…</p> : !rows.length ? <div className="empty">Aucun service planifié. Contactez la régulation.</div> : rows.map((a) => (
        <article key={a.id} className="svc">
          <div className="svc-head">
            {a.line_code ? <span className="pill" style={{ background: a.line_color }}>{a.line_code}</span> : <span className="pill" style={{ background: '#2f7fc1' }}>{MODE_LABEL[a.vehicle_mode]}</span>}
            <b>{a.line_name ?? 'Service à la demande'}</b><Badge v={a.status} />
          </div>
          <p>{time(a.starts_at)} – {time(a.ends_at)} · véhicule <b>{a.fleet_number}</b></p>
          {a.status === 'planned' && <button className="big-btn" onClick={() => start(a)}>Prendre le service</button>}
          {a.status === 'in_progress' && <button className="big-btn" onClick={() => onOpen(a.id)}>Reprendre</button>}
        </article>))}
    </>
  );
}

// Position du téléphone (sinon centre de la ville)
function useHere(fallback: [number, number] | null) {
  const [p, setP] = useState<[number, number] | null>(null);
  useEffect(() => {
    if (!navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition((x) => setP([x.coords.latitude, x.coords.longitude]), () => {}, { enableHighAccuracy: true });
    return () => navigator.geolocation.clearWatch(id);
  }, []);
  return p ?? fallback;
}
const km = (a: [number, number], b: [number, number]) => {
  const R = 6371, dLa = (b[0] - a[0]) * Math.PI / 180, dLo = (b[1] - a[1]) * Math.PI / 180;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * Math.PI / 180) * Math.cos(b[0] * Math.PI / 180) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const OFFER_S = 15;

// Écran « Conduire » des chauffeurs de taxi et de deux-roues
function Drive({ me, asg, cityId, reload }: { me: any; asg: any; cityId?: string; reload: () => void }) {
  const { api, uid } = useApp();
  const act = useAction();
  const online = asg?.status === 'in_progress';
  const city = useQuery((a) => cityId ? a.select('cities', { eq: { id: cityId } }) : Promise.resolve([]), [cityId]).data?.[0];
  const here = useHere(city ? [city.lat, city.lng] : null);
  const zonesQ = (useQuery((a) => cityId && online ? a.rpc('demand_zones', { p_city: cityId }, { set: true }) : Promise.resolve([]), [cityId, online], ['ride_requests']).data ?? []) as any;
  const zones: any[] = Array.isArray(zonesQ) ? zonesQ : [];
  const rides = useQuery((x) => x.select('v_rides', { order: 'requested_at', desc: true, limit: 60 }), [], ['ride_requests']);
  const declined = useQuery((x) => x.select('ride_declines', { eq: { driver_id: uid! } }), [uid], ['ride_declines']);
  const [skip, setSkip] = useState<string[]>([]);
  const [rate, setRate] = useState<any | null>(null);
  const [sos, setSos] = useState(false);
  useGps(asg);
  const all = rides.data ?? [];
  const mine = all.find((r) => r.driver_id === uid && !['completed', 'cancelled'].includes(r.status));
  const gone = new Set([...skip, ...(declined.data ?? []).map((d) => d.ride_id)]);
  const dest: [number, number] | null = me?.dest_lat != null ? [me.dest_lat, me.dest_lng] : null;
  // Mode destination : seulement les courses qui rapprochent le chauffeur de sa destination
  const fits = (r: any) => !dest || !here || km([r.dropoff_lat, r.dropoff_lng], dest) < km(here, dest) - 0.5;
  const offer = online && !mine ? all.find((r) => r.status === 'requested' && r.mode === asg.vehicle_mode && (!asg.city_id || r.city_id === asg.city_id) && !gone.has(r.id) && fits(r)) : undefined;
  const todayDone = all.filter((r) => r.driver_id === uid && r.status === 'completed' && new Date(r.completed_at).toDateString() === new Date().toDateString());
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const earnToday = useQuery((x) => x.select('driver_earnings', { eq: { driver_id: uid! }, gte: { earned_at: t0.toISOString() } }), [uid], ['driver_earnings']).data ?? [];
  const today = earnToday.reduce((s, e) => s + Number(e.net), 0);
  // Dès qu'une course se termine, on propose de noter le voyageur
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (mine) last.current = mine.id;
    else if (last.current) { const r = all.find((x) => x.id === last.current); if (r?.status === 'completed' && r.passenger_rating == null) setRate(r); last.current = null; }
  }, [mine?.id, mine?.status, all.length]);
  const goOnline = async () => {
    if (!asg) return;
    if (online) { if (confirm('Passer hors ligne ? Vous ne recevrez plus de demandes.')) { await act(() => api.rpc('end_assignment', { p_assignment: asg.id }), 'Vous êtes hors ligne'); reload(); } }
    else { await act(() => api.rpc('start_assignment', { p_assignment: asg.id }), 'Vous êtes en ligne'); reload(); }
  };
  const pts: any[] = [
    ...zones.map((z, i) => ({ id: 'z' + i, lat: z.lat, lng: z.lng, kind: 'call', color: z.requests >= 3 ? '#e0457b' : '#f08a4b', text: '×' + z.requests, label: `${z.requests} demande(s) ces 2 dernières heures` })),
    ...(here ? [{ id: 'me', lat: here[0], lng: here[1], kind: 'me' }] : []),
    ...(dest ? [{ id: 'dest', lat: dest[0], lng: dest[1], kind: 'pin', color: '#7a4fd0', label: 'Ma destination' }] : []),
    ...(mine ? [{ id: 'p', lat: mine.pickup_lat, lng: mine.pickup_lng, kind: 'pin', color: '#3f9446', label: 'Départ' },
      { id: 'd', lat: mine.dropoff_lat, lng: mine.dropoff_lng, kind: 'pin', color: '#c0392b', label: 'Arrivée' }] : []),
    ...(offer ? [{ id: 'o', lat: offer.pickup_lat, lng: offer.pickup_lng, kind: 'pin', color: '#3f9446', label: 'Client' }] : []),
  ];
  const center: [number, number] = mine ? [mine.pickup_lat, mine.pickup_lng] : here ?? [-4.2634, 15.2429];
  return (
    <div className="drive">
      <div className="drive-map"><MapView center={center} zoom={13} height="100%" points={pts} fit={!!mine || !!offer} fitKey={(mine?.id ?? '') + (offer?.id ?? '')} /></div>
      <div className="drive-top">
        <span className="earn-pill">{money(today)}<small>aujourd’hui</small></span>
        {dest && <span className="dest-pill">➜ {me.dest_label ?? 'Destination'}</span>}
        <button className="sos-btn" onClick={() => setSos(true)} aria-label="Sécurité">SOS</button>
      </div>
      {!asg ? <div className="sheet"><b>Aucun véhicule attribué aujourd’hui</b><p className="muted">Demandez à la régulation de vous attribuer un taxi pour passer en ligne.</p></div>
        : mine ? <RideSheet r={mine} a={asg} reload={rides.reload} />
        : offer ? <Offer key={offer.id} r={offer} here={here} onAccept={async () => { await act(() => api.rpc('accept_ride', { p_ride: offer.id, p_assignment: asg.id }), 'Course acceptée'); rides.reload(); }}
            onDecline={async (auto) => { setSkip((s) => [...s, offer.id]); await api.rpc('decline_ride', { p_ride: offer.id }).catch(() => {}); if (!auto) declined.reload(); }} />
        : <div className="sheet idle">
            <button className={'go-btn' + (online ? ' on' : '')} onClick={goOnline}>{online ? 'Hors ligne' : 'GO'}</button>
            <b>{online ? 'Vous êtes en ligne' : 'Vous êtes hors ligne'}</b>
            <p className="muted">{online ? (zones.length ? 'Les zones colorées montrent la demande des deux dernières heures.' : 'Recherche de courses à proximité…')
              : `Véhicule ${asg.fleet_number} · touchez GO pour recevoir des demandes`}</p>
            {online && <small className="muted">{todayDone.length} course(s) aujourd’hui</small>}
          </div>}
      {rate && <RatePassenger r={rate} onDone={() => { setRate(null); rides.reload(); }} />}
      {sos && <Sos ride={mine} here={here} onClose={() => setSos(false)} />}
    </div>
  );
}

// Demande entrante : 15 secondes pour accepter, sinon elle passe au chauffeur suivant
function Offer({ r, here, onAccept, onDecline }: { r: any; here: [number, number] | null; onAccept: () => void; onDecline: (auto: boolean) => void }) {
  const [left, setLeft] = useState(OFFER_S);
  useEffect(() => { navigator.vibrate?.([120, 80, 120]); const t = setInterval(() => setLeft((s) => s - 1), 1000); return () => clearInterval(t); }, []);
  useEffect(() => { if (left <= 0) onDecline(true); }, [left]);
  const toPick = here ? km(here, [r.pickup_lat, r.pickup_lng]) : null;
  const C = 2 * Math.PI * 26;
  return (
    <div className="sheet offer-sheet" role="alertdialog" aria-label="Nouvelle demande de course">
      <div className="offer-head">
        <svg viewBox="0 0 60 60" className="ring"><circle cx="30" cy="30" r="26" className="bg" /><circle cx="30" cy="30" r="26" className="fg" strokeDasharray={C} strokeDashoffset={C * (1 - left / OFFER_S)} /><text x="30" y="36">{Math.max(0, left)}</text></svg>
        <div><small>{MODE_LABEL[r.mode] ?? 'Course'}{r.scheduled_at ? ` · réservée pour ${time(r.scheduled_at)}` : ''}</small>
          <b className="offer-amt">{money(r.quoted_amount, r.currency_code)}</b>
          <small>{r.passenger_score ? `★ ${r.passenger_score} · ` : ''}{num(r.distance_km)} km{toPick != null ? ` · client à ${toPick < 1 ? Math.round(toPick * 1000) + ' m' : num(toPick) + ' km'}` : ''}</small></div>
      </div>
      <ol className="route"><li><i className="g" />{r.pickup_label}</li><li><i className="r" />{r.dropoff_label}</li></ol>
      {(r.fare_breakdown?.tolls ?? []).length > 0 && <small className="muted">Péage inclus {money(r.fare_breakdown.toll_total, r.currency_code)} (reversé à vous)</small>}
      {r.flight_number && <small className="muted">✈ Vol {r.flight_number}</small>}
      <button className="big-btn" onClick={onAccept}>Accepter</button>
      <button className="btn ghost" onClick={() => onDecline(false)}>Refuser</button>
    </div>
  );
}

const STEP: Record<string, string> = { accepted: 'En route vers le client', arrived: 'Le client vous rejoint', in_progress: 'Course en cours' };

function RideSheet({ r, a, reload }: { r: any; a: any; reload: () => void }) {
  const { api } = useApp();
  const act = useAction();
  const step = async (s: string, msg: string) => { await act(() => api.rpc('advance_ride', { p_ride: r.id, p_status: s }), msg); reload(); };
  // le bloc TPE reste affiché après l'encaissement pour montrer « Paiement accepté »
  const [keepTpe] = useState(!r.payment_id);
  const toDrop = r.status === 'in_progress';
  const [lat, lng] = toDrop ? [r.dropoff_lat, r.dropoff_lng] : [r.pickup_lat, r.pickup_lng];
  const cancel = async () => { if (confirm('Annuler la course ? Le client sera prévenu.')) step('cancelled', 'Course annulée'); };
  return (
    <div className="sheet ride-sheet">
      <div className="ride-head"><div><small>{STEP[r.status] ?? r.status}</small><b>{r.passenger_name ?? 'Client'}{r.passenger_score ? <span className="score"> ★ {r.passenger_score}</span> : null}</b></div>
        {r.passenger_phone && <a className="round-btn" href={'tel:' + r.passenger_phone} aria-label="Appeler le client">📞</a>}
        {r.passenger_phone && <a className="round-btn" href={'sms:' + r.passenger_phone} aria-label="Écrire au client">💬</a>}</div>
      <ol className="route"><li className={toDrop ? 'done' : ''}><i className="g" />{r.pickup_label}</li><li><i className="r" />{r.dropoff_label}</li></ol>
      <div className="nav-row">
        <a className="btn" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`}>Google Maps</a>
        <a className="btn" target="_blank" rel="noreferrer" href={`https://waze.com/ul?ll=${lat},${lng}&navigate=yes`}>Waze</a>
        <a className="btn" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/directions?route=${r.pickup_lat},${r.pickup_lng};${r.dropoff_lat},${r.dropoff_lng}`}>Plan</a>
      </div>
      <p className="muted"><small>{num(r.distance_km)} km · {money(r.quoted_amount, r.currency_code)}
        {(r.fare_breakdown?.tolls ?? []).length > 0 && <> · péage {money(r.fare_breakdown.toll_total, r.currency_code)}</>}
        {Number(r.fare_breakdown?.airport_fee) > 0 && <> · supplément aéroport</>}{r.paid_on_account ? ' · facturée au partenaire' : ''}</small></p>
      {r.flight_number && <div className={'flight ' + (r.flight_status ?? '')}>
        <b>✈ Vol {r.flight_number} · {({ scheduled: 'prévu', en_route: 'en vol', landed: 'atterri', delayed: 'retardé', cancelled: 'annulé' } as any)[r.flight_status] ?? 'suivi'}</b>
        {r.pickup_at && <small>Prise en charge conseillée : {time(r.pickup_at)}{r.flight_eta ? ` (arrivée ${time(r.flight_eta)})` : ''}</small>}
        {r.driver_notice && <small>{r.driver_notice}</small>}
        {api.mode === 'demo' && r.flight_status !== 'landed' && <button className="btn sm" onClick={async () => {
          await act(() => api.rpc('set_flight_status', { p_ride: r.id, p_status: 'landed', p_eta: new Date().toISOString() }), 'Avis reçu : le vol a atterri'); reload(); }}>Démo : simuler l’atterrissage</button>}
      </div>}
      {r.status === 'accepted' && <button className="big-btn" onClick={() => step('arrived', 'Client prévenu de votre arrivée')}>Je suis arrivé</button>}
      {r.status === 'arrived' && <button className="big-btn" onClick={() => step('in_progress', 'Course démarrée')}>Démarrer la course</button>}
      {r.status === 'in_progress' && <button className="big-btn" onClick={() => step('completed', 'Course terminée')}>Terminer la course</button>}
      {keepTpe && !r.paid_on_account && a.tpe_id && <TpeSale a={a} purpose="ride" ride={r} label="Encaisser (TPE Corail Pay)" />}
      {r.status !== 'in_progress' && <button className="btn ghost" onClick={cancel}>Annuler la course</button>}
    </div>
  );
}

function Stars({ v, set }: { v: number; set: (n: number) => void }) {
  return <div className="stars">{[1, 2, 3, 4, 5].map((n) => <button key={n} className={n <= v ? 'on' : ''} onClick={() => set(n)} aria-label={n + ' étoile(s)'}>★</button>)}</div>;
}

function RatePassenger({ r, onDone }: { r: any; onDone: () => void }) {
  const { api } = useApp();
  const act = useAction();
  const [v, setV] = useState(5);
  return (
    <div className="overlay"><div className="sheet rate">
      <small className="muted">Course terminée · {money(Number(r.quoted_amount), r.currency_code)}</small>
      <b>Comment s’est passée la course avec {r.passenger_name ?? 'votre client'} ?</b>
      <Stars v={v} set={setV} />
      <button className="big-btn" onClick={async () => { await act(() => api.rpc('rate_passenger', { p_ride: r.id, p_stars: v }), 'Merci pour votre note'); onDone(); }}>Envoyer</button>
      <button className="btn ghost" onClick={onDone}>Plus tard</button>
    </div></div>
  );
}

// Numéros d'urgence du pays (déduit de la devise de la ville)
const EMERGENCY: Record<string, [string, string][]> = {
  XAF: [['Police', '117'], ['Pompiers', '118']],
  XOF: [['Police secours', '111'], ['Pompiers', '180'], ['SAMU', '185']],
  USD: [['Urgences', '911']],
};

function Sos({ ride, here, onClose }: { ride?: any; here: [number, number] | null; onClose: () => void }) {
  const { api } = useApp();
  const act = useAction();
  const nums = EMERGENCY[currentCurrency() ?? 'XAF'] ?? EMERGENCY.XAF;
  const [sent, setSent] = useState(false);
  const [acc, setAcc] = useState(false);
  return (
    <div className="overlay" onClick={onClose}><div className="sheet sos" onClick={(e) => e.stopPropagation()}>
      <b>Sécurité</b>
      <button className="big-btn danger" disabled={sent} onClick={async () => {
        if (await act(() => api.rpc('raise_safety_alert', { p_kind: 'sos', p_lat: here?.[0] ?? null, p_lng: here?.[1] ?? null, p_note: null, p_ride: ride?.id ?? null }), 'Alerte envoyée à la régulation avec votre position')) setSent(true); }}>
        {sent ? '✓ Régulation alertée' : 'Alerter la régulation'}</button>
      <div className="nav-row">{nums.map(([l, n]) => <a key={n} className="btn" href={'tel:' + n}>{l} · {n}</a>)}</div>
      <button className="btn" onClick={() => setAcc(true)}>Déclarer un accident</button>
      {acc && <AccidentForm ride={ride} here={here} onDone={onClose} />}
      <button className="btn" onClick={async () => { await act(() => api.rpc('raise_safety_alert', { p_kind: 'incident', p_lat: here?.[0] ?? null, p_lng: here?.[1] ?? null, p_note: 'Signalé depuis l’app chauffeur', p_ride: ride?.id ?? null }), 'Incident signalé'); onClose(); }}>Signaler un incident</button>
      {ride && <small className="muted">Course en cours : {ride.pickup_label} → {ride.dropoff_label}</small>}
      <button className="btn ghost" onClick={onClose}>Fermer</button>
    </div></div>
  );
}

// Gains des 7 derniers jours, en barres
function WeekChart() {
  const { uid } = useApp();
  const earn = useQuery((a) => a.select('driver_earnings', { eq: { driver_id: uid! }, gte: { earned_at: new Date(Date.now() - 7 * 864e5).toISOString() } }), [uid], ['driver_earnings']).data ?? [];
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - 6 + i); return d; });
  const vals = days.map((d) => earn.filter((e) => new Date(e.earned_at).toDateString() === d.toDateString()).reduce((t, e) => t + Number(e.net), 0));
  const max = Math.max(1, ...vals);
  return (
    <section className="card week"><h2>Cette semaine</h2>
      <div className="bars">{days.map((d, i) => <div key={i} className="bar" title={money(vals[i])}>
        <span style={{ height: (vals[i] / max * 100) + '%' }} /><small>{d.toLocaleDateString('fr-FR', { weekday: 'narrow' })}</small></div>)}</div>
      <p className="muted"><small>Total 7 jours : <b>{money(vals.reduce((a, b) => a + b, 0))}</b></small></p>
    </section>
  );
}

function History({ rows }: { rows: any[] }) {
  const { uid } = useApp();
  const done = useQuery((x) => x.select('v_rides', { eq: { driver_id: uid! }, order: 'requested_at', desc: true, limit: 40 }), [uid], ['ride_requests']).data ?? [];
  return (
    <>
      <h1>Mes courses</h1>
      {!done.length && !rows.length && <div className="empty">Aucune course pour l’instant.</div>}
      {done.map((r) => <div key={r.id} className="hist">
        <div><b>{r.pickup_label} → {r.dropoff_label}</b><small>{new Date(r.requested_at).toLocaleDateString('fr-FR')} {time(r.requested_at)} · {num(r.distance_km)} km
          {r.driver_rating ? ` · note reçue ★ ${r.driver_rating}` : ''}{Number(r.tip) > 0 ? ` · pourboire ${money(r.tip, r.currency_code)}` : ''}</small></div>
        <div className="hist-r"><b>{money(r.quoted_amount, r.currency_code)}</b><Badge v={r.status} /></div></div>)}
      {rows.filter((a) => a.vehicle_mode !== 'taxi' && a.vehicle_mode !== 'scooter').length > 0 && <><h2>Services du jour</h2>
        {rows.filter((a) => a.vehicle_mode !== 'taxi' && a.vehicle_mode !== 'scooter').map((a) => <div key={a.id} className="hist">
          <div><b>{a.line_code ?? MODE_LABEL[a.vehicle_mode]} · {a.line_name ?? 'Service'}</b><small>{time(a.starts_at)} – {time(a.ends_at)} · {a.fleet_number}</small></div><Badge v={a.status} /></div>)}</>}
    </>
  );
}

function Account({ me, mode, cityId }: { me: any; mode: string; cityId?: string }) {
  const { api, uid, profile } = useApp();
  const act = useAction();
  const st = useQuery((a) => a.select('v_driver_stats', { eq: { driver_id: uid! } }), [uid], ['ride_requests', 'ride_declines']).data?.[0];
  const prof = useQuery((a) => a.select('profiles', { eq: { id: uid! } }), [uid], ['profiles']);
  const p = prof.data?.[0];
  const city = useQuery((a) => cityId ? a.select('cities', { eq: { id: cityId } }) : Promise.resolve([]), [cityId]).data?.[0];
  const [pick, setPick] = useState<[number, number] | null>(null);
  const [label, setLabel] = useState('');
  const saveDest = async (clear?: boolean) => {
    if (await act(() => api.rpc('set_my_destination', clear ? { p_label: null, p_lat: null, p_lng: null } : { p_label: label || 'Ma destination', p_lat: pick![0], p_lng: pick![1] }),
      clear ? 'Mode destination désactivé' : 'Mode destination activé')) { setPick(null); setLabel(''); }
  };
  const toggle = async (k: 'notify_sms' | 'notify_email') => { await act(() => api.update('profiles', { id: uid! }, { [k]: !p?.[k] })); prof.reload(); };
  return (
    <>
      <DrvHead me={me} mode={mode} />
      <section className="card stats4">
        <div><small>Note</small><b>★ {st?.rating ?? me?.rating ?? '—'}</b></div>
        <div><small>Acceptation</small><b>{st?.acceptance_pct != null ? st.acceptance_pct + ' %' : '—'}</b></div>
        <div><small>Courses (7 j)</small><b>{st?.rides_week ?? 0}</b></div>
        <div><small>En ligne aujourd’hui</small><b>{st?.online_hours_today ?? 0} h</b></div>
      </section>
      <RiskCard />
      <section className="card"><h2>Mode destination</h2>
        {me?.dest_lat != null ? <><p>Vous ne recevez que les courses qui vous rapprochent de <b>{me.dest_label}</b>.</p>
          <button className="btn" onClick={() => saveDest(true)}>Désactiver</button></>
          : <><p className="muted"><small>Touchez la carte pour choisir où vous rentrez : seules les courses dans cette direction vous seront proposées.</small></p>
            <MapView center={pick ?? (city ? [city.lat, city.lng] : [-4.2634, 15.2429])} zoom={12} height={220} onPick={(la, ln) => setPick([la, ln])}
              points={pick ? [{ id: 'd', lat: pick[0], lng: pick[1], kind: 'pin', color: '#7a4fd0' }] : []} />
            {pick && <div className="row-inp"><input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Nom (ex. Maison)" aria-label="Nom de la destination" />
              <button className="btn primary" onClick={() => saveDest()}>Activer</button></div>}</>}
      </section>
      <section className="card"><h2>Notifications</h2>
        <label className="sw"><input type="checkbox" checked={!!p?.notify_sms} onChange={() => toggle('notify_sms')} /> SMS (atterrissage des vols, virements)</label>
        <label className="sw"><input type="checkbox" checked={!!p?.notify_email} onChange={() => toggle('notify_email')} /> E-mails</label>
      </section>
      <section className="card"><h2>Mon profil</h2>
        <p>{profile?.full_name}<br /><small className="muted">{p?.phone ?? ''} · {profile?.company_name}</small></p>
        <p className="muted"><small>Permis {me?.license_no ?? '—'}{me?.license_expiry ? ' · valable jusqu’au ' + new Date(me.license_expiry).toLocaleDateString('fr-FR') : ''}</small></p>
        <button className="btn" onClick={() => api.signOut()}>Se déconnecter</button>
      </section>
    </>
  );
}

const FREQ: Record<string, string> = { per_ride: 'À la course', weekly: 'Chaque semaine', monthly: 'Chaque mois' };
const FREQ_HELP: Record<string, string> = {
  per_ride: 'Viré sur votre compte Corail Pay après chaque course ou chaque service.',
  weekly: 'Viré chaque lundi pour la semaine écoulée.',
  monthly: 'Viré le 1er de chaque mois pour le mois écoulé.' };
const PO_STATUS: Record<string, string> = { pending: 'En cours d’envoi', sent: 'Viré', failed: 'Échec, sera renvoyé', on_hold: 'En attente de votre compte' };

// Gains et paiement du chauffeur (comme Lyft) : solde, choix du rythme de paiement, compte Corail Pay
function Earnings() {
  const { api, uid } = useApp();
  const act = useAction();
  const me = useQuery((a) => a.select('drivers', { eq: { id: uid! } }), [uid], ['drivers']);
  const earn = useQuery((a) => a.select('driver_earnings', { eq: { driver_id: uid! }, order: 'earned_at', desc: true, limit: 40 }), [uid], ['driver_earnings']);
  const pays = useQuery((a) => a.select('driver_payouts', { eq: { driver_id: uid! }, order: 'created_at', desc: true, limit: 10 }), [uid], ['driver_payouts']);
  const [acc, setAcc] = useState('');
  const d = me.data?.[0];
  if (!d) return null;
  const rows = earn.data ?? [];
  const since = (days: number) => Date.now() - days * 864e5;
  const sum = (f: (e: any) => boolean, k = 'net') => rows.filter(f).reduce((t, e) => t + Number(e[k]), 0);
  const unpaid = sum((e) => !e.payout_id);
  const reload = () => { me.reload(); earn.reload(); pays.reload(); };
  const iso = d.wallet_country ?? 'CG';
  return (
    <section className="earn-box">
      <h2>Mes gains</h2>
      <div className="card earn three">
        <div><small>Aujourd’hui</small><b>{money(sum((e) => new Date(e.earned_at).toDateString() === new Date().toDateString()))}</b></div>
        <div><small>7 derniers jours</small><b>{money(sum((e) => +new Date(e.earned_at) > since(7)))}</b></div>
        <div><small>À recevoir</small><b>{money(unpaid)}</b></div>
      </div>
      {sum(() => true, 'platform_fee') > 0 && <p className="muted"><small>Sur vos courses, la plateforme retient une commission (33 % en taxi) ; les péages vous sont reversés en totalité.</small></p>}

      <h3>Être payé</h3>
      <div className="seg drv-seg">{Object.keys(FREQ).map((f) => (
        <button key={f} className={d.payout_frequency === f ? 'on' : ''}
          onClick={async () => { await act(() => api.rpc('set_my_payout_frequency', { p_frequency: f }), 'Rythme de paiement : ' + FREQ[f].toLowerCase()); reload(); }}>{FREQ[f]}</button>))}</div>
      <p className="muted"><small>{FREQ_HELP[d.payout_frequency]}</small></p>

      <h3>Mon compte Corail Pay</h3>
      {d.wallet_status === 'active'
        ? <p className="wallet ok">✓ Paiements versés sur le compte <b>{d.corail_pay_account}</b></p>
        : <div className="wallet">
            <p>{d.wallet_status === 'requested'
              ? 'Ouverture de votre compte demandée. Terminez l’inscription sur Corail Pay, puis saisissez votre numéro de compte ici.'
              : 'Pour recevoir vos gains, reliez votre compte Corail Pay. Vous n’en avez pas ? Ouvrez-le en quelques minutes : il est créé dans votre pays.'}</p>
            <div className="row-inp"><input value={acc} onChange={(e) => setAcc(e.target.value)} placeholder={`${iso} 123 45 6789`} aria-label="Numéro de compte Corail Pay" autoCapitalize="characters" />
              <button className="btn primary" onClick={async () => { if (await act(() => api.rpc('link_my_corail_pay', { p_account: acc }), 'Compte Corail Pay relié')) { setAcc(''); reload(); } }}>Relier</button></div>
            {d.wallet_status !== 'requested' && <button className="btn" onClick={async () => {
              if (await act(() => api.rpc('request_my_corail_pay'), 'Demande envoyée : terminez l’inscription sur Corail Pay')) {
                window.open(`https://app.corail-pay.com/client/?inscription=chauffeur&pays=${iso}`, '_blank', 'noopener'); reload(); } }}>Ouvrir un compte Corail Pay</button>}
          </div>}

      {(pays.data ?? []).length > 0 && <><h3>Virements</h3>
        {(pays.data ?? []).map((p) => <div key={p.id} className="po-row"><span>{new Date(p.created_at).toLocaleDateString('fr-FR')} · {FREQ[p.frequency] ?? p.frequency}</span>
          <b>{money(p.amount, p.currency)}</b><small className={'po-' + p.status}>{PO_STATUS[p.status] ?? p.status}</small></div>)}</>}

      {rows.length > 0 && <><h3>Détail</h3>
        {rows.slice(0, 12).map((e) => <div key={e.id} className="po-row"><span>{e.kind === 'ride' ? '🚕' : '🚌'} {e.label}</span>
          <b>{money(e.net, e.currency)}</b><small>{Number(e.platform_fee) ? `brut ${money(e.gross, e.currency)} · commission ${money(e.platform_fee, e.currency)}` : time(e.earned_at)}</small></div>)}</>}
    </section>
  );
}

function Service({ a, onBack, reload }: { a: any; onBack: () => void; reload: () => void }) {
  const { api } = useApp();
  const act = useAction();
  useGps(a);
  const end = async () => { if (confirm('Terminer le service ?') && await act(() => api.rpc('end_assignment', { p_assignment: a.id }), 'Service terminé')) onBack(); };
  return (
    <main className="drv-body">
      <div className="row between"><button className="btn sm" onClick={onBack}>← Services</button>
        <span className="muted">{a.fleet_number} · {a.passengers} voyageurs</span></div>
      {a.vehicle_mode === 'navette' || !a.line_id ? <Shuttle a={a} reload={reload} />
        : <LineRun a={a} reload={reload} />}
      {a.status === 'in_progress' && a.tpe_id && a.vehicle_mode !== 'taxi' && <TpeSale a={a} purpose="ticket" label="Vendre un ticket (TPE Corail Pay)" />}
      {a.status === 'in_progress' && <button className="big-btn danger" onClick={end}>Terminer le service</button>}
    </main>
  );
}

// Position GPS envoyée à la salle de contrôle toutes les 15 s
function useGps(a: any) {
  const { api } = useApp();
  useEffect(() => {
    if (!a || a.status !== 'in_progress' || !navigator.geolocation) return;
    let last = 0;
    const id = navigator.geolocation.watchPosition((p) => {
      if (Date.now() - last < 15000) return; last = Date.now();
      api.rpc('report_position', { p_vehicle: a.vehicle_id, p_lat: p.coords.latitude, p_lng: p.coords.longitude, p_battery: null }).catch(() => {});
    }, () => {}, { enableHighAccuracy: true });
    return () => navigator.geolocation.clearWatch(id);
  }, [a?.id, a?.status]);
}

function Validator({ a, onDone }: { a: any; onDone?: () => void }) {
  const { api } = useApp();
  const [res, setRes] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);
  const check = async (code: string) => {
    setBusy(true);
    let r: any;
    try { r = await api.rpc('validate_any', { p_code: code, p_assignment: a.id, p_stop: a._stop ?? null }); if (r.ok) onDone?.(); }
    catch (e: any) { r = { ok: false, message: e.message }; }
    setRes(r); setBusy(false);
    navigator.vibrate?.(r.ok ? 60 : [80, 60, 80]);
  };
  useEffect(() => { if (!res) return; const t = setTimeout(() => setRes(null), 5000); return () => clearTimeout(t); }, [res]);
  return (
    <section className="card validator">
      <h2>Validation des Go Pass</h2>
      {res && <div className={'verdict ' + (res.ok ? 'ok' : 'ko')} role="status">
        <b>{res.ok ? '✓' : '✕'} {res.message}</b>
        {res.window_ends_at && <span>Correspondances jusqu’à {time(res.window_ends_at)}</span>}
        {res.valid_until && <span>Valable jusqu’au {new Date(res.valid_until).toLocaleDateString('fr-FR')}</span>}
      </div>}
      <Scanner onCode={check} busy={busy} />
    </section>
  );
}

// Bus, tram, train : la ligne arrêt par arrêt
function LineRun({ a, reload }: { a: any; reload: () => void }) {
  const { api } = useApp();
  const stops = useQuery((x) => x.select('v_line_stops', { eq: { line_id: a.line_id }, order: 'seq' }), [a.line_id]).data ?? [];
  const [i, setI] = useState(0);
  const [dir, setDir] = useState(1);
  const cur = stops[i];
  const next = () => {
    let n = i + dir, d = dir;
    if (n < 0 || n >= stops.length) { d = -dir; n = i + d; setDir(d); }
    setI(n);
    const s = stops[n];
    if (s) api.rpc('report_position', { p_vehicle: a.vehicle_id, p_lat: s.lat, p_lng: s.lng, p_battery: null }).catch(() => {});
  };
  const term = dir > 0 ? stops.at(-1) : stops[0];
  return (
    <>
      <section className="card now">
        <span className="pill" style={{ background: a.line_color }}>{a.line_code}</span>
        <div><small>Direction</small><b>{term?.stop_name ?? '…'}</b></div>
      </section>
      <section className="card">
        <ol className="stoplist">{stops.map((s, k) => (
          <li key={s.seq} className={k === i ? 'here' : (dir > 0 ? k < i : k > i) ? 'done' : ''}>
            <span className="tick" style={{ borderColor: a.line_color }} /><b>{s.stop_name}</b>
            <small>{Number(s.km).toFixed(1)} km</small></li>))}
        </ol>
        <button className="big-btn" onClick={next} disabled={!stops.length}>Arrêt suivant ›</button>
      </section>
      <Validator a={{ ...a, _stop: cur?.stop_id }} onDone={reload} />
    </>
  );
}

// Navette fluviale : départs, embarquement, jauge
function Shuttle({ a, reload }: { a: any; reload: () => void }) {
  const [onboard, setOnboard] = useState(0);
  const [leg, setLeg] = useState<'quai' | 'navigation'>('quai');
  const cap = a.capacity ?? 40;
  const deps = Array.from({ length: 6 }, (_, k) => { const d = new Date(); d.setMinutes(Math.ceil(d.getMinutes() / 30) * 30 + k * 30, 0, 0); return d; });
  return (
    <>
      <section className="card now"><span className="pill" style={{ background: a.vehicle_mode === 'navette' ? '#d4a017' : '#c2571a' }}>{a.vehicle_mode === 'navette' ? '⛴' : a.vehicle_mode === 'train' ? '🚆' : '🚌'}</span>
        <div><small>{leg === 'quai' ? 'Embarquement en cours' : 'En route'}</small><b>{a.vehicle_mode === 'navette' ? 'Embarcadère' : 'Contrôle des billets à bord'}</b></div></section>
      <section className="card">
        <h2>À bord</h2>
        <div className="gauge"><div style={{ width: Math.min(100, onboard / cap * 100) + '%' }} /></div>
        <p className="muted">{onboard} / {cap} places</p>
        <div className="row">
          {leg === 'quai' ? <button className="big-btn" onClick={() => setLeg('navigation')}>Départ du quai</button>
            : <button className="big-btn" onClick={() => { setLeg('quai'); setOnboard(0); }}>Arrivée · débarquement</button>}
        </div>
        {a.vehicle_mode === 'navette' && <><h2 style={{ marginTop: 16 }}>Prochains départs</h2>
        <div className="chips">{deps.map((d) => <span key={+d} className="chip">{time(d.toISOString())}</span>)}</div></>}
      </section>
      {leg === 'quai' && <Validator a={a} onDone={() => { setOnboard((n) => n + 1); reload(); }} />}
    </>
  );
}

// Encaissement sur le TPE Corail Pay du véhicule (ticket papier ou course)
// Démo : QR de paiement Corail Pay (compte de test Ride Mobility Congo · CG 977 62 9385)
function DemoQr({ paymentId }: { paymentId: string }) {
  const { api } = useApp();
  const [s, setS] = useState<{ url: string; session: string; img: string } | null>(null);
  const [err, setErr] = useState('');
  const open = async () => {
    setErr('');
    const r = await api.checkout(paymentId).catch((e) => ({ error: e.message } as any));
    if (r?.external && r.url && r.session) setS({ url: r.url, session: r.session, img: await QRCode.toDataURL(r.url, { margin: 1, width: 220 }) });
    else setErr('Corail Pay de test injoignable : utilisez la simulation.');
  };
  useEffect(() => {
    if (!s || !api.paymentStatus) return;
    let stop = false;
    const tick = async () => {
      const st = await api.paymentStatus!(s.session).catch(() => 'unknown');
      if (stop) return;
      if (st === 'paid') await api.simulatePayment!(paymentId, true); else setTimeout(tick, 4000);
    };
    const t = setTimeout(tick, 4000);
    return () => { stop = true; clearTimeout(t); };
  }, [s?.session]);
  if (!s) return <><button className="btn" onClick={open}>Afficher le QR Corail Pay</button>{err && <small>{err}</small>}</>;
  return <div style={{ textAlign: 'center' }}><img src={s.img} alt="QR de paiement Corail Pay" style={{ background: '#fff', padding: 6, borderRadius: 8 }} />
    <small style={{ display: 'block' }}>Le client scanne et paie sur Corail Pay (compte de test). <a href={s.url} target="_blank" rel="noopener">Ouvrir</a></small></div>;
}

function TpeSale({ a, purpose, ride, label }: { a: any; purpose: 'ticket' | 'ride'; ride?: any; label: string }) {
  const { api } = useApp();
  const act = useAction();
  const [pay, setPay] = useState<any | null>(null);
  const [ticket, setTicket] = useState<any | null>(null);
  useEffect(() => {
    if (!pay || pay.status !== 'pending') return;
    const t = setInterval(async () => {
      const p = (await api.select('payments', { eq: { id: pay.id } }))[0];
      if (p && p.status !== 'pending') { setPay(p); if (p.status === 'succeeded' && purpose === 'ticket') setTicket(await api.rpc('payment_ticket', { p_payment: p.id })); }
    }, 2500);
    return () => clearInterval(t);
  }, [pay?.id, pay?.status]);
  const start = async () => { setTicket(null); const p = await act(() => api.rpc('create_terminal_payment', { p_assignment: a.id, p_purpose: purpose, p_amount: null, p_ride: ride?.id ?? null })); if (p) setPay(p); };
  return (
    <section className="card">
      {!pay || pay.status !== 'pending' ? <button className="big-btn navy" onClick={start}>💳 {label}</button> : (
        <div className="verdict ok" style={{ background: '#274a72' }}><b>Présentez le TPE au client · {money(pay.amount, pay.currency)}</b>
          <span>Carte, mobile money ou QR Corail Pay sur le terminal</span>
          {api.mode === 'demo' && <DemoQr paymentId={pay.id} />}
          {api.mode === 'demo' && <button className="btn" onClick={() => act(() => api.simulatePayment!(pay.id, true))}>Simuler le paiement sur le TPE</button>}</div>)}
      {pay?.status === 'succeeded' && <div className="verdict ok"><b>✓ Paiement accepté</b>{ticket?.code && <span>Ticket à remettre : <b style={{ fontSize: 22 }}>{ticket.code}</b> · correspondances {ticket.window_min} min</span>}</div>}
      {pay?.status === 'failed' && <div className="verdict ko"><b>✕ Paiement refusé</b></div>}
    </section>
  );
}

// Déclaration d'accident (photos, tiers, procès-verbal) : la régulation est alertée et la fiche part à l'assureur
function AccidentForm({ ride, here, onDone }: { ride?: any; here: [number, number] | null; onDone: () => void }) {
  const { api } = useApp();
  const act = useAction();
  const [f, setF] = useState<any>({ severity: 'material', at_fault: 'unknown', injuries: 0, photos: [] as string[] });
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="acc-form">
      <label className="field">Gravité<select value={f.severity} onChange={set('severity')}>{Object.entries(SEVERITY_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="field">Ce qui s’est passé<textarea rows={3} value={f.description ?? ''} onChange={set('description')} placeholder="Lieu, circonstances, dégâts" /></label>
      <label className="field">Autre véhicule ou personne impliquée<input value={f.third ?? ''} onChange={set('third')} placeholder="Immatriculation, nom, assurance" /></label>
      <div className="row-inp"><label className="field">Blessés<input type="number" min={0} value={f.injuries} onChange={set('injuries')} /></label>
        <label className="field">N° de procès-verbal<input value={f.police ?? ''} onChange={set('police')} /></label></div>
      <label className="field">Responsabilité (selon vous)<select value={f.at_fault} onChange={set('at_fault')}>
        <option value="unknown">Je ne sais pas</option><option value="third_party">L’autre partie</option><option value="shared">Partagée</option><option value="driver">Moi</option></select></label>
      {[0, 1, 2].map((i) => <DocField key={i} label={'Photo ' + (i + 1)} value={f.photos[i]} accept="image/*" bucket="driver-docs"
        onChange={(r) => { const p = [...f.photos]; p[i] = r; setF({ ...f, photos: p }); }} />)}
      <button className="big-btn danger" disabled={!f.description} onClick={async () => {
        if (await act(() => api.rpc('report_accident', { p_severity: f.severity, p_description: f.description, p_lat: here?.[0] ?? null, p_lng: here?.[1] ?? null,
          p_third_party: f.third || null, p_police: f.police || null, p_injuries: Number(f.injuries) || 0, p_photos: f.photos.filter(Boolean), p_ride: ride?.id ?? null, p_at_fault: f.at_fault }),
          'Accident déclaré : la régulation est prévenue')) onDone();
      }}>Envoyer la déclaration</button>
      <small className="muted">En cas de blessé, appelez d’abord les secours.</small>
    </div>
  );
}

// Indice de sécurité du chauffeur (profil de risque) avec ce qui le fait baisser
const FACTOR_L: Record<string, string> = { accidents: 'Accidents (12 mois)', incidents: 'Incidents signalés', note: 'Note des voyageurs', annulations: 'Courses annulées', acceptation: 'Demandes refusées', permis: 'Validité du permis', experience: 'Bonus d’expérience' };
function RiskCard() {
  const { uid } = useApp();
  const r = useQuery((a) => a.select('v_driver_risk', { eq: { driver_id: uid! } }), [uid], ['accidents', 'ride_requests']).data?.[0];
  if (!r) return null;
  const f = Object.entries(r.factors ?? {}).filter(([k, v]) => Number(v) > 0 && k !== 'experience');
  return (
    <section className="card risk">
      <h2>Indice de sécurité</h2>
      <div className="risk-h"><span className={'grade grade-' + r.risk_grade}>{r.risk_grade}</span>
        <div><b>{r.risk_score} / 100 · {RISK_LABEL[r.risk_grade]}</b><small>{r.is_new ? 'Nouveau chauffeur : l’indice s’affinera avec vos premières courses.' : `${r.rides_total} courses · ${r.accidents_12m} accident(s) sur 12 mois`}</small></div></div>
      {f.length > 0 ? <ul className="risk-f">{f.map(([k, v]) => <li key={k}>{FACTOR_L[k] ?? k} <b>−{String(v)}</b></li>)}</ul>
        : <p className="muted"><small>Aucun point retiré. Continuez ainsi !</small></p>}
      <small className="muted">L’indice tient compte des accidents, des incidents, de la note des voyageurs, des annulations et de la validité du permis. Il est partagé avec votre compagnie et l’assureur de la flotte.</small>
    </section>
  );
}

// Inscription d'un nouveau chauffeur, comme sur Lyft : profil, permis, véhicule, pièces, vérification
const STEPS = ['Compagnie', 'Identité', 'Permis', 'Véhicule', 'Pièces', 'Envoi'];
function Enroll() {
  const { api, uid, profile } = useApp();
  const act = useAction();
  const q = useQuery((a) => a.select('driver_applications', { eq: { user_id: uid! } }), [uid], ['driver_applications']);
  const app = q.data?.[0];
  const [step, setStep] = useState(0);
  const [f, setF] = useState<any>(null);
  const cities = useQuery((a) => a.select('cities', { eq: { status: 'active' }, order: 'name' }), []).data ?? [];
  const cur = f ?? app ?? { full_name: profile?.full_name ?? '', phone: profile?.phone ?? '', city_id: profile?.city_id ?? '', modes: ['taxi'], vehicle_source: 'company', docs: {} };
  const ops = (useQuery((a) => cur.city_id ? a.rpc('list_operators', { p_city: cur.city_id }, { set: true }) : Promise.resolve([]), [cur.city_id]).data ?? []) as any[];
  const up = (patch: any) => setF({ ...cur, ...patch });
  const set = (k: string) => (e: any) => up({ [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const doc = (k: string) => (r: string) => up({ docs: { ...(cur.docs ?? {}), [k]: r } });
  const FIELDS = ['company_id', 'city_id', 'modes', 'full_name', 'phone', 'birth_date', 'license_no', 'license_category', 'license_expiry', 'years_driving',
    'vehicle_source', 'vehicle_plate', 'vehicle_model', 'vehicle_year', 'insurer', 'insurance_policy', 'insurance_expiry', 'docs', 'consent_background', 'consent_terms'];
  const save = async () => {
    const row: any = Object.fromEntries(FIELDS.map((k) => [k, cur[k] === '' || cur[k] === undefined ? null : cur[k]]).filter(([k, v]) => v !== null || app?.[k as string] != null));
    row.consent_background = !!cur.consent_background; row.consent_terms = !!cur.consent_terms; row.docs = cur.docs ?? {};
    if (row.years_driving != null) row.years_driving = Number(row.years_driving); if (row.vehicle_year != null) row.vehicle_year = Number(row.vehicle_year);
    if (app) await api.update('driver_applications', { id: app.id }, row); else await api.insert('driver_applications', { ...row, user_id: uid, status: 'draft' });
    setF(null); q.reload();
    return true;
  };
  const next = async () => { if (await act(save)) setStep((s) => Math.min(STEPS.length - 1, s + 1)); };
  if (q.loading) return <div className="pad muted">Chargement…</div>;
  if (app && ['submitted', 'approved', 'rejected'].includes(app.status)) return (
    <div className="drv"><main className="drv-body enroll">
      <img src={new URL('../shared/assets/ride-icon.png', import.meta.url).href} alt="" style={{ height: 44 }} />
      <h1>{app.status === 'approved' ? 'Bienvenue chez RIDE !' : app.status === 'rejected' ? 'Candidature non retenue' : 'Dossier en vérification'}</h1>
      <ol className="timeline">
        <li className="done">Dossier envoyé{app.submitted_at ? ' le ' + new Date(app.submitted_at).toLocaleDateString('fr-FR') : ''}</li>
        <li className={app.status === 'submitted' ? 'now' : 'done'}>Vérification du permis, des pièces et des antécédents</li>
        <li className={app.status === 'approved' ? 'done' : ''}>Validation par la compagnie et activation du compte</li>
      </ol>
      <p className="muted">{app.status === 'approved' ? 'Votre compte chauffeur est actif. Rechargez l’app pour prendre votre premier service.' : app.status === 'rejected' ? (app.review_note ?? 'La compagnie n’a pas retenu votre candidature.') : 'La compagnie vous répond en général sous 48 heures. Vous recevrez un SMS.'}</p>
      {app.status === 'approved' && <button className="big-btn" onClick={() => location.reload()}>Ouvrir l’app chauffeur</button>}
      <button className="btn ghost" onClick={() => api.signOut()}>Se déconnecter</button>
    </main></div>);
  return (
    <div className="drv"><main className="drv-body enroll">
      <div className="row-h"><h1>Devenir chauffeur RIDE</h1><button className="btn sm" onClick={() => api.signOut()}>Quitter</button></div>
      {app?.status === 'needs_info' && <p className="notice warn">La compagnie demande un complément : {app.review_note}</p>}
      <div className="steps" aria-label={`Étape ${step + 1} sur ${STEPS.length}`}>{STEPS.map((s, i) => <button key={s} className={i === step ? 'on' : i < step ? 'done' : ''} onClick={() => setStep(i)}>{s}</button>)}</div>
      {step === 0 && <section className="card">
        <label className="field">Ville<select value={cur.city_id ?? ''} onChange={set('city_id')}><option value="">Choisir…</option>{cities.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label className="field">Compagnie<select value={cur.company_id ?? ''} onChange={set('company_id')}><option value="">Choisir…</option>{ops.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
        <label className="field">Je veux conduire<select value={cur.modes?.[0] ?? 'taxi'} onChange={(e) => up({ modes: [e.target.value] })}>
          {['taxi', 'scooter', 'bus', 'navette', 'autocar'].map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}</select></label>
      </section>}
      {step === 1 && <section className="card">
        <label className="field">Nom complet (comme sur la pièce d’identité)<input value={cur.full_name ?? ''} onChange={set('full_name')} /></label>
        <label className="field">Téléphone<input type="tel" value={cur.phone ?? ''} onChange={set('phone')} /></label>
        <label className="field">Date de naissance (21 ans minimum)<input type="date" value={cur.birth_date ?? ''} onChange={set('birth_date')} /></label>
      </section>}
      {step === 2 && <section className="card">
        <label className="field">N° de permis<input value={cur.license_no ?? ''} onChange={set('license_no')} /></label>
        <div className="row-inp"><label className="field">Catégorie<input value={cur.license_category ?? ''} onChange={set('license_category')} placeholder="B, D…" /></label>
          <label className="field">Années de conduite<input type="number" value={cur.years_driving ?? ''} onChange={set('years_driving')} /></label></div>
        <label className="field">Valable jusqu’au<input type="date" value={cur.license_expiry ?? ''} onChange={set('license_expiry')} /></label>
        <DocField label="Permis · recto" value={cur.docs?.license_front} onChange={doc('license_front')} accept="image/*" />
        <DocField label="Permis · verso" value={cur.docs?.license_back} onChange={doc('license_back')} accept="image/*" />
      </section>}
      {step === 3 && <section className="card">
        <label className="field">Véhicule<select value={cur.vehicle_source} onChange={set('vehicle_source')}>
          <option value="company">Je conduirai un véhicule de la compagnie</option><option value="fleet_owner">Je conduirai le véhicule d’un propriétaire</option><option value="own">J’ai mon propre véhicule</option></select></label>
        {cur.vehicle_source === 'own' && <>
          <div className="row-inp"><label className="field">Immatriculation<input value={cur.vehicle_plate ?? ''} onChange={set('vehicle_plate')} /></label>
            <label className="field">Année<input type="number" value={cur.vehicle_year ?? ''} onChange={set('vehicle_year')} /></label></div>
          <label className="field">Marque et modèle<input value={cur.vehicle_model ?? ''} onChange={set('vehicle_model')} /></label>
          <DocField label="Carte grise" value={cur.docs?.registration} onChange={doc('registration')} />
          <div className="row-inp"><label className="field">Assureur<input value={cur.insurer ?? ''} onChange={set('insurer')} /></label>
            <label className="field">N° de police<input value={cur.insurance_policy ?? ''} onChange={set('insurance_policy')} /></label></div>
          <label className="field">Assurance valable jusqu’au<input type="date" value={cur.insurance_expiry ?? ''} onChange={set('insurance_expiry')} /></label>
          <DocField label="Attestation d’assurance" value={cur.docs?.insurance} onChange={doc('insurance')} />
        </>}
      </section>}
      {step === 4 && <section className="card">
        <DocField label="Pièce d’identité" value={cur.docs?.id_card} onChange={doc('id_card')} accept="image/*" />
        <DocField label="Photo de profil (visage bien visible)" value={cur.docs?.selfie} onChange={doc('selfie')} accept="image/*" hint="Elle sera montrée aux voyageurs" />
        <DocField label="Casier judiciaire (facultatif)" value={cur.docs?.record} onChange={doc('record')} />
      </section>}
      {step === 5 && <section className="card">
        <label className="sw"><input type="checkbox" checked={!!cur.consent_background} onChange={set('consent_background')} /> J’accepte la vérification de mon permis, de mes pièces et de mes antécédents.</label>
        <label className="sw"><input type="checkbox" checked={!!cur.consent_terms} onChange={set('consent_terms')} /> J’accepte les conditions des chauffeurs partenaires et la charte de sécurité.</label>
        <button className="big-btn" onClick={async () => { if (!(await act(save))) return; if (await act(() => api.rpc('submit_driver_application'), 'Dossier envoyé à la compagnie')) q.reload(); }}>Envoyer mon dossier</button>
      </section>}
      {step < 5 && <button className="big-btn" onClick={next}>Continuer</button>}
      <small className="muted">Vos informations sont enregistrées à chaque étape : vous pouvez reprendre plus tard.</small>
    </main></div>
  );
}

createRoot(document.getElementById('root')!).render(
  <AppRoot roles={['driver', 'passenger']} appName="RIDE Chauffeur" theme="dark"><App /></AppRoot>,
);
