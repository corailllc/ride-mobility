import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { createRoot } from 'react-dom/client';
import '../shared/ui.css';
import './driver.css';
import { AppRoot, useApp, useQuery, useAction, Badge } from '../shared/ui';
import { Scanner } from '../shared/scanner';
import { MapView } from '../shared/map';
import { DRIVER_JOB, MODE_LABEL, money, time, setMoneyCurrency } from '../shared/labels';

function App() {
  const { api, uid, profile } = useApp();
  const me = useQuery((a) => a.select('drivers', { eq: { id: uid! } }), [uid]).data?.[0];
  const since = new Date(); since.setHours(0, 0, 0, 0);
  const asg = useQuery((a) => a.select('v_assignments', { eq: { driver_id: uid! }, gte: { ends_at: since.toISOString() }, order: 'starts_at' }), [uid], ['assignments']);
  const [openId, setOpenId] = useState<string | null>(null);
  const live = (asg.data ?? []).find((a) => a.status === 'in_progress');
  // « ← Services » ramène à la liste (et aux gains) même pendant un service en cours
  const current = openId === 'list' ? undefined : (asg.data ?? []).find((a) => a.id === (openId ?? live?.id));
  const mode = current?.vehicle_mode ?? me?.modes?.[0] ?? 'bus';
  // Devise de la ville du véhicule (FCFA au Congo et en Côte d'Ivoire, dollar dans la région DMV)
  const cityId = current?.city_id ?? asg.data?.[0]?.city_id;
  const cur = useQuery((a) => cityId ? a.rpc('city_currency', { p_city: cityId }) : Promise.resolve(null), [cityId]).data as any;
  setMoneyCurrency(typeof cur === 'string' ? cur : null);

  return (
    <div className={'drv mode-' + mode}>
      <header className="drv-top">
        <img src={new URL('../shared/assets/ride-icon.png', import.meta.url).href} alt="" />
        <div><b>{DRIVER_JOB[mode]}{me?.call_sign ? ' · ' + me.call_sign : ''}</b><small>{profile?.full_name} · {profile?.company_name}</small></div>
        <button className="link light" onClick={() => api.signOut()}>Quitter</button>
      </header>
      {!current ? <Services rows={asg.data} onOpen={setOpenId} reload={asg.reload} />
        : <Service a={current} onBack={() => { setOpenId('list'); asg.reload(); }} reload={asg.reload} />}
    </div>
  );
}

