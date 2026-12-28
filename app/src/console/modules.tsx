import { AdSlide } from '../shared/ads';
import '../shared/ads.css';
import React, { useEffect, useMemo, useState } from 'react';
import {
  useApp, useQuery, useAction, useToast, Table, Badge, Stat, Modal, Form, Resource, opts, enumOpts,
} from '../shared/ui';
import { MapView } from '../shared/map';
import { STATUS, MODE_OPTS } from '../shared/network';
import {
  MODE_LABEL, MODE_COLOR, STATUS_LABEL, DEVICE_LABEL, CLIENT_KIND, CHANNEL_LABEL, PURPOSE_LABEL,
  money, dateTime, time, duration,
} from '../shared/labels';

// Super administrateur : il choisit la compagnie à piloter (toutes villes, tous pays) ;
// le choix est gardé sur l'appareil. Les droits de la base lui donnent déjà accès à tout.
const PICK_KEY = 'ride-console-company';
export const pickedCompany = () => { try { return localStorage.getItem(PICK_KEY); } catch { return null; } };
export const pickCompany = (id: string) => { try { localStorage.setItem(PICK_KEY, id); } catch { /* stockage indisponible */ } location.reload(); };
export function useCompany() {
  const { profile } = useApp();
  const isSuper = profile!.role === 'super_admin';
  const all = useQuery((a) => isSuper ? a.select('companies', { order: 'name' }) : Promise.resolve([]), [isSuper], ['companies']).data;
  const cid: string = isSuper ? (pickedCompany() && all?.some((c) => c.id === pickedCompany()) ? pickedCompany()! : all?.[0]?.id) : profile!.company_id;
  const links = useQuery((a) => a.select('company_cities', { eq: { company_id: cid } }), [cid], ['company_cities']).data;
  const ids = (links ?? []).map((l) => l.city_id);
  const cities = useQuery((a) => ids.length ? a.select('v_cities', { in: { id: ids }, order: 'name' }) : Promise.resolve([]), [ids.join()], ['cities']).data;
  return { cid, cities: links ? cities : null, isAdmin: profile!.role === 'company_admin' || isSuper, isSuper, companies: all ?? [] };
}

const liveColor = (v: any) => v.mode === 'taxi' ? (v.ride_status ? '#c2571a' : '#2f7fc1') : MODE_COLOR[v.mode] ?? '#3f9446';
export const livePoints = (rows: any[]) => rows.filter((v) => v.last_lat && v.status === 'in_service').map((v) => ({
  id: v.id, lat: v.last_lat, lng: v.last_lng, kind: 'call' as const, color: liveColor(v),
  text: v.call_sign ?? v.fleet_number, label: `${v.call_sign ?? '—'} · ${v.fleet_number} · ${v.driver_name ?? ''}${v.ride_status ? ' · en course' : ''}`,
}));

