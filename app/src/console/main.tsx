import React, { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../shared/ui.css';
import {
  AppRoot, ConsoleLayout, Resource, useRoute, useQuery, useApp, useAction, Table, Badge, Stat,
  Modal, Form, opts, enumOpts, type NavItem,
} from '../shared/ui';
import { MapView } from '../shared/map';
import { StopsPage, STATUS, MODE_OPTS, fareFields, fareCols, passFields, passCols } from '../shared/network';
import { MODES, MODE_LABEL, ENERGY_LABEL, STATUS_LABEL, ROLE_LABEL, money, dateTime, time, today, PURPOSE_LABEL } from '../shared/labels';

const NAV: NavItem[] = [
  { id: 'tableau', label: 'Tableau de bord', icon: '◉' },
  { id: 'dispatching', label: 'Dispatching', icon: '⇆', group: 'Exploitation' },
  { id: 'flotte', label: 'Flotte', icon: '🚌', group: 'Exploitation' },
  { id: 'chauffeurs', label: 'Chauffeurs', icon: '🧑‍✈️', group: 'Exploitation' },
  { id: 'equipe', label: 'Équipe', icon: '👥', group: 'Exploitation' },
  { id: 'villes', label: 'Villes', icon: '🏙', group: 'Réseau' },
  { id: 'lignes', label: 'Lignes', icon: '〰', group: 'Réseau' },
  { id: 'arrets', label: 'Arrêts', icon: '📍', group: 'Réseau' },
  { id: 'tarifs', label: 'Tarifs', icon: '₣', group: 'Commercial' },
  { id: 'abonnements', label: 'Abonnements', icon: '🎫', group: 'Commercial' },
  { id: 'recettes', label: 'Recettes', icon: '≡', group: 'Commercial' },
];

function useCompany() {
  const { profile } = useApp();
  const cid: string = profile!.company_id;
  const links = useQuery((a) => a.select('company_cities', { eq: { company_id: cid } }), [cid], ['company_cities']).data;
  const ids = (links ?? []).map((l) => l.city_id);
  const cities = useQuery((a) => ids.length ? a.select('v_cities', { in: { id: ids }, order: 'name' }) : Promise.resolve([]), [ids.join()], ['cities']).data;
  return { cid, cities: links ? cities : null, isAdmin: profile!.role === 'company_admin' };
}

function App() {
  const [[page = 'tableau']] = useRoute();
  const { profile } = useApp();
  const P: Record<string, () => JSX.Element> = {
    tableau: Dashboard, dispatching: Dispatching, flotte: Fleet, chauffeurs: Drivers, equipe: Team, villes: Cities,
    lignes: Lines, arrets: Stops, tarifs: Fares, abonnements: Passes, recettes: Revenue,
  };
  const Page = P[page] ?? Dashboard;
  return <ConsoleLayout product="Console compagnie" subtitle={profile?.company_name} nav={NAV} route={page}><Page /></ConsoleLayout>;
}

// ---------------------------------------------------------------------
function Dashboard() {
  const { cid, cities } = useCompany();
  const k = useQuery((a) => a.rpc('company_kpis', { p_company: cid }), [cid], ['payments', 'vehicles', 'ride_requests']).data;
  const veh = useQuery((a) => a.select('vehicles', { eq: { company_id: cid } }), [cid], ['vehicles']).data;
  const lines = useQuery((a) => a.select('v_lines', { eq: { company_id: cid } }), [cid], ['lines']).data;
  const ls = useQuery((a) => a.select('v_line_stops', { order: 'seq' }), [], ['line_stops']).data;
  const asg = useQuery((a) => a.select('v_assignments', { eq: { company_id: cid, status: 'in_progress' } }), [cid], ['assignments']).data;
  const c = cities?.[0];
  const mapLines = (lines ?? []).map((l) => ({ id: l.id, color: l.color, label: 'Ligne ' + l.code,
    points: (ls ?? []).filter((s) => s.line_id === l.id).map((s) => [s.lat, s.lng] as [number, number]) }));
  const live = (veh ?? []).filter((v) => v.last_lat && v.status === 'in_service')
    .map((v) => ({ id: v.id, lat: v.last_lat, lng: v.last_lng, kind: 'vehicle' as const, text: v.fleet_number.replace(/^R./, ''),
      color: v.mode === 'taxi' ? '#2f7fc1' : v.mode === 'navette' ? '#d4a017' : '#3f9446', label: `${v.fleet_number} · ${v.battery_pct ?? '—'} %` }));
  return (
    <section className="page">
      <header className="page-head"><div><h1>Tableau de bord</h1><p className="muted">Aujourd’hui, en temps réel.</p></div></header>
      <div className="stats">
        <Stat label="Recettes du jour" value={money(k?.revenue)} />
        <Stat label="Validations" value={k?.validations ?? '…'} />
        <Stat label="Véhicules en service" value={k ? `${k.vehicles_in_service} / ${k.vehicles_total}` : '…'} />
        <Stat label="Services du jour" value={k?.assignments_today ?? '…'} />
        <Stat label="Courses en attente" value={k?.rides_waiting ?? '…'} />
      </div>
      <div className="grid2">
        <div className="card"><h2>Carte du réseau</h2>
          {c ? <MapView center={[c.lat, c.lng]} zoom={13} lines={mapLines} points={live} height={380} fit /> : <p className="muted">Aucune ville exploitée.</p>}
        </div>
        <div className="card"><h2>En service</h2>
          <Table rows={asg} empty="Aucun service en cours" cols={[
            { key: 'fleet_number', label: 'Véhicule' }, { key: 'driver_name', label: 'Chauffeur' },
            { key: 'line_code', label: 'Ligne', render: (r) => r.line_code ? <span className="pill" style={{ background: r.line_color }}>{r.line_code}</span> : MODE_LABEL[r.vehicle_mode] },
            { key: 'passengers', label: 'Voyageurs' }, { key: 'started_at', label: 'Depuis', render: (r) => time(r.started_at) }]} />
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------
function Dispatching() {
  const { api } = useApp();
  const act = useAction();
  const { cid } = useCompany();
  const [day, setDay] = useState(today());
  const start = new Date(day + 'T00:00:00'), end = new Date(start.getTime() + 86400000);
  const asg = useQuery((a) => a.select('v_assignments', { eq: { company_id: cid }, gte: { starts_at: start.toISOString() }, order: 'starts_at' }), [cid, day], ['assignments']);
  const rows = (asg.data ?? []).filter((r) => new Date(r.starts_at) < end);
  const drivers = useQuery((a) => a.select('v_drivers', { eq: { company_id: cid, status: 'active' } }), [cid]).data;
  const veh = useQuery((a) => a.select('vehicles', { eq: { company_id: cid }, order: 'fleet_number' }), [cid], ['vehicles']).data;
  const lines = useQuery((a) => a.select('lines', { eq: { company_id: cid }, order: 'code' }), [cid]).data;
  const rides = useQuery((a) => a.select('v_rides', { eq: { status: 'requested' }, order: 'requested_at' }), [], ['ride_requests']).data;
  const [edit, setEdit] = useState<any | null>(null);
  const fields = [
    { key: 'driver_id', label: 'Chauffeur', type: 'select' as const, required: true,
      options: (drivers ?? []).map((d) => ({ value: d.id, label: `${d.full_name} · ${(d.modes ?? []).map((m: string) => MODE_LABEL[m]).join('/')}` })) },
    { key: 'vehicle_id', label: 'Véhicule', type: 'select' as const, required: true,
      options: (veh ?? []).filter((v) => v.status !== 'maintenance' && v.status !== 'out_of_service')
        .map((v) => ({ value: v.id, label: `${v.fleet_number} · ${MODE_LABEL[v.mode]}` })) },
    { key: 'line_id', label: 'Ligne (bus, tram, train)', type: 'select' as const, options: (lines ?? []).map((l) => ({ value: l.id, label: `${l.code} · ${l.name}` })) },
    { key: 'starts_at', label: 'Début', type: 'datetime' as const, required: true },
    { key: 'ends_at', label: 'Fin', type: 'datetime' as const, required: true },
    { key: 'status', label: 'Statut', type: 'select' as const, options: enumOpts(STATUS_LABEL, ['planned', 'in_progress', 'completed', 'cancelled']) }];
  const save = async (v: any) => {
    const r = await act(() => edit.id ? api.update('assignments', { id: edit.id }, v) : api.insert('assignments', { ...v, company_id: cid }), 'Service enregistré');
    if (r) { setEdit(null); asg.reload(); }
  };
  const newOne = () => setEdit({ starts_at: new Date(day + 'T05:30:00').toISOString(), ends_at: new Date(day + 'T13:30:00').toISOString(), status: 'planned' });
  return (
    <section className="page">
      <header className="page-head"><div><h1>Dispatching</h1><p className="muted">Affectez un chauffeur et un véhicule à une ligne ou à un service à la demande.</p></div>
        <div className="row"><input type="date" value={day} onChange={(e) => setDay(e.target.value)} style={{ width: 'auto' }} aria-label="Jour" />
          <button className="btn primary" onClick={newOne}>+ Nouveau service</button></div></header>
      <Table rows={asg.data ? rows : null} onRow={setEdit} empty="Aucun service ce jour-là" cols={[
        { key: 'starts_at', label: 'Horaire', render: (r) => `${time(r.starts_at)} – ${time(r.ends_at)}` },
        { key: 'driver_name', label: 'Chauffeur' }, { key: 'fleet_number', label: 'Véhicule' },
        { key: 'line_code', label: 'Ligne', render: (r) => r.line_code ? <span className="pill" style={{ background: r.line_color }}>{r.line_code}</span> : MODE_LABEL[r.vehicle_mode] + ' à la demande' },
        { key: 'passengers', label: 'Voyageurs' }, { key: 'status', label: 'Statut', render: (r) => <Badge v={r.status} /> }]} />
      <div className="card"><h2>Courses en attente d’un chauffeur</h2>
        <Table rows={rides} empty="Aucune course en attente" cols={[
          { key: 'requested_at', label: 'Demandée', render: (r) => time(r.requested_at) }, { key: 'mode', label: 'Mode', render: (r) => MODE_LABEL[r.mode] },
          { key: 'pickup_label', label: 'Départ' }, { key: 'dropoff_label', label: 'Arrivée' },
          { key: 'distance_km', label: 'Distance', render: (r) => r.distance_km + ' km' }, { key: 'quoted_amount', label: 'Prix', render: (r) => money(r.quoted_amount) }]} />
        <p className="muted" style={{ marginBottom: 0 }}>Les chauffeurs de taxi en service voient ces courses dans leur app et les acceptent.</p>
      </div>
      {edit && <Modal title={edit.id ? 'Modifier le service' : 'Nouveau service'} onClose={() => setEdit(null)} wide>
        <Form fields={fields} initial={edit} onSubmit={save} />
      </Modal>}
    </section>
  );
}

function Fleet() {
  const { cid, cities } = useCompany();
  return <Resource title="Flotte" intro="Bus, taxis, navettes et rames de la compagnie. Le niveau de batterie et la position sont remontés par l’app chauffeur."
    view="vehicles" table="vehicles" filter={{ company_id: cid }} order="fleet_number" defaults={{ company_id: cid, status: 'available', energy: 'electric' }}
    cols={[{ key: 'fleet_number', label: 'N° de parc' }, { key: 'mode', label: 'Mode', render: (r) => MODE_LABEL[r.mode] },
      { key: 'model', label: 'Modèle' }, { key: 'energy', label: 'Énergie', render: (r) => ENERGY_LABEL[r.energy] },
      { key: 'capacity', label: 'Places' }, { key: 'battery_pct', label: 'Batterie', render: (r) => r.battery_pct != null ? r.battery_pct + ' %' : '—' },
      { key: 'last_seen_at', label: 'Dernière position', render: (r) => dateTime(r.last_seen_at) },
      { key: 'status', label: 'Statut', render: (r) => <Badge v={r.status} /> }]}
    fields={[{ key: 'fleet_number', label: 'N° de parc', required: true }, { key: 'mode', label: 'Mode', type: 'select', options: MODE_OPTS, required: true },
      { key: 'city_id', label: 'Ville', type: 'select', options: opts(cities) }, { key: 'plate', label: 'Immatriculation' },
      { key: 'model', label: 'Modèle' }, { key: 'energy', label: 'Énergie', type: 'select', options: enumOpts(ENERGY_LABEL) },
      { key: 'capacity', label: 'Places', type: 'number' }, { key: 'battery_pct', label: 'Batterie (%)', type: 'number' },
      { key: 'status', label: 'Statut', type: 'select', options: enumOpts(STATUS_LABEL, ['available', 'in_service', 'maintenance', 'out_of_service']) }]} />;
}

function Drivers() {
  const { api } = useApp();
  const act = useAction();
  const { cid, isAdmin } = useCompany();
  const d = useQuery((a) => a.select('v_drivers', { eq: { company_id: cid }, order: 'full_name' }), [cid], ['drivers']);
  const [edit, setEdit] = useState<any | null>(null);
  const F = [
    { key: 'full_name', label: 'Nom complet', required: true, readOnly: !!edit?.id },
    { key: 'email', label: 'E-mail (identifiant)', type: 'email' as const, required: true, hidden: !!edit?.id },
    { key: 'license_no', label: 'N° de permis / brevet' }, { key: 'license_expiry', label: 'Expiration', type: 'date' as const },
    { key: 'status', label: 'Statut', type: 'select' as const, options: STATUS },
    { key: 'modes', label: 'Métier(s)', type: 'multi' as const, options: MODE_OPTS, help: 'Détermine l’interface de l’app chauffeur : bus, taxi, navette ou train' }];
  const save = async (v: any) => {
    const r = await act(async () => {
      if (edit.id) return api.update('drivers', { id: edit.id }, { license_no: v.license_no, license_expiry: v.license_expiry, status: v.status, modes: v.modes });
      const uid = await api.invite(v.email, v.full_name, 'driver', cid);
      return api.insert('drivers', { id: uid, company_id: cid, modes: v.modes, license_no: v.license_no, license_expiry: v.license_expiry, status: v.status ?? 'active' });
    }, edit.id ? 'Chauffeur mis à jour' : 'Chauffeur invité');
    if (r) { setEdit(null); d.reload(); }
  };
  return (
    <section className="page">
      <header className="page-head"><div><h1>Chauffeurs</h1><p className="muted">Chaque chauffeur reçoit un accès à l’app chauffeur, adaptée à son métier.</p></div>
        {isAdmin && <button className="btn primary" onClick={() => setEdit({ modes: ['bus'], status: 'active' })}>+ Ajouter un chauffeur</button>}</header>
      <Table rows={d.data} onRow={isAdmin ? setEdit : undefined} cols={[{ key: 'full_name', label: 'Nom' }, { key: 'phone', label: 'Téléphone' },
        { key: 'modes', label: 'Métier', render: (r) => (r.modes ?? []).map((m: string) => MODE_LABEL[m]).join(', ') },
        { key: 'license_no', label: 'Permis' }, { key: 'license_expiry', label: 'Expire le' },
        { key: 'status', label: 'Statut', render: (r) => <Badge v={r.status} /> }]} />
      {edit && <Modal title={edit.id ? edit.full_name : 'Nouveau chauffeur'} onClose={() => setEdit(null)} wide><Form fields={F} initial={edit} onSubmit={save} /></Modal>}
    </section>
  );
}

function Team() {
  const { api } = useApp();
  const act = useAction();
  const { cid, isAdmin } = useCompany();
  const t = useQuery((a) => a.select('v_profiles', { eq: { company_id: cid } }), [cid], ['profiles']);
  const [inv, setInv] = useState(false);
  return (
    <section className="page">
      <header className="page-head"><div><h1>Équipe</h1><p className="muted">Administrateurs et régulateurs ayant accès à cette console.</p></div>
        {isAdmin && <button className="btn primary" onClick={() => setInv(true)}>+ Inviter</button>}</header>
      <Table rows={(t.data ?? []).filter((p) => p.role !== 'driver')} cols={[{ key: 'full_name', label: 'Nom' }, { key: 'email', label: 'E-mail' },
        { key: 'role', label: 'Rôle', render: (r) => ROLE_LABEL[r.role] }]} />
      {inv && <Modal title="Inviter un membre" onClose={() => setInv(false)}>
        <Form fields={[{ key: 'full_name', label: 'Nom', required: true }, { key: 'email', label: 'E-mail', type: 'email', required: true },
          { key: 'role', label: 'Rôle', type: 'select', required: true, options: enumOpts(ROLE_LABEL, ['company_admin', 'dispatcher']) }]}
          onSubmit={async (v) => { if (await act(() => api.invite(v.email, v.full_name, v.role, cid), 'Invitation envoyée')) { setInv(false); t.reload(); } }} />
      </Modal>}
    </section>
  );
}

// ---------------------------------------------------------------------
function Cities() {
  const { api } = useApp();
  const act = useAction();
  const { cid, cities, isAdmin } = useCompany();
  const countries = useQuery((a) => a.select('countries')).data;
  const [edit, setEdit] = useState<any | null>(null);
  const save = async (v: any) => {
    const r = await act(() => api.insert('cities', { ...v, created_by_company: cid, status: 'draft' }), 'Ville proposée à Corail LLC');
    if (r) setEdit(null);
  };
  return (
    <section className="page">
      <header className="page-head"><div><h1>Villes</h1><p className="muted">Villes que la compagnie exploite. Une nouvelle ville est créée en brouillon, puis activée par Corail LLC.</p></div>
        {isAdmin && <button className="btn primary" onClick={() => setEdit({ country_id: countries?.[0]?.id })}>+ Nouvelle ville</button>}</header>
      <Table rows={cities} cols={[{ key: 'name', label: 'Ville' }, { key: 'country_name', label: 'Pays' }, { key: 'stops_count', label: 'Arrêts' },
        { key: 'lines_count', label: 'Lignes' }, { key: 'status', label: 'Statut', render: (r) => <Badge v={r.status} /> }]} />
      {edit && <Modal title="Nouvelle ville" onClose={() => setEdit(null)}>
        <Form initial={edit} onSubmit={save} submitLabel="Créer en brouillon" fields={[{ key: 'name', label: 'Nom', required: true },
          { key: 'country_id', label: 'Pays', type: 'select', options: opts(countries), required: true },
          { key: 'lat', label: 'Latitude du centre', type: 'number', required: true }, { key: 'lng', label: 'Longitude du centre', type: 'number', required: true }]} />
      </Modal>}
    </section>
  );
}

function Stops() {
  const { cities } = useCompany();
  return <StopsPage cities={cities} intro="Arrêts des villes exploitées. Cliquez sur la carte pour en créer un." />;
}

function Lines() {
  const { api } = useApp();
  const act = useAction();
  const { cid, cities } = useCompany();
  const l = useQuery((a) => a.select('v_lines', { eq: { company_id: cid }, order: 'code' }), [cid], ['lines', 'line_stops']);
  const [edit, setEdit] = useState<any | null>(null);
  const [route, setRoute] = useState<any | null>(null);
  const F = [{ key: 'code', label: 'Indice', required: true }, { key: 'name', label: 'Nom', required: true },
    { key: 'city_id', label: 'Ville', type: 'select' as const, options: opts(cities), required: true },
    { key: 'mode', label: 'Mode', type: 'select' as const, options: enumOpts(MODE_LABEL, ['bus', 'tram', 'train', 'navette']), required: true },
    { key: 'color', label: 'Couleur', type: 'color' as const },
    { key: 'headway_peak_min', label: 'Fréquence en pointe (min)', type: 'number' as const },
    { key: 'headway_offpeak_min', label: 'Fréquence en creux (min)', type: 'number' as const },
    { key: 'first_departure', label: 'Premier départ', type: 'time' as const }, { key: 'last_departure', label: 'Dernier départ', type: 'time' as const },
    { key: 'status', label: 'Statut', type: 'select' as const, options: STATUS }];
  const save = async (v: any) => {
    const r = await act(() => edit.id ? api.update('lines', { id: edit.id }, v) : api.insert('lines', { ...v, company_id: cid }), 'Ligne enregistrée');
    if (r) { setEdit(null); l.reload(); }
  };
  return (
    <section className="page">
      <header className="page-head"><div><h1>Lignes</h1><p className="muted">Créez une ligne, puis définissez son tracé arrêt par arrêt.</p></div>
        <button className="btn primary" onClick={() => setEdit({ mode: 'bus', color: '#3f9446', status: 'draft', city_id: cities?.[0]?.id, headway_peak_min: 10, headway_offpeak_min: 20, first_departure: '05:30', last_departure: '21:30' })}>+ Nouvelle ligne</button></header>
      <Table rows={l.data} onRow={setEdit} cols={[{ key: 'code', label: 'Ligne', render: (r) => <span className="pill" style={{ background: r.color }}>{r.code}</span> },
        { key: 'name', label: 'Nom' }, { key: 'city_name', label: 'Ville' }, { key: 'mode', label: 'Mode', render: (r) => MODE_LABEL[r.mode] },
        { key: 'stops_count', label: 'Arrêts' }, { key: 'length_km', label: 'Longueur', render: (r) => r.length_km ? r.length_km + ' km' : '—' },
        { key: 'headway_peak_min', label: 'Pointe', render: (r) => r.headway_peak_min + ' min' },
        { key: 'status', label: 'Statut', render: (r) => <Badge v={r.status} /> },
        { key: 'act', label: '', render: (r) => <button className="btn sm" onClick={(e) => { e.stopPropagation(); setRoute(r); }}>Tracé</button> }]} />
      {edit && <Modal title={edit.id ? 'Ligne ' + edit.code : 'Nouvelle ligne'} onClose={() => setEdit(null)} wide>
        <Form fields={F} initial={edit} onSubmit={save}
          onDelete={edit.id ? async () => { if (confirm('Supprimer la ligne et son tracé ?') && await act(() => api.remove('lines', { id: edit.id }).then(() => 1), 'Ligne supprimée')) { setEdit(null); l.reload(); } } : undefined} />
      </Modal>}
      {route && <RouteEditor line={route} onClose={() => { setRoute(null); l.reload(); }} />}
    </section>
  );
}

function RouteEditor({ line, onClose }: { line: any; onClose: () => void }) {
  const { api } = useApp();
  const act = useAction();
  const stops = useQuery((a) => a.select('stops', { eq: { city_id: line.city_id }, order: 'name' }), [line.city_id]).data;
  const cur = useQuery((a) => a.select('line_stops', { eq: { line_id: line.id }, order: 'seq' }), [line.id]).data;
  const [seq, setSeq] = useState<any[] | null>(null);
  const list = seq ?? cur?.map((s) => ({ stop_id: s.stop_id, km: s.km, minutes: s.minutes })) ?? null;
  const byId = useMemo(() => Object.fromEntries((stops ?? []).map((s) => [s.id, s])), [stops]);
  const set = (i: number, k: string, v: any) => setSeq(list!.map((x, j) => j === i ? { ...x, [k]: v } : x));
  const move = (i: number, d: number) => { const a = [...list!]; const [x] = a.splice(i, 1); a.splice(i + d, 0, x); setSeq(a); };
  const add = (id: string) => {
    if (!id) return;
    const last = list!.at(-1); const s = byId[id]; const p = last && byId[last.stop_id];
    const km = p ? Math.round((Number(last!.km) + dist(p, s)) * 100) / 100 : 0;
    setSeq([...list!, { stop_id: id, km, minutes: p ? Math.round(Number(last!.minutes) + (km - Number(last!.km)) * 2.2) : 0 }]);
  };
  const save = async () => {
    const r = await act(async () => {
      await api.remove('line_stops', { line_id: line.id });
      if (list!.length) await api.insert('line_stops', list!.map((x, i) => ({ line_id: line.id, seq: i, stop_id: x.stop_id, km: Number(x.km), minutes: Number(x.minutes) })));
      return true;
    }, 'Tracé enregistré');
    if (r) onClose();
  };
  const c = stops?.[0];
  return (
    <Modal title={`Tracé · ligne ${line.code}`} onClose={onClose} wide>
      {c && list && <MapView center={[c.lat, c.lng]} height={260} fit
        lines={[{ id: 'l', color: line.color, points: list.map((x) => [byId[x.stop_id]?.lat, byId[x.stop_id]?.lng] as [number, number]).filter((p) => p[0]) }]}
        points={(stops ?? []).map((s) => ({ id: s.id, lat: s.lat, lng: s.lng, label: s.name, kind: list.some((x) => x.stop_id === s.id) ? 'hub' : 'stop', color: line.color }))}
        onPoint={add} />}
      {!list && <p className="muted">Chargement du tracé…</p>}
      <p className="muted" style={{ margin: 0 }}>Cliquez sur un arrêt de la carte ou choisissez-le dans la liste pour l’ajouter en bout de ligne. Les km sont estimés à vol d’oiseau ×1,3 ; corrigez-les si besoin.</p>
      <div className="table-wrap"><table>
        <thead><tr><th>#</th><th>Arrêt</th><th>Km</th><th>Minutes</th><th></th></tr></thead>
        <tbody>{(list ?? []).map((x, i) => (
          <tr key={i}><td>{i + 1}</td><td>{byId[x.stop_id]?.name ?? '…'}</td>
            <td><input type="number" step="0.01" value={x.km} onChange={(e) => set(i, 'km', e.target.value)} style={{ width: 90 }} /></td>
            <td><input type="number" value={x.minutes} onChange={(e) => set(i, 'minutes', e.target.value)} style={{ width: 80 }} /></td>
            <td className="row"><button className="btn sm" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
              <button className="btn sm" disabled={i === list!.length - 1} onClick={() => move(i, 1)}>↓</button>
              <button className="btn sm danger" onClick={() => setSeq(list!.filter((_, j) => j !== i))}>×</button></td></tr>))}
        </tbody></table></div>
      <div className="row">
        <select onChange={(e) => { add(e.target.value); e.target.value = ''; }} style={{ maxWidth: 320 }} aria-label="Ajouter un arrêt">
          <option value="">+ Ajouter un arrêt…</option>
          {(stops ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <span style={{ flex: 1 }} />
        <button className="btn primary" onClick={save} disabled={!list}>Enregistrer le tracé</button>
      </div>
    </Modal>
  );
}
const dist = (a: any, b: any) => {
  const R = 6371, t = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * t / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin((b.lng - a.lng) * t / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h)) * 1.3;
};

// ---------------------------------------------------------------------
function Fares() {
  const { cid, cities } = useCompany();
  const ids = (cities ?? []).map((c) => c.id);
  const ref = useQuery((a) => ids.length ? a.select('v_fare_policies', { eq: { company_id: null }, in: { city_id: ids } }) : Promise.resolve([]), [ids.join()]).data;
  return (
    <section className="page">
      <Resource title="Tarifs de la compagnie" intro="Vos tarifs remplacent le tarif de référence de la ville pour vos services. Laissez vide pour appliquer le tarif de la ville."
        view="v_fare_policies" table="fare_policies" filter={{ company_id: cid }} defaults={{ company_id: cid, fare_type: 'flat', transfer_window_min: 90, status: 'active' }}
        cols={fareCols} fields={fareFields(cities)} />
      <div className="card"><h2>Tarifs de référence des villes (fixés par Corail)</h2><Table rows={ref} cols={fareCols} /></div>
    </section>
  );
}

function Passes() {
  const { cid, cities } = useCompany();
  return <Resource title="Abonnements" intro="Abonnements vendus dans l’app client et valables sur votre réseau."
    view="v_pass_products" table="pass_products" filter={{ company_id: cid }} defaults={{ company_id: cid, status: 'active', modes: ['bus'] }}
    cols={passCols} fields={passFields(cities)} />;
}

function Revenue() {
  const { cid } = useCompany();
  const p = useQuery((a) => a.select('v_payments', { eq: { company_id: cid }, order: 'created_at', desc: true, limit: 300 }), [cid], ['payments']).data;
  const v = useQuery((a) => a.select('v_validations', { eq: { company_id: cid }, order: 'validated_at', desc: true, limit: 300 }), [cid], ['validations']).data;
  const ok = (p ?? []).filter((x) => x.status === 'succeeded');
  return (
    <section className="page">
      <header className="page-head"><div><h1>Recettes</h1><p className="muted">Tous les encaissements passent par Corail Pay.</p></div></header>
      <div className="stats"><Stat label="Encaissé" value={money(ok.reduce((s, x) => s + Number(x.amount), 0))} sub={ok.length + ' paiements'} />
        <Stat label="Validations" value={v?.length ?? '…'} sub={`dont ${(v ?? []).filter((x) => x.kind === 'transfer').length} correspondances`} /></div>
      <div className="grid2">
        <div className="card"><h2>Paiements</h2><Table rows={p} cols={[{ key: 'created_at', label: 'Date', render: (r) => dateTime(r.created_at) },
          { key: 'purpose', label: 'Motif', render: (r) => PURPOSE_LABEL[r.purpose] }, { key: 'amount', label: 'Montant', render: (r) => money(r.amount, r.currency) },
          { key: 'status', label: 'Statut', render: (r) => <Badge v={r.status} /> }]} /></div>
        <div className="card"><h2>Validations</h2><Table rows={v} cols={[{ key: 'validated_at', label: 'Heure', render: (r) => dateTime(r.validated_at) },
          { key: 'line_code', label: 'Ligne' }, { key: 'fleet_number', label: 'Véhicule' },
          { key: 'kind', label: 'Type', render: (r) => ({ pass: 'Abonnement', first: 'Billet', transfer: 'Correspondance' } as any)[r.kind] }]} /></div>
      </div>
    </section>
  );
}

createRoot(document.getElementById('root')!).render(
  <AppRoot roles={['company_admin', 'dispatcher']} appName="Console compagnie"><App /></AppRoot>,
);