function Services({ rows, onOpen, reload }: { rows: any[] | null; onOpen: (id: string) => void; reload: () => void }) {
  const { api } = useApp();
  const act = useAction();
  const start = async (a: any) => { if (await act(() => api.rpc('start_assignment', { p_assignment: a.id }), 'Service démarré')) { reload(); onOpen(a.id); } };
  return (
    <main className="drv-body">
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
      <Earnings />
    </main>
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
      {a.vehicle_mode === 'taxi' || a.vehicle_mode === 'scooter' ? <Taxi a={a} />
        : a.vehicle_mode === 'navette' || !a.line_id ? <Shuttle a={a} reload={reload} />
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
    if (a.status !== 'in_progress' || !navigator.geolocation) return;
    let last = 0;
    const id = navigator.geolocation.watchPosition((p) => {
      if (Date.now() - last < 15000) return; last = Date.now();
      api.rpc('report_position', { p_vehicle: a.vehicle_id, p_lat: p.coords.latitude, p_lng: p.coords.longitude, p_battery: null }).catch(() => {});
    }, () => {}, { enableHighAccuracy: true });
    return () => navigator.geolocation.clearWatch(id);
  }, [a.id, a.status]);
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

// Taxi : courses à accepter puis suivies étape par étape
function Taxi({ a }: { a: any }) {
  const { api, uid } = useApp();
  const act = useAction();
  const rides = useQuery((x) => x.select('v_rides', { order: 'requested_at', desc: true, limit: 50 }), [], ['ride_requests']);
  const mine = (rides.data ?? []).find((r) => r.driver_id === uid && !['completed', 'cancelled'].includes(r.status));
  const waiting = (rides.data ?? []).filter((r) => r.status === 'requested' && r.mode === a.vehicle_mode);
  const todayDone = (rides.data ?? []).filter((r) => r.driver_id === uid && r.status === 'completed' && new Date(r.completed_at).toDateString() === new Date().toDateString());
  const step = async (s: string, msg: string) => { await act(() => api.rpc('advance_ride', { p_ride: mine!.id, p_status: s }), msg); rides.reload(); };
  return (
    <>
      <section className="card earn"><div><small>Gains du jour</small><b>{money(todayDone.reduce((s, r) => s + Number(r.quoted_amount), 0))}</b></div>
        <div><small>Courses</small><b>{todayDone.length}</b></div></section>
      {mine ? (
        <section className="card ride">
          <Badge v={mine.status} />
          <h2>{mine.passenger_name ?? 'Client'}</h2>
          {mine.passenger_phone && <a className="btn" href={'tel:' + mine.passenger_phone}>📞 Appeler le client</a>}
          <p><b>Départ :</b> {mine.pickup_label}<br /><b>Arrivée :</b> {mine.dropoff_label}</p>
          <p className="muted">{mine.distance_km} km · {money(mine.quoted_amount, mine.currency_code)}
            {(mine.fare_breakdown?.tolls ?? []).length > 0 && <> · péage {money(mine.fare_breakdown.toll_total, mine.currency_code)}</>}
            {Number(mine.fare_breakdown?.airport_fee) > 0 && <> · supplément aéroport</>}</p>
          {mine.flight_number && <div className={'flight ' + (mine.flight_status ?? '')}>
            <b>✈ Vol {mine.flight_number} · {({ scheduled: 'prévu', en_route: 'en vol', landed: 'atterri', delayed: 'retardé', cancelled: 'annulé' } as any)[mine.flight_status] ?? 'suivi'}</b>
            {mine.pickup_at && <small>Prise en charge conseillée : {time(mine.pickup_at)}{mine.flight_eta ? ` (arrivée ${time(mine.flight_eta)})` : ''}</small>}
            {mine.driver_notice && <small>{mine.driver_notice}</small>}
            {api.mode === 'demo' && mine.flight_status !== 'landed' && <button className="btn sm" onClick={async () => {
              await act(() => api.rpc('set_flight_status', { p_ride: mine.id, p_status: 'landed', p_eta: new Date().toISOString() }), 'Avis reçu : le vol a atterri'); rides.reload(); }}>Démo : simuler l’atterrissage</button>}
          </div>}
          {!mine.flight_number && mine.scheduled_at && <p className="muted">Réservée pour {time(mine.scheduled_at)}</p>}
          <MapView center={[mine.pickup_lat, mine.pickup_lng]} height={200} fit
            points={[{ id: 'p', lat: mine.pickup_lat, lng: mine.pickup_lng, kind: 'pin', color: '#3f9446', label: 'Départ' },
              { id: 'd', lat: mine.dropoff_lat, lng: mine.dropoff_lng, kind: 'pin', color: '#c0392b', label: 'Arrivée' }]} />
          {mine.status === 'accepted' && <button className="big-btn" onClick={() => step('arrived', 'Client prévenu de votre arrivée')}>Je suis arrivé</button>}
          {mine.status === 'arrived' && <button className="big-btn" onClick={() => step('in_progress', 'Course démarrée')}>Démarrer la course</button>}
          {mine.status === 'in_progress' && <button className="big-btn" onClick={() => step('completed', 'Course terminée')}>Terminer la course</button>}
          {mine.status === 'completed' || mine.payment_id ? null : a.tpe_id && <TpeSale a={a} purpose="ride" ride={mine} label="Encaisser la course (TPE Corail Pay)" />}
          {mine.source === 'kiosk' && <p className="muted">Course commandée depuis la borne {mine.client_name}{mine.paid_on_account ? ' · facturée en compte au partenaire' : ''}</p>}
          <a className="btn" target="_blank" rel="noreferrer"
             href={`https://www.openstreetmap.org/directions?route=${mine.pickup_lat},${mine.pickup_lng};${mine.dropoff_lat},${mine.dropoff_lng}`}>Itinéraire</a>
        </section>
      ) : (
        <section className="card"><h2>Courses disponibles</h2>
          {!waiting.length ? <p className="muted">Aucune demande pour l’instant. Restez en service, les demandes arrivent ici.</p> : waiting.map((r) => (
            <div key={r.id} className="offer">
              <div><b>{r.pickup_label} → {r.dropoff_label}</b><small>{r.distance_km} km · {r.scheduled_at ? `réservée pour ${time(r.scheduled_at)}` : `demandé à ${time(r.requested_at)}`}{r.flight_number ? ` · ✈ ${r.flight_number}` : ''}</small></div>
              <div className="offer-r"><b>{money(r.quoted_amount, r.currency_code)}</b>
                <button className="btn primary" onClick={async () => { await act(() => api.rpc('accept_ride', { p_ride: r.id, p_assignment: a.id }), 'Course acceptée'); rides.reload(); }}>Accepter</button></div>
            </div>))}
        </section>
      )}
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

createRoot(document.getElementById('root')!).render(
  <AppRoot roles={['driver']} appName="RIDE Chauffeur" theme="dark"><App /></AppRoot>,
);