// ---------------------------------------------------------------------
// Salle de contrôle plein écran
// ---------------------------------------------------------------------
export function OpsRoom() {
  const { cid, cities } = useCompany();
  const [city, setCity] = useState('');
  const c = cities?.find((x) => x.id === city) ?? cities?.[0];
  const veh = useQuery((a) => a.select('v_live_vehicles', { eq: { company_id: cid } }), [cid], ['vehicles', 'assignments', 'ride_requests']).data ?? [];
  const k = useQuery((a) => a.rpc('company_kpis', { p_company: cid }), [cid], ['payments', 'vehicles', 'ride_requests']).data;
  const rides = useQuery((a) => a.select('v_rides', { order: 'requested_at', desc: true, limit: 30 }), [], ['ride_requests']).data ?? [];
  const dev = useQuery((a) => a.select('v_devices', { eq: { company_id: cid } }), [cid], ['devices']).data ?? [];
  const dis = useQuery((a) => a.select('disruptions', { eq: { company_id: cid }, order: 'starts_at', desc: true }), [cid], ['disruptions']).data ?? [];
  const lines = useQuery((a) => c ? a.select('v_lines', { eq: { city_id: c.id, company_id: cid } }) : Promise.resolve([]), [c?.id]).data ?? [];
  const ls = useQuery((a) => a.select('v_line_stops', { order: 'seq' })).data ?? [];
  const [clock, setClock] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setClock(new Date()), 1000); return () => clearInterval(t); }, []);
  // Ligne affichée seule sur le mur d'écrans (tracé, arrêts, véhicules, perturbations)
  const [lineId, setLineId] = useState<string>(() => { try { return localStorage.getItem('ride-ops-line') ?? ''; } catch { return ''; } });
  const pickLine = (id: string) => { setLineId(id); try { localStorage.setItem('ride-ops-line', id); } catch { /* navigateur privé */ } };
  const line = lines.find((l) => l.id === lineId);
  const lstops = line ? ls.filter((s) => s.line_id === line.id) : [];
  const full = () => document.documentElement.requestFullscreen?.();
  const waiting = rides.filter((r) => r.status === 'requested');
  const active = rides.filter((r) => ['accepted', 'arrived', 'in_progress'].includes(r.status));
  const offline = dev.filter((d) => d.type !== 'router' && !d.online);
  const inCity = veh.filter((v) => !c || v.city_id === c.id);
  return (
    <div className="ops">
      <header className="ops-top">
        <h1>Salle de contrôle · {c?.name ?? '…'}</h1>
        <select value={c?.id ?? ''} onChange={(e) => setCity(e.target.value)} style={{ width: 'auto' }} aria-label="Ville">
          {(cities ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <div className="kpi"><b>{inCity.filter((v) => v.status === 'in_service').length}</b><small>En service</small></div>
        <div className="kpi"><b>{waiting.length}</b><small>Courses en attente</small></div>
        <div className="kpi"><b>{active.length}</b><small>Courses en cours</small></div>
        <div className="kpi"><b>{k?.validations ?? '…'}</b><small>Validations</small></div>
        <div className="kpi"><b>{money(k?.revenue)}</b><small>Recettes du jour</small></div>
        <span style={{ flex: 1 }} />
        <b className="ops-clock">{clock.toLocaleTimeString('fr-FR')}</b>
        <button className="btn sm" onClick={full}>Plein écran</button>
        <a className="btn sm" href="#/tableau">Quitter</a>
      </header>
      <div className="ops-map">
        {lines.length > 0 && <div className="ops-lines" role="tablist" aria-label="Ligne affichée">
          <button className={!line ? 'on' : ''} onClick={() => pickLine('')}>Toutes</button>
          {[...lines].sort((a, b) => String(a.code).localeCompare(String(b.code), 'fr', { numeric: true })).map((l) => (
            <button key={l.id} className={line?.id === l.id ? 'on' : ''} style={{ ['--c' as any]: l.color }} onClick={() => pickLine(l.id)} title={l.name}>{l.code}</button>))}
        </div>}
        {c && <MapView key={c.id + (line?.id ?? '')} center={[c.lat, c.lng]} zoom={13} height="100%" fit fitKey={line?.id ?? 'all'} fitPadTop={64}
          fitTo={line ? lstops.map((s) => [s.lat, s.lng] as [number, number]) : undefined}
          lines={(line ? [line] : lines).map((l) => ({ id: l.id, color: l.color, weight: line ? 8 : undefined, label: 'Ligne ' + l.code, points: ls.filter((s) => s.line_id === l.id).map((s) => [s.lat, s.lng] as [number, number]) }))}
          points={line
            ? [...lstops.map((s) => ({ id: 's' + s.stop_id, lat: s.lat, lng: s.lng, kind: (s.is_hub ? 'hub' : 'stop') as any, color: line.color, label: s.stop_name })),
               ...livePoints(inCity.filter((v) => v.line_id === line.id))]
            : [...livePoints(inCity), ...waiting.filter((r) => !c || r.city_id === c.id).map((r) => ({ id: r.id, lat: r.pickup_lat, lng: r.pickup_lng, kind: 'pin' as const, color: '#c0392b', label: 'Client en attente · ' + r.pickup_label }))]} />}
      </div>
      <aside className="ops-side">
        {line && <OpsLine line={line} stops={lstops} veh={inCity.filter((v) => v.line_id === line.id && v.status === 'in_service')} dis={dis.filter((d) => d.line_id === line.id && (!d.ends_at || new Date(d.ends_at) > new Date()))} onClose={() => pickLine('')} />}
        <div className="ops-card"><h2>Flotte en service</h2>
          {inCity.filter((v) => v.status === 'in_service').map((v) => (
            <div className="ops-row" key={v.id}><span><b style={{ color: liveColor(v) }}>{v.call_sign ?? '—'}</b> {v.fleet_number}</span>
              <small>{v.line_code ? 'Ligne ' + v.line_code : MODE_LABEL[v.mode]}{v.ride_status ? ' · ' + STATUS_LABEL[v.ride_status] : ''}{v.battery_pct != null ? ' · ' + v.battery_pct + ' %' : ''}</small></div>))}
          {!inCity.some((v) => v.status === 'in_service') && <small>Aucun véhicule en service</small>}
        </div>
        <div className="ops-card"><h2>Courses</h2>
          {[...waiting, ...active].slice(0, 12).map((r) => (
            <div className="ops-row" key={r.id}><span>{r.pickup_label} → {r.dropoff_label}<br /><small>{r.source === 'kiosk' ? 'Borne · ' + (r.client_name ?? '') : 'App'} · {time(r.requested_at)}</small></span>
              <span><Badge v={r.status} />{r.call_sign && <><br /><b>{r.call_sign}</b></>}</span></div>))}
          {!waiting.length && !active.length && <small>Aucune course en cours</small>}
        </div>
        <div className="ops-card"><h2>Info trafic</h2>
          {dis.filter((d) => (!d.ends_at || new Date(d.ends_at) > new Date()) && (!c || !d.city_id || d.city_id === c.id)).map((d) => <div className="ops-row" key={d.id}><span>{d.title}</span><Badge v={d.severity} /></div>)}
          {!dis.length && <small>Aucune perturbation</small>}
        </div>
        <div className="ops-card"><h2>Équipements hors ligne</h2>
          {offline.slice(0, 10).map((d) => <div className="ops-row" key={d.id}><span>{d.label}</span><small>{d.last_seen_at ? 'vu ' + time(d.last_seen_at) : 'jamais connecté'}</small></div>)}
          {!offline.length && <small>Tous les équipements répondent</small>}
        </div>
      </aside>
    </div>
  );
}

// Ligne suivie en salle de contrôle : fiche, thermomètre vertical avec la position de chaque véhicule
function OpsLine({ line, stops, veh, dis, onClose }: { line: any; stops: any[]; veh: any[]; dis: any[]; onClose: () => void }) {
  const near = (v: any) => {
    let best = -1, bd = Infinity;
    stops.forEach((s, i) => { const d = (s.lat - v.last_lat) ** 2 + ((s.lng - v.last_lng) * Math.cos(s.lat * Math.PI / 180)) ** 2; if (d < bd) { bd = d; best = i; } });
    return best;
  };
  const at = new Map<number, any[]>();
  veh.filter((v) => v.last_lat).forEach((v) => { const i = near(v); at.set(i, [...(at.get(i) ?? []), v]); });
  return (
    <div className="ops-card ops-line" style={{ ['--c' as any]: line.color }}>
      <div className="ops-line-head"><span className="pill" style={{ background: line.color }}>{line.code}</span>
        <div><b>{line.name}</b><small>{stops.length} arrêts · {line.length_km ? Number(line.length_km).toFixed(1) + ' km' : ''}{line.duration_min ? ' · ' + line.duration_min + ' min' : ''}{line.headway_peak_min ? ' · toutes les ' + line.headway_peak_min + ' min en pointe' : ''}</small></div>
        <button className="btn sm" onClick={onClose} aria-label="Afficher toutes les lignes">✕</button></div>
      <div className="ops-line-kpi"><div><b>{veh.length}</b><small>Véhicules en ligne</small></div>
        <div><b>{veh.reduce((t, v) => t + Number(v.passengers ?? 0), 0)}</b><small>Voyageurs à bord</small></div>
        <div><b className={dis.length ? 'warn' : ''}>{dis.length ? dis.length : 'OK'}</b><small>Perturbations</small></div></div>
      {dis.map((d) => <div className="ops-row" key={d.id}><span>{d.title}</span><Badge v={d.severity} /></div>)}
      <ol className="ops-thermo">{stops.map((s, i) => (
        <li key={s.stop_id + '-' + i} className={s.is_hub ? 'hub' : ''}>
          <i /><span>{s.stop_name}</span><small>{s.minutes != null ? '+' + s.minutes + ' min' : ''}</small>
          {(at.get(i) ?? []).map((v) => <em key={v.id} title={v.driver_name ?? ''}>{v.call_sign ?? v.fleet_number}{v.passengers ? ' · ' + v.passengers : ''}</em>)}
        </li>))}</ol>
      {!veh.length && <small>Aucun véhicule en service sur cette ligne.</small>}
    </div>
  );
}

// ---------------------------------------------------------------------
// Équipements : valideurs, lecteurs, TPE, bornes, tablettes, écrans AVI, routeurs
// ---------------------------------------------------------------------
export function Devices() {
  const { api } = useApp();
  const act = useAction();
  const { cid, cities, isAdmin } = useCompany();
  const d = useQuery((a) => a.select('v_devices', { eq: { company_id: cid }, order: 'type' }), [cid], ['devices']);
  const veh = useQuery((a) => a.select('vehicles', { eq: { company_id: cid }, order: 'fleet_number' }), [cid]).data;
  const ids = (cities ?? []).map((c) => c.id);
  const stops = useQuery((a) => ids.length ? a.select('stops', { in: { city_id: ids }, order: 'name' }) : Promise.resolve([]), [ids.join()]).data;
  const clients = useQuery((a) => a.select('clients', { eq: { company_id: cid, kind: 'venue' } }), [cid]).data;
  const [edit, setEdit] = useState<any | null>(null);
  const [token, setToken] = useState<{ label: string; token: string } | null>(null);
  const create = async (v: any) => {
    const r = await act(() => api.rpc('create_device', { p_company: cid, p_type: v.type, p_label: v.label, p_vehicle: v.vehicle_id || null,
      p_stop: v.stop_id || null, p_client: v.client_id || null, p_serial: v.serial || null }), 'Équipement créé');
    if (r) { setEdit(null); setToken({ label: v.label, token: r.token }); d.reload(); }
  };
  const save = async (v: any) => {
    const r = await act(() => api.update('devices', { id: edit.id }, { label: v.label, vehicle_id: v.vehicle_id || null, stop_id: v.stop_id || null,
      client_id: v.client_id || null, serial: v.serial || null, status: v.status }), 'Équipement mis à jour');
    if (r) { setEdit(null); d.reload(); }
  };
  const rotate = async () => {
    const t = await act(() => api.rpc('rotate_device_token', { p_device: edit.id }), 'Nouveau jeton généré');
    if (t) { setToken({ label: edit.label, token: t }); setEdit(null); }
  };
  const F = [
    { key: 'type', label: 'Type', type: 'select' as const, options: enumOpts(DEVICE_LABEL), required: true, readOnly: !!edit?.id },
    { key: 'label', label: 'Libellé', required: true }, { key: 'serial', label: 'N° de série' },
    { key: 'vehicle_id', label: 'Véhicule (valideur, TPE, tablette, routeur)', type: 'select' as const, options: (veh ?? []).map((v) => ({ value: v.id, label: `${v.fleet_number} · ${MODE_LABEL[v.mode]}` })) },
    { key: 'stop_id', label: 'Station / arrêt (écran AVI, valideur fixe)', type: 'select' as const, options: opts(stops) },
    { key: 'client_id', label: 'Partenaire (borne taxi)', type: 'select' as const, options: opts(clients) },
    { key: 'status', label: 'Statut', type: 'select' as const, options: STATUS, hidden: !edit?.id }];
  const counts = useMemo(() => Object.entries(DEVICE_LABEL).map(([k, l]) => ({ k, l, n: (d.data ?? []).filter((x) => x.type === k).length,
    on: (d.data ?? []).filter((x) => x.type === k && x.online).length })), [d.data]);
  return (
    <section className="page">
      <header className="page-head"><div><h1>Équipements</h1>
        <p className="muted">Chaque appareil s’identifie avec un jeton personnel (affiché une seule fois). Les TPE encaissent via Corail Pay dans tous les modes ; le portail captif Wi-Fi est fourni par Corail Telecom sur les routeurs.</p></div>
        {isAdmin && <button className="btn primary" onClick={() => setEdit({ type: 'validator' })}>+ Ajouter</button>}</header>
      <div className="stats">{counts.map((c) => <Stat key={c.k} label={c.l} value={c.n} sub={c.n ? `${c.on} en ligne` : undefined} />)}</div>
      <Table rows={d.data} onRow={isAdmin ? setEdit : undefined} cols={[{ key: 'type', label: 'Type', render: (r) => DEVICE_LABEL[r.type] },
        { key: 'label', label: 'Libellé' }, { key: 'where', label: 'Affectation', render: (r) => r.fleet_number ?? r.stop_name ?? r.client_name ?? '—' },
        { key: 'online', label: 'Connexion', render: (r) => r.type === 'router' ? <span className="muted">{r.settings?.provider ?? 'Corail Telecom'}</span> : r.online ? <Badge v="active" map={{ active: 'En ligne' }} /> : <Badge v="suspended" map={{ suspended: 'Hors ligne' }} /> },
        { key: 'last_seen_at', label: 'Dernier signal', render: (r) => dateTime(r.last_seen_at) }, { key: 'app_version', label: 'Version' },
        { key: 'status', label: 'Statut', render: (r) => <Badge v={r.status} /> }]} />
      {edit && <Modal title={edit.id ? edit.label : 'Nouvel équipement'} onClose={() => setEdit(null)} wide>
        <Form fields={F} initial={edit} onSubmit={edit.id ? save : create} submitLabel={edit.id ? 'Enregistrer' : 'Créer et générer le jeton'}>
          {edit.id && <button type="button" className="btn" onClick={rotate}>Générer un nouveau jeton</button>}
        </Form>
      </Modal>}
      {token && <Modal title={'Jeton · ' + token.label} onClose={() => setToken(null)}>
        <p>Saisissez ce jeton dans l’appareil (app Borne, Tablette, TPE, écran AVI ou valideur). Il ne sera plus affiché : conservez-le.</p>
        <div className="token-box">{token.token}</div>
      </Modal>}
    </section>
  );
}

// ---------------------------------------------------------------------
// Partenaires et clients (hôtels, entreprises, annonceurs)
// ---------------------------------------------------------------------
export function Partners() {
  const { cid, cities } = useCompany();
  return <Resource title="Partenaires et clients" intro="Hôtels, restaurants et cliniques équipés d’une borne taxi ; entreprises en compte ; annonceurs de la régie. Les courses « en compte » sont facturées au partenaire en fin de mois."
    view="clients" table="clients" filter={{ company_id: cid }} order="name" defaults={{ company_id: cid, kind: 'venue', status: 'active' }}
    cols={[{ key: 'name', label: 'Nom' }, { key: 'kind', label: 'Type', render: (r) => CLIENT_KIND[r.kind] }, { key: 'contact_name', label: 'Contact' },
      { key: 'phone', label: 'Téléphone' }, { key: 'on_account', label: 'En compte' },
      { key: 'commission_pct', label: 'Commission', render: (r) => r.commission_pct ? r.commission_pct + ' %' : '—' },
      { key: 'status', label: 'Statut', render: (r) => <Badge v={r.status} /> }]}
    fields={[{ key: 'name', label: 'Nom', required: true }, { key: 'kind', label: 'Type', type: 'select', options: enumOpts(CLIENT_KIND), required: true },
      { key: 'city_id', label: 'Ville', type: 'select', options: opts(cities) }, { key: 'contact_name', label: 'Contact' },
      { key: 'email', label: 'E-mail', type: 'email' }, { key: 'phone', label: 'Téléphone' }, { key: 'address', label: 'Adresse' },
      { key: 'tax_id', label: 'NIU / RCCM' }, { key: 'lat', label: 'Latitude (borne)', type: 'number' }, { key: 'lng', label: 'Longitude (borne)', type: 'number' },
      { key: 'commission_pct', label: 'Commission reversée (%)', type: 'number' }, { key: 'on_account', label: 'Courses facturées en compte', type: 'checkbox' },
      { key: 'status', label: 'Statut', type: 'select', options: STATUS }]} />;
}

// ---------------------------------------------------------------------
// Grandes lignes : train et autocar
// ---------------------------------------------------------------------
export function Intercity() {
  const { api } = useApp();
  const act = useAction();
  const { cid, cities } = useCompany();
  const routes = useQuery((a) => a.select('v_routes', { eq: { company_id: cid }, order: 'name' }), [cid], ['intercity_routes', 'trip_classes']);
  const allStops = useQuery((a) => a.select('v_stops', { order: 'city_name' })).data;
  const classes = useQuery((a) => a.select('trip_classes', { order: 'sort' }), [], ['trip_classes']);
  const bags = useQuery((a) => a.select('baggage_options', { eq: { company_id: cid } }), [cid], ['baggage_options']);
  const since = new Date(); since.setHours(0, 0, 0, 0);
  const trips = useQuery((a) => a.select('v_trips', { eq: { company_id: cid }, gte: { departs_at: since.toISOString() }, order: 'departs_at', limit: 60 }), [cid], ['trips', 'bookings']);
  const [edit, setEdit] = useState<any | null>(null);
  const [gen, setGen] = useState<any | null>(null);
  const [cls, setCls] = useState<any | null>(null);
  const [man, setMan] = useState<any | null>(null);
  const so = (allStops ?? []).filter((s) => ['station', 'bus_station', 'port'].includes(s.kind) || s.is_hub).map((s) => ({ value: s.id, label: `${s.name} · ${s.city_name}` }));
  const saveRoute = async (v: any) => {
    const r = await act(() => edit.id ? api.update('intercity_routes', { id: edit.id }, v) : api.insert('intercity_routes', { ...v, company_id: cid }), 'Liaison enregistrée');
    if (r) { setEdit(null); routes.reload(); }
  };
  return (
    <section className="page">
      <header className="page-head"><div><h1>Grandes lignes · train et autocar</h1>
        <p className="muted">Publiez liaisons, classes, places et bagages : vos départs apparaissent dans le comparateur et le planificateur multimodal de l’app client. Chaque billet est émis après paiement Corail Pay et contrôlé à bord.</p></div>
        <button className="btn primary" onClick={() => setEdit({ mode: 'autocar', checkin_min: 30, seat_layout: '2+2', status: 'active' })}>+ Nouvelle liaison</button></header>
      <Table rows={routes.data} onRow={setEdit} empty="Aucune liaison : créez votre première ligne interurbaine." cols={[
        { key: 'mode', label: 'Mode', render: (r) => <span className="pill" style={{ background: MODE_COLOR[r.mode] }}>{MODE_LABEL[r.mode]}</span> },
        { key: 'name', label: 'Liaison' }, { key: 'origin', label: 'Départ' }, { key: 'destination', label: 'Arrivée' },
        { key: 'distance_km', label: 'Distance', render: (r) => r.distance_km + ' km' }, { key: 'duration_min', label: 'Durée', render: (r) => duration(r.duration_min) },
        { key: 'price_from', label: 'Dès', render: (r) => money(r.price_from) },
        { key: 'act', label: '', render: (r) => <div className="row">
          <button className="btn sm" onClick={(e) => { e.stopPropagation(); setCls(r); }}>Classes</button>
          <button className="btn sm" onClick={(e) => { e.stopPropagation(); setGen({ route: r, from: new Date().toISOString().slice(0, 10), days: 30, times: '07:00', weekdays: ['1', '2', '3', '4', '5', '6', '7'] }); }}>Horaires</button></div> }]} />
      <div className="grid2">
        <div className="card"><h2>Prochains départs</h2>
          <Table rows={trips.data} onRow={setMan} empty="Aucun départ programmé" cols={[{ key: 'departs_at', label: 'Départ', render: (r) => dateTime(r.departs_at) },
            { key: 'route_name', label: 'Liaison' }, { key: 'booked', label: 'Réservés', render: (r) => `${r.booked} / ${r.capacity}` },
            { key: 'status', label: 'Statut', render: (r) => <Badge v={r.status} /> }]} />
        </div>
        <div className="card"><Resource title="Bagages" view="baggage_options" table="baggage_options" filter={{ company_id: cid }} defaults={{ company_id: cid, status: 'active' }}
          cols={[{ key: 'name', label: 'Option' }, { key: 'extra_kg', label: 'Poids', render: (r) => '+' + r.extra_kg + ' kg' }, { key: 'price', label: 'Prix', render: (r) => money(r.price) }]}
          fields={[{ key: 'name', label: 'Nom', required: true }, { key: 'extra_kg', label: 'Kg supplémentaires', type: 'number', required: true },
            { key: 'price', label: 'Prix', type: 'number', required: true }, { key: 'status', label: 'Statut', type: 'select', options: STATUS }]} /></div>
      </div>
      {edit && <Modal title={edit.id ? edit.name : 'Nouvelle liaison'} onClose={() => setEdit(null)} wide>
        <Form initial={edit} onSubmit={saveRoute} fields={[{ key: 'name', label: 'Nom', required: true },
          { key: 'mode', label: 'Mode', type: 'select', options: enumOpts(MODE_LABEL, ['autocar', 'train', 'navette']), required: true },
          { key: 'origin_stop', label: 'Gare de départ', type: 'select', options: so, required: true },
          { key: 'dest_stop', label: 'Gare d’arrivée', type: 'select', options: so, required: true },
          { key: 'distance_km', label: 'Distance (km)', type: 'number', required: true }, { key: 'duration_min', label: 'Durée (min)', type: 'number', required: true },
          { key: 'checkin_min', label: 'Présentation avant départ (min)', type: 'number' }, { key: 'seat_layout', label: 'Configuration des sièges', help: '2+2, 2+3…' },
          { key: 'status', label: 'Statut', type: 'select', options: STATUS }]} />
      </Modal>}
      {cls && <Modal title={'Classes · ' + cls.name} onClose={() => { setCls(null); routes.reload(); }} wide>
        <Resource title="Classes et places" view="trip_classes" table="trip_classes" filter={{ route_id: cls.id }} defaults={{ route_id: cls.id, sort: 1, baggage_included_kg: 20 }}
          cols={[{ key: 'code', label: 'Code' }, { key: 'name', label: 'Classe' }, { key: 'price', label: 'Prix', render: (r) => money(r.price) },
            { key: 'seats', label: 'Places' }, { key: 'baggage_included_kg', label: 'Bagage inclus', render: (r) => r.baggage_included_kg + ' kg' }]}
          fields={[{ key: 'code', label: 'Code (préfixe des places)', required: true }, { key: 'name', label: 'Nom', required: true },
            { key: 'price', label: 'Prix', type: 'number', required: true }, { key: 'seats', label: 'Nombre de places', type: 'number', required: true },
            { key: 'baggage_included_kg', label: 'Bagage inclus (kg)', type: 'number' }, { key: 'sort', label: 'Ordre', type: 'number' }]} />
      </Modal>}
      {gen && <Modal title={'Horaires · ' + gen.route.name} onClose={() => setGen(null)}>
        <Form initial={gen} submitLabel="Créer les départs" fields={[{ key: 'from', label: 'À partir du', type: 'date', required: true },
          { key: 'days', label: 'Nombre de jours', type: 'number', required: true }, { key: 'times', label: 'Heures de départ', required: true, help: 'Séparées par des virgules : 06:00, 14:00' },
          { key: 'weekdays', label: 'Jours', type: 'multi', options: ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((l, i) => ({ value: String(i + 1), label: l })) }]}
          onSubmit={async (v) => {
            const n = await act(() => api.rpc('generate_trips', { p_route: gen.route.id, p_from: v.from, p_days: v.days,
              p_times: String(v.times).split(',').map((x: string) => x.trim()).filter(Boolean), p_weekdays: (v.weekdays ?? []).map(Number) }));
            if (n != null) { setGen(null); trips.reload(); }
          }} />
      </Modal>}
      {man && <Manifest trip={man} onClose={() => setMan(null)} />}
    </section>
  );
}

function Manifest({ trip, onClose }: { trip: any; onClose: () => void }) {
  const { api } = useApp();
  const act = useAction();
  const rows = useQuery((a) => a.select('v_trip_manifest', { eq: { trip_id: trip.id }, order: 'seat_no' }), [trip.id]).data;
  const veh = useQuery((a) => a.select('vehicles', { eq: { company_id: trip.company_id } })).data;
  return (
    <Modal title={`Manifeste · ${trip.route_name} · ${dateTime(trip.departs_at)}`} onClose={onClose} wide>
      <div className="row no-print">
        <select defaultValue={trip.vehicle_id ?? ''} onChange={async (e) => { await act(() => api.update('trips', { id: trip.id }, { vehicle_id: e.target.value || null }), 'Véhicule affecté'); }} style={{ maxWidth: 260 }} aria-label="Véhicule">
          <option value="">Véhicule non affecté</option>{(veh ?? []).map((v) => <option key={v.id} value={v.id}>{v.fleet_number}</option>)}
        </select>
        <select defaultValue={trip.status} onChange={async (e) => { await act(() => api.update('trips', { id: trip.id }, { status: e.target.value }), 'Statut mis à jour'); }} style={{ maxWidth: 200 }} aria-label="Statut">
          {['scheduled', 'boarding', 'departed', 'arrived', 'cancelled'].map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </select>
        <span style={{ flex: 1 }} /><button className="btn" onClick={() => print()}>Imprimer</button>
      </div>
      <Table rows={rows} empty="Aucun voyageur pour ce départ" cols={[{ key: 'seat_no', label: 'Place' }, { key: 'traveller_name', label: 'Voyageur' },
        { key: 'pnr', label: 'PNR' }, { key: 'class_name', label: 'Classe' }, { key: 'baggage_kg', label: 'Bagage', render: (r) => r.baggage_kg ? r.baggage_kg + ' kg' : '—' },
        { key: 'ticket_code', label: 'Billet' }, { key: 'status', label: 'Embarqué', render: (r) => r.status === 'used' ? '✓ ' + time(r.validated_at) : <Badge v={r.booking_status} /> }]} />
    </Modal>
  );
}

// ---------------------------------------------------------------------
// Stations, écrans AVI et info trafic
// ---------------------------------------------------------------------
export function Stations() {
  const { cid, cities } = useCompany();
  const ids = (cities ?? []).map((c) => c.id);
  const stops = useQuery((a) => ids.length ? a.select('v_stops', { in: { city_id: ids }, order: 'name' }) : Promise.resolve([]), [ids.join()]).data;
  const dev = useQuery((a) => a.select('v_devices', { eq: { company_id: cid } }), [cid], ['devices']).data ?? [];
  const lines = useQuery((a) => a.select('lines', { eq: { company_id: cid } }), [cid]).data;
  const [preview, setPreview] = useState<string | null>(null);
  const hubs = (stops ?? []).filter((s) => s.is_hub || s.has_kiosk || dev.some((d) => d.stop_id === s.id));
  return (
    <section className="page">
      <header className="page-head"><div><h1>Stations et information voyageurs</h1>
        <p className="muted">Écrans AVI façon RATP : prochains passages en temps réel, thermomètre de la ligne et messages d’info trafic. Les messages publiés ici s’affichent aussi dans l’app client et sur les tablettes.</p></div></header>
      <Table rows={hubs} cols={[{ key: 'name', label: 'Station' }, { key: 'city_name', label: 'Ville' },
        { key: 'modes', label: 'Modes', render: (r) => (r.modes ?? []).map((m: string) => MODE_LABEL[m]).join(', ') },
        { key: 'eq', label: 'Équipements', render: (r) => { const ds = dev.filter((d) => d.stop_id === r.id); return ds.length ? ds.map((d) => DEVICE_LABEL[d.type]).join(', ') : r.has_kiosk ? 'Kiosque' : '—'; } },
        { key: 'avi', label: '', render: (r) => <button className="btn sm" onClick={() => setPreview(r.id)}>Écran AVI</button> }]} />
      <Resource title="Info trafic" intro="Perturbations, travaux, déviations : par ligne, par station ou pour toute la ville."
        view="disruptions" table="disruptions" filter={{ company_id: cid }} order="starts_at" desc defaults={{ company_id: cid, severity: 'info', city_id: cities?.[0]?.id }}
        cols={[{ key: 'severity', label: 'Niveau', render: (r) => <Badge v={r.severity} /> }, { key: 'title', label: 'Titre' },
          { key: 'line_id', label: 'Ligne', render: (r) => (lines ?? []).find((l) => l.id === r.line_id)?.code ?? '—' },
          { key: 'starts_at', label: 'Début', render: (r) => dateTime(r.starts_at) }, { key: 'ends_at', label: 'Fin', render: (r) => dateTime(r.ends_at) }]}
        fields={[{ key: 'title', label: 'Titre', required: true }, { key: 'severity', label: 'Niveau', type: 'select', options: enumOpts(STATUS_LABEL, ['info', 'warning', 'blocking']) },
          { key: 'city_id', label: 'Ville', type: 'select', options: opts(cities) }, { key: 'line_id', label: 'Ligne', type: 'select', options: (lines ?? []).map((l) => ({ value: l.id, label: l.code + ' · ' + l.name })) },
          { key: 'stop_id', label: 'Station', type: 'select', options: opts(stops) }, { key: 'message', label: 'Message', type: 'textarea' },
          { key: 'starts_at', label: 'Début', type: 'datetime' }, { key: 'ends_at', label: 'Fin', type: 'datetime' }]} />
      {preview && <Modal title="Aperçu de l’écran AVI" onClose={() => setPreview(null)} wide>
        <iframe title="Écran AVI" src={`../avi/index.html?stop=${preview}`} style={{ width: '100%', aspectRatio: '16 / 9', height: 'auto', maxHeight: '70vh', border: 0, borderRadius: 12 }} />
        <p className="muted" style={{ margin: 0 }}>Adresse de l’écran : <code>{new URL(`../avi/index.html?stop=${preview}`, location.href).href}</code></p>
      </Modal>}
    </section>
  );
}

// ---------------------------------------------------------------------
// Régie publicitaire
// ---------------------------------------------------------------------
const SCREENS = [{ value: 'tablet', label: 'Tablettes (taxis, bus)' }, { value: 'kiosk', label: 'Bornes partenaires' }, { value: 'avi_screen', label: 'Écrans AVI des stations' }];
const DAYS = [1, 2, 3, 4, 5, 6, 7].map((d) => ({ value: d, label: ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'][d - 1] }));
const APPROVAL: Record<string, string> = { draft: 'Brouillon', pending: 'À valider', approved: 'Validée', rejected: 'Refusée' };

// Régie publicitaire et CMS des annonces : campagnes, créations (image, vidéo ou texte + QR code),
// ciblage par écran, ville, station, mode, ligne, zone, jour et heure, validation, aperçu, statistiques
export function Ads() {
  const { cid, cities, isAdmin } = useCompany();
  const { api } = useApp();
  const act = useAction();
  const [tab, setTab] = useState<'campagnes' | 'valider' | 'apercu'>('campagnes');
  const adv = useQuery((a) => a.select('clients', { eq: { company_id: cid } }), [cid]).data;
  const lines = useQuery((a) => a.select('lines', { eq: { company_id: cid } }), [cid]).data;
  const cityIds = (cities ?? []).map((c: any) => c.id);
  const stops = useQuery((a) => cityIds.length ? a.select('v_stops', { in: { city_id: cityIds }, order: 'name' }) : Promise.resolve([]), [cityIds.join()]).data ?? [];
  const q = useQuery((a) => a.select('v_ad_stats', { eq: { company_id: cid } }), [cid], ['ad_campaigns']);
  const stats = q.data ?? [];
  const cur = stats[0]?.currency;
  const pending = stats.filter((s) => s.approval === 'pending');
  const sum = (k: string) => stats.reduce((t, x) => t + Number(x[k] ?? 0), 0);
  const review = async (id: string, ok: boolean) => {
    const reason = ok ? null : prompt('Motif du refus (visible par l’auteur de l’annonce) :') ?? 'Refusée';
    await act(() => api.rpc('review_ad', { p_campaign: id, p_ok: ok, p_reason: reason }), ok ? 'Annonce validée : diffusion lancée' : 'Annonce refusée'); q.reload();
  };
  return (
    <section className="page">
      <header className="page-head"><div><h1>Régie publicitaire</h1>
        <p className="muted">Gérez les annonces diffusées sur les tablettes des taxis et des bus, les bornes chez les partenaires et les écrans AVI des stations. Chaque diffusion est comptée et facturée à l’annonceur au prix pour 1 000 diffusions.</p></div></header>
      <div className="stats"><Stat label="Campagnes en diffusion" value={stats.filter((s) => s.status === 'active' && s.approval === 'approved').length} />
        <Stat label="Diffusions (24 h)" value={sum('impressions_24h')} />
        <Stat label="Tablettes · bornes · AVI" value={`${sum('imp_tablet')} · ${sum('imp_kiosk')} · ${sum('imp_avi')}`} />
        <Stat label="Chiffre d’affaires régie" value={money(sum('revenue'), cur)} /></div>
      <div className="seg" role="tablist">
        <button className={tab === 'campagnes' ? 'on' : ''} onClick={() => setTab('campagnes')}>Campagnes</button>
        <button className={tab === 'valider' ? 'on' : ''} onClick={() => setTab('valider')}>À valider{pending.length ? ` (${pending.length})` : ''}</button>
        <button className={tab === 'apercu' ? 'on' : ''} onClick={() => setTab('apercu')}>Aperçu des écrans</button>
      </div>
      {tab === 'campagnes' && <Resource title="Campagnes" intro="Une campagne = une création et son ciblage. Laissez un ciblage vide pour tout viser. Les annonces créées par un non-administrateur passent en validation."
        view="v_ad_stats" table="ad_campaigns" filter={{ company_id: cid }} order="created_at" desc
        defaults={{ company_id: cid, media_type: 'image', duration_s: 10, target_modes: ['bus', 'taxi', 'navette', 'metro'], target_screens: ['tablet', 'kiosk', 'avi_screen'],
          days: [1, 2, 3, 4, 5, 6, 7], priority: 1, weight: 1, status: 'active', approval: isAdmin ? 'approved' : 'pending' }}
        cols={[{ key: 'title', label: 'Campagne' }, { key: 'advertiser_name', label: 'Annonceur' },
          { key: 'target_screens', label: 'Écrans', render: (r) => (r.target_screens ?? []).map((x: string) => ({ tablet: 'Tablettes', kiosk: 'Bornes', avi_screen: 'AVI' } as any)[x]).join(', ') },
          { key: 'impressions', label: 'Diffusions', render: (r) => `${r.impressions}${r.max_impressions ? ' / ' + r.max_impressions : ''}` },
          { key: 'cpm', label: 'CPM', render: (r) => money(r.cpm, r.currency) }, { key: 'revenue', label: 'CA', render: (r) => money(r.revenue, r.currency) },
          { key: 'approval', label: 'Validation', render: (r) => <span className={'po po-' + r.approval}>{APPROVAL[r.approval]}</span> },
          { key: 'status', label: 'Statut', render: (r) => <Badge v={r.status} /> }]}
        fields={[{ key: 'title', label: 'Nom de la campagne', required: true }, { key: 'advertiser_id', label: 'Annonceur', type: 'select', options: opts(adv) },
          { key: 'media_type', label: 'Format', type: 'select', options: [{ value: 'image', label: 'Image' }, { value: 'video', label: 'Vidéo' }, { value: 'text', label: 'Texte seul' }] },
          { key: 'media_url', label: 'Adresse de l’image ou de la vidéo', help: 'Lien https (ou fichier téléversé ci-dessous après enregistrement)' },
          { key: 'headline', label: 'Titre affiché' }, { key: 'body', label: 'Message', type: 'textarea' },
          { key: 'cta_label', label: 'Appel à l’action', help: 'ex. « Scannez pour -20 % »' }, { key: 'cta_url', label: 'Lien du QR code', help: 'Affiché en QR code à l’écran' },
          { key: 'bg_color', label: 'Couleur de fond', help: 'ex. #3f9446' }, { key: 'duration_s', label: 'Durée d’affichage (s)', type: 'number' },
          { key: 'weight', label: 'Part d’antenne (1 à 10)', type: 'number' }, { key: 'priority', label: 'Priorité', type: 'number' },
          { key: 'target_screens', label: 'Écrans', type: 'multi', options: SCREENS },
          { key: 'target_cities', label: 'Villes (vide = toutes)', type: 'multi', options: (cities ?? []).map((c: any) => ({ value: c.id, label: c.name })) },
          { key: 'target_stops', label: 'Stations AVI (vide = toutes)', type: 'multi', options: stops.filter((s: any) => s.is_hub).map((s: any) => ({ value: s.id, label: s.name })) },
          { key: 'target_modes', label: 'Modes (tablettes)', type: 'multi', options: MODE_OPTS },
          { key: 'target_lines', label: 'Lignes (vide = toutes)', type: 'multi', options: (lines ?? []).map((l) => ({ value: l.id, label: l.code })) },
          { key: 'days', label: 'Jours de diffusion', type: 'multi', options: DAYS },
          { key: 'time_from', label: 'De (heure)', type: 'time' }, { key: 'time_to', label: 'À (heure)', type: 'time' },
          { key: 'starts_at', label: 'Début', type: 'date' }, { key: 'ends_at', label: 'Fin', type: 'date' },
          { key: 'max_impressions', label: 'Diffusions achetées (plafond)', type: 'number' }, { key: 'cpm', label: 'Prix pour 1 000 diffusions', type: 'number' },
          { key: 'zone_lat', label: 'Zone · latitude', type: 'number' }, { key: 'zone_lng', label: 'Zone · longitude', type: 'number' }, { key: 'zone_radius_km', label: 'Zone · rayon (km)', type: 'number' },
          { key: 'status', label: 'Statut', type: 'select', options: STATUS }]}
        extra={(r) => <AdExtra r={r} onDone={q.reload} />} />}
      {tab === 'valider' && (pending.length ? <div className="ad-grid">{pending.map((c) => (
        <article key={c.id} className="card ad-card"><div className="ad-preview"><AdSlide ad={c as any} /></div>
          <b>{c.title}</b><small className="muted">{c.advertiser_name ?? 'Sans annonceur'} · {(c.target_screens ?? []).length} type(s) d’écran</small>
          {isAdmin ? <div className="row"><button className="btn primary" onClick={() => review(c.id, true)}>Valider</button><button className="btn" onClick={() => review(c.id, false)}>Refuser</button></div>
            : <small className="muted">En attente d’un administrateur</small>}
        </article>))}</div> : <div className="empty">Aucune annonce en attente de validation.</div>)}
      {tab === 'apercu' && <AdPreview stats={stats} cities={cities ?? []} stops={stops} />}
    </section>
  );
}

// Téléversement de la création (stockage Supabase, dossier public « ad-media »)
function AdExtra({ r, onDone }: { r: any; onDone: () => void }) {
  const { api } = useApp();
  const act = useAction();
  return (
    <div className="ad-extra">
      <h4>Aperçu</h4>
      <div className="ad-preview"><AdSlide ad={r as any} /></div>
      {r.rejection_reason && <p className="notice err">Refusée : {r.rejection_reason}</p>}
      <label className="btn">Téléverser une image ou une vidéo
        <input type="file" accept="image/*,video/mp4,video/webm" hidden onChange={async (e) => {
          const f = e.target.files?.[0]; if (!f) return;
          if (f.size > 25e6) { alert('Fichier trop lourd (25 Mo maximum)'); return; }
          const url = await act(() => api.uploadMedia!(f, 'ad-media'));
          if (url) { await act(() => api.update('ad_campaigns', { id: r.id }, { media_url: url, media_type: f.type.startsWith('video') ? 'video' : 'image' }), 'Création enregistrée'); onDone(); }
        }} /></label>
    </div>
  );
}

// Programme de diffusion par écran, tel que l'écran le recevra maintenant
function AdPreview({ stats, cities, stops }: { stats: any[]; cities: any[]; stops: any[] }) {
  const [screen, setScreen] = useState('tablet');
  const [city, setCity] = useState<string>(cities[0]?.id ?? '');
  const [stop, setStop] = useState<string>('');
  const now = new Date(); const dow = ((now.getDay() + 6) % 7) + 1; const hm = now.toTimeString().slice(0, 5);
  const today = now.toISOString().slice(0, 10);
  const list = stats.filter((c) => c.status === 'active' && c.approval === 'approved' && (c.target_screens ?? []).includes(screen)
    && (!c.target_cities?.length || c.target_cities.includes(city)) && (!c.target_stops?.length || (screen === 'avi_screen' && c.target_stops.includes(stop)))
    && (c.days ?? [1, 2, 3, 4, 5, 6, 7]).includes(dow) && String(c.starts_at) <= today && (!c.ends_at || String(c.ends_at) >= today)
    && (!c.time_from || !c.time_to || (c.time_from <= c.time_to ? hm >= c.time_from.slice(0, 5) && hm <= c.time_to.slice(0, 5) : hm >= c.time_from.slice(0, 5) || hm <= c.time_to.slice(0, 5)))
    && (!c.max_impressions || Number(c.impressions) < c.max_impressions));
  const tot = list.reduce((t, c) => t + (c.weight ?? 1), 0);
  return (
    <div className="ad-prev-wrap">
      <div className="row">
        <select value={screen} onChange={(e) => setScreen(e.target.value)} aria-label="Écran">{SCREENS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
        <select value={city} onChange={(e) => setCity(e.target.value)} aria-label="Ville">{cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        {screen === 'avi_screen' && <select value={stop} onChange={(e) => setStop(e.target.value)} aria-label="Station"><option value="">Toutes stations</option>
          {stops.filter((s) => s.is_hub && s.city_id === city).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
      </div>
      <p className="muted">{list.length} annonce(s) au programme maintenant ({hm}).</p>
      <div className="ad-grid">{list.map((c) => (
        <article key={c.id} className="card ad-card"><div className={'ad-preview ' + (screen === 'kiosk' ? 'kiosk' : screen === 'avi_screen' ? 'avi' : '')}><AdSlide ad={c as any} compact={screen !== "tablet"} /></div>
          <b>{c.title}</b><small className="muted">Part d’antenne {Math.round(100 * (c.weight ?? 1) / (tot || 1))} % · {c.duration_s} s · {c.impressions} diffusions</small></article>))}</div>
    </div>
  );
}

// ---------------------------------------------------------------------
// Facturation
// ---------------------------------------------------------------------
export function Billing() {
  const { api } = useApp();
  const act = useAction();
  const toast = useToast();
  const { cid } = useCompany();
  const inv = useQuery((a) => a.select('v_invoices', { eq: { company_id: cid }, order: 'issued_on', desc: true }), [cid], ['invoices']);
  const [month, setMonth] = useState(() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 7); });
  const [open, setOpen] = useState<any | null>(null);
  const gen = async () => {
    const n = await act(() => api.rpc('generate_invoices', { p_company: cid, p_month: month + '-01' }));
    if (n != null) { toast(n ? `${n} facture(s) générée(s)` : 'Rien à facturer pour ce mois'); inv.reload(); }
  };
  const rows = inv.data ?? [];
  return (
    <section className="page">
      <header className="page-head"><div><h1>Facturation</h1>
        <p className="muted">Factures mensuelles des partenaires (courses commandées en compte) et des annonceurs (diffusions de la régie). TVA du pays appliquée.</p></div>
        <div className="row"><input type="month" value={month} onChange={(e) => setMonth(e.target.value)} style={{ width: 'auto' }} aria-label="Mois" />
          <button className="btn primary" onClick={gen}>Générer les factures du mois</button></div></header>
      <div className="stats"><Stat label="Facturé TTC" value={money(rows.reduce((s, r) => s + Number(r.total_ttc), 0))} />
        <Stat label="À encaisser" value={money(rows.filter((r) => r.status === 'issued').reduce((s, r) => s + Number(r.total_ttc), 0))} />
        <Stat label="Factures" value={rows.length} /></div>
      <Table rows={inv.data} onRow={setOpen} empty="Aucune facture" cols={[{ key: 'number', label: 'N°' }, { key: 'client_name', label: 'Client' },
        { key: 'period_start', label: 'Période', render: (r) => `${r.period_start ?? ''} → ${r.period_end ?? ''}` }, { key: 'total_ht', label: 'HT', render: (r) => money(r.total_ht, r.currency) },
        { key: 'total_ttc', label: 'TTC', render: (r) => money(r.total_ttc, r.currency) }, { key: 'due_on', label: 'Échéance' },
        { key: 'status', label: 'Statut', render: (r) => <Badge v={r.status} map={{ draft: 'Brouillon', issued: 'Émise', paid: 'Payée', cancelled: 'Annulée' }} /> }]} />
      {open && <InvoiceView inv={open} onClose={() => { setOpen(null); inv.reload(); }} />}
    </section>
  );
}

function InvoiceView({ inv, onClose }: { inv: any; onClose: () => void }) {
  const { api, profile } = useApp();
  const act = useAction();
  const lines = useQuery((a) => a.select('invoice_lines', { eq: { invoice_id: inv.id } }), [inv.id]).data;
  const set = async (status: string) => { if (await act(() => api.update('invoices', { id: inv.id }, { status }), 'Facture mise à jour')) onClose(); };
  return (
    <Modal title={'Facture ' + inv.number} onClose={onClose} wide>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div><b>{profile?.company_name}</b><br /><span className="muted">Émise le {inv.issued_on} · échéance {inv.due_on}</span></div>
        <div style={{ textAlign: 'right' }}><b>{inv.client_name}</b><br /><span className="muted">{inv.client_email}</span></div>
      </div>
      <Table rows={lines} cols={[{ key: 'label', label: 'Désignation' }, { key: 'quantity', label: 'Qté' },
        { key: 'unit_price', label: 'PU HT', render: (r) => money(r.unit_price, inv.currency) }, { key: 'amount', label: 'Montant HT', render: (r) => money(r.amount, inv.currency) }]} />
      <div style={{ textAlign: 'right', lineHeight: 1.8 }}>Total HT : <b>{money(inv.total_ht, inv.currency)}</b><br />
        TVA {inv.vat_rate} % : <b>{money(inv.total_vat, inv.currency)}</b><br />Total TTC : <b style={{ fontSize: 20 }}>{money(inv.total_ttc, inv.currency)}</b></div>
      <div className="row no-print">
        {inv.status === 'draft' && <button className="btn primary" onClick={() => set('issued')}>Émettre</button>}
        {inv.status === 'issued' && <button className="btn primary" onClick={() => set('paid')}>Marquer payée</button>}
        {inv.status !== 'cancelled' && inv.status !== 'paid' && <button className="btn danger" onClick={() => set('cancelled')}>Annuler</button>}
        <span style={{ flex: 1 }} /><button className="btn" onClick={() => print()}>Imprimer / PDF</button>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------
// Comptabilité (plan SYSCOHADA simplifié)
// ---------------------------------------------------------------------
export function Accounting() {
  const { cid } = useCompany();
  const j = useQuery((a) => a.select('v_journal', { eq: { company_id: cid }, order: 'entry_date', desc: true, limit: 1000 }), [cid], ['payments']).data;
  const bal = useMemo(() => {
    const m = new Map<string, any>();
    for (const l of j ?? []) { const x = m.get(l.account) ?? { account: l.account, label: l.account_label, debit: 0, credit: 0 }; x.debit += Number(l.debit); x.credit += Number(l.credit); m.set(l.account, x); }
    return [...m.values()].sort((a, b) => a.account.localeCompare(b.account));
  }, [j]);
  const csv = () => {
    const rows = [['Date', 'Journal', 'Référence', 'Libellé', 'Compte', 'Intitulé', 'Débit', 'Crédit'], ...(j ?? []).map((l) => [l.entry_date, l.journal, l.reference ?? '', l.label, l.account, l.account_label, l.debit, l.credit])];
    const blob = new Blob(['\ufeff' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'journal-ride.csv'; a.click();
  };
  return (
    <section className="page">
      <header className="page-head"><div><h1>Comptabilité</h1>
        <p className="muted">Chaque encaissement Corail Pay est passé automatiquement : banque, commission Corail Pay, vente HT et TVA collectée. Export CSV pour votre logiciel comptable. Taux de TVA à valider avec votre expert-comptable.</p></div>
        <button className="btn" onClick={csv}>Exporter le journal (CSV)</button></header>
      <div className="card"><h2>Balance</h2><Table rows={bal} cols={[{ key: 'account', label: 'Compte' }, { key: 'label', label: 'Intitulé' },
        { key: 'debit', label: 'Débit', render: (r) => money(r.debit) }, { key: 'credit', label: 'Crédit', render: (r) => money(r.credit) },
        { key: 'solde', label: 'Solde', render: (r) => money(r.debit - r.credit) }]} /></div>
      <div className="card"><h2>Journal</h2><Table rows={j} cols={[{ key: 'entry_date', label: 'Date' }, { key: 'journal', label: 'Jnl' },
        { key: 'reference', label: 'Réf.' }, { key: 'label', label: 'Libellé' }, { key: 'account', label: 'Compte' },
        { key: 'debit', label: 'Débit', render: (r) => Number(r.debit) ? money(r.debit) : '' }, { key: 'credit', label: 'Crédit', render: (r) => Number(r.credit) ? money(r.credit) : '' }]} /></div>
    </section>
  );
}

// ---------------------------------------------------------------------
// Marketing (Mailchimp)
// ---------------------------------------------------------------------
export function Marketing() {
  const { api } = useApp();
  const act = useAction();
  const toast = useToast();
  const { cid } = useCompany();
  const aud = useQuery((a) => a.rpc('marketing_audience', { p_company: cid }, { set: true }), [cid]).data as any[] | null;
  const st = useQuery((a) => a.select('marketing_settings', { eq: { company_id: cid } }), [cid], ['marketing_settings']);
  const s = st.data?.[0];
  const save = async (v: any) => {
    const r = await act(() => s ? api.update('marketing_settings', { company_id: cid }, v) : api.insert('marketing_settings', { ...v, company_id: cid }), 'Paramètres enregistrés');
    if (r) st.reload();
  };
  const sync = async () => {
    if (api.mode === 'demo') {
      await act(() => api.update('marketing_settings', { company_id: cid }, { last_sync_at: new Date().toISOString(), last_sync_count: aud?.length ?? 0 }));
      toast(`Mode démo : ${aud?.length ?? 0} contacts seraient envoyés à Mailchimp`); st.reload(); return;
    }
    const r = await act(() => api.invoke('mailchimp-sync', { company_id: cid }));
    if (r) { toast(`${r.synced} contacts synchronisés avec Mailchimp`); st.reload(); }
  };
  const csv = () => {
    const rows = [['email', 'nom', 'ville', 'trajets', 'dernier_trajet'], ...(aud ?? []).map((r) => [r.email, r.full_name ?? '', r.city ?? '', r.trips, r.last_trip ?? ''])];
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map((r) => r.join(';')).join('\n')], { type: 'text/csv' })); a.download = 'audience-ride.csv'; a.click();
  };
  return (
    <section className="page">
      <header className="page-head"><div><h1>Marketing · Mailchimp</h1>
        <p className="muted">L’audience réunit les voyageurs qui ont accepté de recevoir vos offres (case à cocher dans l’app client). Elle est synchronisée vers votre audience Mailchimp, où vous créez et envoyez vos campagnes.</p></div>
        <div className="row"><button className="btn" onClick={csv}>Exporter (CSV)</button><button className="btn primary" onClick={sync} disabled={!s?.audience_id && api.mode !== 'demo'}>Synchroniser avec Mailchimp</button></div></header>
      <div className="stats"><Stat label="Contacts consentants" value={aud?.length ?? '…'} />
        <Stat label="Voyageurs actifs (1 trajet et +)" value={(aud ?? []).filter((r) => Number(r.trips) > 0).length} />
        <Stat label="Dernière synchronisation" value={s?.last_sync_at ? dateTime(s.last_sync_at) : '—'} sub={s?.last_sync_count != null ? s.last_sync_count + ' contacts' : undefined} /></div>
      <div className="grid2">
        <div className="card"><h2>Connexion Mailchimp</h2>
          <Form key={s?.audience_id ?? 'new'} initial={s ?? {}} onSubmit={save} fields={[{ key: 'mailchimp_server', label: 'Préfixe du serveur', help: 'ex. us21 (visible dans l’adresse de votre compte Mailchimp)' },
            { key: 'audience_id', label: 'Identifiant de l’audience', help: 'Mailchimp › Audience › Settings › Audience ID' }]} />
          <p className="muted" style={{ margin: 0 }}>La clé API Mailchimp est un secret du serveur (MAILCHIMP_API_KEY) : elle n’est jamais saisie dans la console.</p>
        </div>
        <div className="card"><h2>Audience</h2><Table rows={aud} empty="Aucun voyageur consentant pour l’instant" cols={[{ key: 'email', label: 'E-mail' }, { key: 'full_name', label: 'Nom' },
          { key: 'city', label: 'Ville' }, { key: 'trips', label: 'Trajets' }]} /></div>
      </div>
    </section>
  );
}

export { CHANNEL_LABEL, PURPOSE_LABEL };
