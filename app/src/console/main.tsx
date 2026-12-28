import React, { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../shared/ui.css';
import {
  AppRoot, ConsoleLayout, Resource, useRoute, useQuery, useApp, useAction, useToast, Table, Badge, Stat,
  Modal, Form, opts, enumOpts, type NavItem,
} from '../shared/ui';
import { MapView } from '../shared/map';
import { StopsPage, RouteEditor, NetworkMap, STATUS, MODE_OPTS, fareFields, fareCols, passFields, passCols } from '../shared/network';
import { OwnerVehicles, Applications, Insurance, DriverRisk } from './compliance';
import { useCompany, pickCompany, livePoints, OpsRoom, Devices, Partners, Intercity, Stations, Ads, Billing, Accounting, Marketing } from './modules';
import { MODES, MODE_LABEL, ENERGY_LABEL, STATUS_LABEL, ROLE_LABEL, money, dateTime, time, today, PURPOSE_LABEL, fmtDate } from '../shared/labels';

const NAV: NavItem[] = [
  { id: 'tableau', label: 'Tableau de bord', icon: '◉' },
  { id: 'salle', label: 'Salle de contrôle', icon: '⛶' },
  { id: 'dispatching', label: 'Dispatching', icon: '⇆', group: 'Exploitation' },
  { id: 'flotte', label: 'Flotte', icon: '🚌', group: 'Exploitation' },
  { id: 'chauffeurs', label: 'Chauffeurs', icon: '🧑‍✈️', group: 'Exploitation' },
  { id: 'paie', label: 'Paie des chauffeurs', icon: '💸', group: 'Exploitation' },
  { id: 'assurances', label: 'Assurances et sinistres', icon: '🛡', group: 'Exploitation' },
  { id: 'risque', label: 'Risque chauffeurs', icon: '⚠', group: 'Exploitation' },
  { id: 'equipe', label: 'Équipe', icon: '👥', group: 'Exploitation' },
  { id: 'equipements', label: 'Équipements', icon: '📟', group: 'Exploitation' },
  { id: 'partenaires', label: 'Partenaires et bornes', icon: '🏨', group: 'Exploitation' },
  { id: 'villes', label: 'Villes', icon: '🏙', group: 'Réseau' },
  { id: 'lignes', label: 'Lignes', icon: '〰', group: 'Réseau' },
  { id: 'arrets', label: 'Arrêts', icon: '📍', group: 'Réseau' },
  { id: 'stations', label: 'Stations et AVI', icon: '🖥', group: 'Réseau' },
  { id: 'grandes-lignes', label: 'Train et autocar', icon: '🚆', group: 'Réseau' },
  { id: 'tarifs', label: 'Tarifs', icon: '₣', group: 'Commercial' },
  { id: 'abonnements', label: 'Abonnements', icon: '🎫', group: 'Commercial' },
  { id: 'recettes', label: 'Recettes', icon: '≡', group: 'Commercial' },
  { id: 'regie', label: 'Régie publicitaire', icon: '📣', group: 'Commercial' },
  { id: 'marketing', label: 'Marketing', icon: '✉', group: 'Commercial' },
  { id: 'facturation', label: 'Facturation', icon: '🧾', group: 'Gestion' },
  { id: 'comptabilite', label: 'Comptabilité', icon: '📒', group: 'Gestion' },
];

function App() {
  const [[page = 'tableau']] = useRoute();
  const { profile } = useApp();
  const P: Record<string, () => JSX.Element> = {
    tableau: Dashboard, dispatching: Dispatching, flotte: Fleet, chauffeurs: Drivers, paie: DriverPay, equipe: Team, villes: Cities,
    lignes: Lines, arrets: Stops, tarifs: Fares, abonnements: Passes, recettes: Revenue,
    equipements: Devices, partenaires: Partners, stations: Stations, 'grandes-lignes': Intercity, regie: Ads,
    marketing: Marketing, facturation: Billing, comptabilite: Accounting, assurances: Insurance, risque: DriverRisk,
  };
  const { cid, isSuper, companies } = useCompany();
  if (!cid) return <div className="muted pad">Chargement…</div>;
  if (page === 'salle') return <OpsRoom />;
  const Page = P[page] ?? Dashboard;
  const cur = companies.find((c: any) => c.id === cid);
  return <ConsoleLayout product="Console compagnie" subtitle={isSuper ? (cur?.name ?? '') + ' · super administrateur' : profile?.company_name} nav={NAV} route={page}>
    {isSuper && <div className="co-pick"><label>Compagnie pilotée
      <select value={cid} onChange={(e) => pickCompany(e.target.value)} aria-label="Compagnie pilotée">
        {companies.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <small className="muted">Super administrateur : vous pilotez toutes les compagnies et toutes les villes.</small></div>}
    <Page key={cid} /></ConsoleLayout>;
}

// ---------------------------------------------------------------------
function Dashboard() {
  const { cid, cities } = useCompany();
  const k = useQuery((a) => a.rpc('company_kpis', { p_company: cid }), [cid], ['payments', 'vehicles', 'ride_requests']).data;
  const veh = useQuery((a) => a.select('v_live_vehicles', { eq: { company_id: cid } }), [cid], ['vehicles', 'assignments']).data;
  const lines = useQuery((a) => a.select('v_lines', { eq: { company_id: cid } }), [cid], ['lines']).data;
  const ls = useQuery((a) => a.select('v_line_stops', { order: 'seq' }), [], ['line_stops']).data;
  const asg = useQuery((a) => a.select('v_assignments', { eq: { company_id: cid, status: 'in_progress' } }), [cid], ['assignments']).data;
  const [city, setCity] = useState('');
  const c = cities?.find((x) => x.id === city) ?? cities?.[0];
  const mapLines = (lines ?? []).filter((l) => !c || l.city_id === c.id).map((l) => ({ id: l.id, color: l.color, label: 'Ligne ' + l.code,
    points: (ls ?? []).filter((s) => s.line_id === l.id).map((s) => [s.lat, s.lng] as [number, number]) }));
  const live = livePoints((veh ?? []).filter((v) => !c || !v.city_id || v.city_id === c.id));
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
        <div className="card"><div className="row-h"><h2>Carte du réseau</h2>
          {(cities?.length ?? 0) > 1 && <select value={c?.id ?? ''} onChange={(e) => setCity(e.target.value)} style={{ width: 'auto' }} aria-label="Ville affichée">
            {cities!.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</div>
          {c ? <MapView key={c.id} center={[c.lat, c.lng]} zoom={13} lines={mapLines} points={live} height={380} fit /> : <p className="muted">Aucune ville exploitée.</p>}
        </div>
        <div className="card"><h2>En service</h2>
          <Table rows={asg} empty="Aucun service en cours" cols={[
            { key: 'call_sign', label: 'Indicatif', render: (r) => <b>{r.call_sign}</b> }, { key: 'fleet_number', label: 'Véhicule' }, { key: 'driver_name', label: 'Chauffeur' },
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
        { key: 'driver_name', label: 'Chauffeur', render: (r) => <><b>{r.call_sign}</b> {r.driver_name}</> }, { key: 'fleet_number', label: 'Véhicule' },
        { key: 'line_code', label: 'Ligne', render: (r) => r.line_code ? <span className="pill" style={{ background: r.line_color }}>{r.line_code}</span> : MODE_LABEL[r.vehicle_mode] + ' à la demande' },
        { key: 'passengers', label: 'Voyageurs' }, { key: 'status', label: 'Statut', render: (r) => <Badge v={r.status} /> }]} />
      <div className="card"><h2>Courses en attente d’un chauffeur</h2>
        <Table rows={rides} empty="Aucune course en attente" cols={[
          { key: 'requested_at', label: 'Demandée', render: (r) => time(r.requested_at) }, { key: 'source', label: 'Origine', render: (r) => r.source === 'kiosk' ? 'Borne · ' + (r.client_name ?? '') : 'App' },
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
  return <section className="page"><OwnerVehicles /><Resource title="Flotte" intro="Bus, taxis, navettes et rames de la compagnie. Le niveau de batterie et la position sont remontés par l’app chauffeur."
    view="vehicles" table="vehicles" filter={{ company_id: cid }} order="fleet_number" defaults={{ company_id: cid, status: 'available', energy: 'electric' }}
    cols={[{ key: 'fleet_number', label: 'N° de parc' }, { key: 'mode', label: 'Mode', render: (r) => MODE_LABEL[r.mode] },
      { key: 'model', label: 'Modèle' }, { key: 'energy', label: 'Énergie', render: (r) => ENERGY_LABEL[r.energy] },
      { key: 'capacity', label: 'Places' }, { key: 'battery_pct', label: 'Batterie', render: (r) => r.battery_pct != null ? r.battery_pct + ' %' : '—' },
      { key: 'last_seen_at', label: 'Dernière position', render: (r) => dateTime(r.last_seen_at) },
      { key: 'owner_id', label: 'Propriété', render: (r) => r.owner_id ? 'Propriétaire' : 'Compagnie' },
      { key: 'status', label: 'Statut', render: (r) => r.approval === 'approved' ? <Badge v={r.status} /> : <span className={'po po-' + r.approval}>{r.approval === 'pending' ? 'À valider' : 'Refusé'}</span> }]}
    fields={[{ key: 'fleet_number', label: 'N° de parc', required: true }, { key: 'mode', label: 'Mode', type: 'select', options: MODE_OPTS, required: true },
      { key: 'city_id', label: 'Ville', type: 'select', options: opts(cities) }, { key: 'plate', label: 'Immatriculation' },
      { key: 'model', label: 'Modèle' }, { key: 'energy', label: 'Énergie', type: 'select', options: enumOpts(ENERGY_LABEL) },
      { key: 'capacity', label: 'Places', type: 'number' }, { key: 'battery_pct', label: 'Batterie (%)', type: 'number' },
      { key: 'inspection_expiry', label: 'Fin du contrôle technique', type: 'date' },
      { key: 'status', label: 'Statut', type: 'select', options: enumOpts(STATUS_LABEL, ['available', 'in_service', 'maintenance', 'out_of_service']) }]} /></section>;
}

const FREQ_L: Record<string, string> = { per_ride: 'À la course', weekly: 'Hebdomadaire', monthly: 'Mensuelle' };
const PO_L: Record<string, string> = { pending: 'À virer', sent: 'Viré', failed: 'Échec', on_hold: 'Compte manquant' };
// Paie des chauffeurs (logique Lyft) : gains, commission, rythme choisi par le chauffeur, virements Corail Pay
function DriverPay() {
  const { api } = useApp();
  const act = useAction();
  const { cid, isAdmin } = useCompany();
  const pay = useQuery((a) => a.select('v_driver_pay', { eq: { company_id: cid }, order: 'full_name' }), [cid], ['drivers', 'driver_earnings', 'driver_payouts']);
  const pos = useQuery((a) => a.select('driver_payouts', { eq: { company_id: cid }, order: 'created_at', desc: true, limit: 50 }), [cid], ['driver_payouts']);
  const rows = pay.data ?? [];
  const cur = rows[0]?.currency;
  const names = Object.fromEntries(rows.map((r: any) => [r.driver_id, r.full_name]));
  const tot = (k: string) => rows.reduce((t: number, r: any) => t + Number(r[k] ?? 0), 0);
  const reload = () => { pay.reload(); pos.reload(); };
  const run = async (f: string) => { const n = await act(() => api.rpc('run_driver_payouts', { p_frequency: f }), 'Virements préparés'); reload(); return n; };
  return (<>
    <header className="page-head"><div><h1>Paie des chauffeurs</h1>
      <p className="muted">Comme sur Lyft : en taxi, le chauffeur touche le prix de la course moins la commission de la plateforme (33 %), péages reversés en totalité ; en bus, navette, métro et autocar, il est payé à l’heure de service. Chaque chauffeur choisit d’être payé à la course, chaque semaine ou chaque mois, sur son compte Corail Pay.</p></div>
      {isAdmin && <div className="row"><button className="btn" onClick={() => run('weekly')}>Préparer les virements hebdomadaires</button>
        <button className="btn" onClick={() => run('monthly')}>Préparer les virements mensuels</button></div>}
    </header>
    <div className="stats">
      <Stat label="Gains chauffeurs ce mois" value={money(tot('month_net'), cur)} />
      <Stat label="Commission plateforme ce mois" value={money(tot('month_fees'), cur)} />
      <Stat label="Solde à virer" value={money(tot('balance'), cur)} />
      <Stat label="Comptes Corail Pay reliés" value={`${rows.filter((r: any) => r.wallet_status === 'active').length} / ${rows.length}`} />
    </div>
    <h2>Chauffeurs</h2>
    <Table rows={pay.data} cols={[
      { key: 'full_name', label: 'Chauffeur' }, { key: 'modes', label: 'Métier', render: (r: any) => (r.modes ?? []).map((m: string) => MODE_LABEL[m]).join(', ') },
      { key: 'payout_frequency', label: 'Paiement', render: (r: any) => FREQ_L[r.payout_frequency] },
      { key: 'corail_pay_account', label: 'Compte Corail Pay', render: (r: any) => r.wallet_status === 'active' ? r.corail_pay_account : r.wallet_status === 'requested' ? 'Ouverture demandée' : '—' },
      { key: 'month_net', label: 'Gains du mois', render: (r: any) => money(r.month_net, r.currency) },
      { key: 'balance', label: 'À virer', render: (r: any) => money(r.balance, r.currency) },
      { key: 'last_paid_at', label: 'Dernier virement', render: (r: any) => r.last_paid_at ? dateTime(r.last_paid_at) : '—' }]} empty="Aucun chauffeur" />
    <h2>Virements</h2>
    <Table rows={pos.data} cols={[
      { key: 'created_at', label: 'Préparé le', render: (r: any) => dateTime(r.created_at) }, { key: 'driver_id', label: 'Chauffeur', render: (r: any) => names[r.driver_id] ?? '—' },
      { key: 'frequency', label: 'Rythme', render: (r: any) => FREQ_L[r.frequency] ?? r.frequency }, { key: 'amount', label: 'Montant', render: (r: any) => money(r.amount, r.currency) },
      { key: 'account', label: 'Compte', render: (r: any) => r.account ?? '—' },
      { key: 'status', label: 'État', render: (r: any) => <span className={'po po-' + r.status}>{PO_L[r.status] ?? r.status}</span> },
      { key: 'id', label: '', render: (r: any) => isAdmin && r.status === 'pending' ? <button className="btn sm" onClick={async () => { await act(() => api.rpc('mark_payout', { p_payout: r.id, p_status: 'sent', p_ref: 'MANUEL-' + Date.now().toString(36).toUpperCase() }), 'Virement marqué comme envoyé'); reload(); }}>Marquer viré</button> : null }]}
      empty="Aucun virement pour l’instant" />
    <p className="muted"><small>Les virements « à la course » partent automatiquement. L’envoi vers Corail Pay se fait par la fonction serveur de virement dès que l’API de transfert Corail Pay est activée ; en attendant, la trésorerie peut marquer un virement comme envoyé.</small></p>
  </>);
}

function Drivers() {
  const { api } = useApp();
  const act = useAction();
  const { cid, isAdmin } = useCompany();
  const d = useQuery((a) => a.select('v_drivers', { eq: { company_id: cid }, order: 'full_name' }), [cid], ['drivers']);
  const risk = useQuery((a) => a.select('v_driver_risk', { eq: { company_id: cid } }), [cid], ['drivers', 'accidents']).data ?? [];
  const rk = (id: string) => risk.find((x: any) => x.driver_id === id) as any;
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
      <Table rows={d.data} onRow={isAdmin ? setEdit : undefined} cols={[{ key: 'call_sign', label: 'Indicatif', render: (r) => <b>{r.call_sign}</b> }, { key: 'full_name', label: 'Nom' }, { key: 'phone', label: 'Téléphone' },
        { key: 'modes', label: 'Métier', render: (r) => (r.modes ?? []).map((m: string) => MODE_LABEL[m]).join(', ') },
        { key: 'license_no', label: 'Permis' }, { key: 'license_expiry', label: 'Expire le', render: (r) => fmtDate(r.license_expiry) },
        { key: 'rating', label: 'Note', render: (r) => rk(r.id)?.stars ? '★ ' + rk(r.id).stars : '—' },
        { key: 'risk', label: 'Risque', render: (r) => rk(r.id) ? <span className={'grade grade-' + rk(r.id).risk_grade} title={rk(r.id).risk_score + ' / 100'}>{rk(r.id).risk_grade}</span> : '—' },
        { key: 'status', label: 'Statut', render: (r) => <Badge v={r.status} /> }]} />
      <Applications />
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
  const [cityId, setCityId] = useState<string>('');
  const city = (cities ?? []).find((c: any) => c.id === cityId) ?? (cities ?? [])[0];
  const rows = (l.data ?? []).filter((r: any) => !city || r.city_id === city.id);
  const toast = useToast();
  const useToastMsg = (n: number) => toast(n ? `${n} ligne(s) créée(s) à partir des tracés Corail` : 'Toutes les lignes de référence sont déjà présentes');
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
        <div className="row">
        <button className="btn" onClick={async () => { let n = 0; for (const ci of cities ?? []) n += (await act(() => api.rpc('apply_line_templates', { p_company: cid, p_city: ci.id }))) ?? 0; useToastMsg(n); l.reload(); }}>Importer les tracés de référence</button>
        <button className="btn primary" onClick={() => setEdit({ mode: 'bus', color: '#3f9446', status: 'draft', city_id: cities?.[0]?.id, headway_peak_min: 10, headway_offpeak_min: 20, first_departure: '05:30', last_departure: '21:30' })}>+ Nouvelle ligne</button></div></header>
      {(cities ?? []).length > 0 && <div className="card" style={{ marginBottom: 16 }}>
        <div className="row between" style={{ marginBottom: 10 }}>
          <div className="seg">{(cities ?? []).map((c: any) => <button key={c.id} className={c.id === city?.id ? 'on' : ''} onClick={() => setCityId(c.id)}>{c.name}</button>)}</div>
          <span className="muted">{rows.length} ligne(s) · {rows.reduce((n: number, r: any) => n + (r.stops_count ?? 0), 0)} arrêts desservis</span></div>
        {city && <NetworkMap key={city.id} city={city} height={420} />}
        <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginTop: 10 }}>{rows.map((r: any) =>
          <span key={r.id} className="pill" style={{ background: r.color }} title={r.name}>{r.code} · {r.name.split(' (')[0]}</span>)}</div>
      </div>}
      <Table rows={rows} onRow={setEdit} cols={[{ key: 'code', label: 'Ligne', render: (r) => <span className="pill" style={{ background: r.color }}>{r.code}</span> },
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
          { key: 'purpose', label: 'Motif', render: (r) => PURPOSE_LABEL[r.purpose] }, { key: 'channel', label: 'Canal', render: (r) => r.channel === 'tpe' ? 'TPE' : r.channel === 'kiosk' ? 'Borne' : 'App' },
          { key: 'amount', label: 'Montant', render: (r) => money(r.amount, r.currency) },
          { key: 'status', label: 'Statut', render: (r) => <Badge v={r.status} /> }]} /></div>
        <div className="card"><h2>Validations</h2><Table rows={v} cols={[{ key: 'validated_at', label: 'Heure', render: (r) => dateTime(r.validated_at) },
          { key: 'line_code', label: 'Ligne' }, { key: 'fleet_number', label: 'Véhicule' },
          { key: 'kind', label: 'Type', render: (r) => ({ pass: 'Abonnement', first: 'Billet', transfer: 'Correspondance' } as any)[r.kind] }]} /></div>
      </div>
    </section>
  );
}

createRoot(document.getElementById('root')!).render(
  <AppRoot roles={['company_admin', 'dispatcher', 'super_admin']} appName="Console compagnie"><App /></AppRoot>,
);
