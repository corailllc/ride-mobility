import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../shared/ui.css';
import {
  AppRoot, ConsoleLayout, Resource, useRoute, useQuery, useApp, useAction, Table, Badge, Stat,
  Modal, Form, opts, enumOpts, type NavItem,
} from '../shared/ui';
import { StopsPage, CityPicker, RouteEditor, NetworkMap, STATUS, MODE_OPTS, fareFields, fareCols, passFields, passCols } from '../shared/network';
import {
  MODES, MODE_LABEL, STATUS_LABEL, FARE_TYPE_LABEL, ROLE_LABEL, money, dateTime, PURPOSE_LABEL,
} from '../shared/labels';

const NAV: NavItem[] = [
  { id: 'apercu', label: 'Vue d’ensemble', icon: '◉' },
  { id: 'pays', label: 'Pays', icon: '🌍', group: 'Référentiel' },
  { id: 'compagnies', label: 'Compagnies', icon: '🏢', group: 'Référentiel' },
  { id: 'villes', label: 'Villes', icon: '🏙', group: 'Référentiel' },
  { id: 'arrets', label: 'Arrêts', icon: '📍', group: 'Réseau' },
  { id: 'correspondances', label: 'Correspondances', icon: '⇄', group: 'Réseau' },
  { id: 'lignes', label: 'Lignes et tracés', icon: '〰', group: 'Réseau' },
  { id: 'tarifs', label: 'Tarifs des villes', icon: '₣', group: 'Tarification' },
  { id: 'peages', label: 'Péages', icon: '⛽', group: 'Tarification' },
  { id: 'abonnements', label: 'Abonnements', icon: '🎫', group: 'Tarification' },
  { id: 'corailpay', label: 'Corail Pay', icon: '💳', group: 'Paiements' },
  { id: 'paiements', label: 'Transactions', icon: '≡', group: 'Paiements' },
  { id: 'utilisateurs', label: 'Utilisateurs', icon: '👤', group: 'Administration' },
  { id: 'journal', label: 'Journal', icon: '🗒', group: 'Administration' },
];

function App() {
  const [[page = 'apercu']] = useRoute();
  const P: Record<string, () => JSX.Element> = {
    apercu: Overview, pays: Countries, compagnies: Companies, villes: Cities, arrets: Stops,
    correspondances: Transfers, lignes: Lines, tarifs: Fares, peages: Tolls, abonnements: Passes, corailpay: CorailPay,
    paiements: Payments, utilisateurs: Users, journal: Journal,
  };
  const Page = P[page] ?? Overview;
  return <ConsoleLayout product="Super console" subtitle="Corail LLC" nav={NAV} route={page}><Page /></ConsoleLayout>;
}

const useRefData = () => {
  const countries = useQuery((a) => a.select('countries', { order: 'name' })).data;
  const companies = useQuery((a) => a.select('companies', { order: 'name' })).data;
  const cities = useQuery((a) => a.select('v_cities', { order: 'name' })).data;
  return { countries, companies, cities };
};

function Overview() {
  const q = (t: string) => useQuery((a) => a.select(t)).data?.length ?? '…';
  const pays = q('countries'), comp = q('companies'), villes = q('cities'), arrets = q('stops'),
        lignes = q('lines'), flotte = q('vehicles');
  const pay = useQuery((a) => a.select('v_payments', { eq: { status: 'succeeded' }, order: 'confirmed_at', desc: true, limit: 200 }), [], ['payments']).data;
  const total = (pay ?? []).reduce((s, p) => s + Number(p.amount), 0);
  const drafts = useQuery((a) => a.select('v_cities', { eq: { status: 'draft' } }), [], ['cities']).data;
  return (
    <section className="page">
      <header className="page-head"><div><h1>Vue d’ensemble</h1>
        <p className="muted">Tout le réseau RIDE Mobility : pays, compagnies exploitantes, villes, arrêts et paiements Corail Pay.</p></div></header>
      <div className="stats">
        <Stat label="Pays" value={pays} /><Stat label="Compagnies" value={comp} /><Stat label="Villes" value={villes} />
        <Stat label="Arrêts" value={arrets} /><Stat label="Lignes" value={lignes} /><Stat label="Véhicules" value={flotte} />
        <Stat label="Encaissé via Corail Pay" value={money(total)} sub={`${pay?.length ?? 0} transactions`} />
      </div>
      <div className="grid2">
        <div className="card"><h2>Villes à valider</h2>
          <Table rows={drafts} empty="Aucune ville en attente" cols={[
            { key: 'name', label: 'Ville' }, { key: 'country_name', label: 'Pays' },
            { key: 'created_by_name', label: 'Proposée par' },
          ]} onRow={() => (location.hash = '#/villes')} />
        </div>
        <div className="card"><h2>Derniers paiements</h2>
          <Table rows={pay?.slice(0, 6) ?? null} cols={[
            { key: 'confirmed_at', label: 'Date', render: (r) => dateTime(r.confirmed_at) },
            { key: 'purpose', label: 'Motif', render: (r) => PURPOSE_LABEL[r.purpose] },
            { key: 'amount', label: 'Montant', render: (r) => money(r.amount, r.currency) },
          ]} />
        </div>
      </div>
    </section>
  );
}

function Countries() {
  return <Resource title="Pays" intro="Pays où RIDE Mobility est déployé, avec leur monnaie et leur fuseau horaire."
    view="countries" table="countries" order="name"
    cols={[{ key: 'iso_code', label: 'Code' }, { key: 'name', label: 'Pays' }, { key: 'currency_code', label: 'Monnaie' },
      { key: 'timezone', label: 'Fuseau' }, { key: 'phone_prefix', label: 'Indicatif' },
      { key: 'status', label: 'Statut', render: (r) => <Badge v={r.status} /> }]}
    fields={[{ key: 'iso_code', label: 'Code ISO (2 lettres)', required: true }, { key: 'name', label: 'Nom', required: true },
      { key: 'currency_code', label: 'Monnaie (ISO 4217)', required: true, help: 'XAF pour la zone CEMAC' },
      { key: 'timezone', label: 'Fuseau horaire', required: true, help: 'ex. Africa/Brazzaville' },
      { key: 'phone_prefix', label: 'Indicatif', required: true }, { key: 'status', label: 'Statut', type: 'select', options: STATUS }]} />;
}

function Companies() {
  const { countries, cities } = useRefData();
  return <Resource title="Compagnies" intro="Les compagnies de transport qui utilisent la plateforme. Chacune a sa console, ses chauffeurs et son compte Corail Pay."
    view="v_companies" table="companies" order="name"
    cols={[{ key: 'name', label: 'Compagnie' }, { key: 'country_name', label: 'Pays' },
      { key: 'modes', label: 'Modes', render: (r) => (r.modes ?? []).map((m: string) => MODE_LABEL[m]).join(', ') },
      { key: 'cities_count', label: 'Villes' }, { key: 'status', label: 'Statut', render: (r) => <Badge v={r.status} /> }]}
    fields={[{ key: 'name', label: 'Nom', required: true }, { key: 'country_id', label: 'Pays', type: 'select', options: opts(countries), required: true },
      { key: 'legal_id', label: 'RCCM / identifiant légal' }, { key: 'contact_email', label: 'E-mail', type: 'email' },
      { key: 'contact_phone', label: 'Téléphone' }, { key: 'status', label: 'Statut', type: 'select', options: STATUS },
      { key: 'modes', label: 'Modes exploités', type: 'multi', options: MODE_OPTS }]}
    extra={(r) => <CompanyExtra company={r} cities={cities ?? []} />} />;
}

function CompanyExtra({ company, cities }: { company: any; cities: any[] }) {
  const { api } = useApp();
  const act = useAction();
  const links = useQuery((a) => a.select('company_cities', { eq: { company_id: company.id } }), [company.id]);
  const on = new Set((links.data ?? []).map((l) => l.city_id));
  const [inv, setInv] = useState(false);
  const toggle = async (cid: string) => {
    await act<unknown>(() => on.has(cid) ? api.remove('company_cities', { company_id: company.id, city_id: cid })
      : api.insert('company_cities', { company_id: company.id, city_id: cid }), on.has(cid) ? 'Ville retirée' : 'Ville ajoutée');
    links.reload();
  };
  return (
    <div className="card">
      <h2>Villes exploitées</h2>
      <div className="chips">{cities.filter((c) => c.country_id === company.country_id).map((c) => (
        <button key={c.id} type="button" className={'chip' + (on.has(c.id) ? ' on' : '')} onClick={() => toggle(c.id)}>{c.name}</button>))}
      </div>
      <div className="row" style={{ marginTop: 16 }}>
        <button className="btn navy" onClick={() => setInv(true)}>Inviter l’administrateur de la compagnie</button>
      </div>
      {inv && <Modal title={'Administrateur · ' + company.name} onClose={() => setInv(false)}>
        <Form fields={[{ key: 'full_name', label: 'Nom complet', required: true }, { key: 'email', label: 'E-mail', type: 'email', required: true }]}
          submitLabel="Envoyer l’invitation"
          onSubmit={async (v) => { const r = await act(() => api.invite(v.email, v.full_name, 'company_admin', company.id), 'Administrateur invité'); if (r) setInv(false); }} />
      </Modal>}
    </div>
  );
}

function Cities() {
  const { countries } = useRefData();
  return <Resource title="Villes" intro="Les villes créées par Corail ou proposées par une compagnie (brouillon). Passez une ville en « Actif » pour l’ouvrir aux voyageurs."
    view="v_cities" table="cities" order="name"
    cols={[{ key: 'name', label: 'Ville' }, { key: 'country_name', label: 'Pays' }, { key: 'stops_count', label: 'Arrêts' },
      { key: 'templates_count', label: 'Tracés prêts' }, { key: 'lines_count', label: 'Lignes exploitées' },
      { key: 'operators_count', label: 'Compagnies' },
      { key: 'launch_modes', label: 'Lancement', render: (r) => (r.launch_modes ?? []).map((m: string) => MODE_LABEL[m]).join(' + ') || '—' },
      { key: 'created_by_name', label: 'Proposée par', render: (r) => r.created_by_name ?? 'Corail LLC' },
      { key: 'status', label: 'Statut', render: (r) => <Badge v={r.status} /> }]}
    fields={[{ key: 'name', label: 'Nom', required: true }, { key: 'country_id', label: 'Pays', type: 'select', options: opts(countries), required: true },
      { key: 'lat', label: 'Latitude du centre', type: 'number', required: true }, { key: 'lng', label: 'Longitude du centre', type: 'number', required: true },
      { key: 'status', label: 'Statut', type: 'select', options: STATUS },
      { key: 'launch_note', label: 'Note de lancement' },
      { key: 'launch_modes', label: 'Modes ouverts au lancement', type: 'multi', options: MODE_OPTS }]}
    defaults={{ status: 'draft' }} />;
}

function Stops() { const { cities } = useRefData(); return <StopsPage cities={cities} />; }

function Transfers() {
  const stops = useQuery((a) => a.select('v_stops', { order: 'name' })).data;
  const so = (stops ?? []).map((s) => ({ value: s.id, label: `${s.name} · ${s.city_name}` }));
  return <Resource title="Correspondances multimodales" intro="Liaisons à pied entre deux arrêts : bus ↔ navette, bus ↔ train, ligne ↔ ligne. Elles servent au calcul d’itinéraire et à la franchise de 90 minutes."
    view="v_transfers" table="transfers" order="city_name"
    cols={[{ key: 'city_name', label: 'Ville' }, { key: 'from_name', label: 'De' }, { key: 'to_name', label: 'Vers' },
      { key: 'walk_minutes', label: 'Marche', render: (r) => r.walk_minutes + ' min' }, { key: 'note', label: 'Note' }]}
    fields={[{ key: 'from_stop_id', label: 'Arrêt de départ', type: 'select', options: so, required: true },
      { key: 'to_stop_id', label: 'Arrêt d’arrivée', type: 'select', options: so, required: true },
      { key: 'walk_minutes', label: 'Temps de marche (min)', type: 'number', required: true }, { key: 'note', label: 'Note' }]} />;
}

function Lines() {
  const { api } = useApp();
  const act = useAction();
  const { cities } = useRefData();
  const [city, setCity] = useState('');
  const best = [...(cities ?? [])].sort((a, b) => (b.templates_count ?? 0) - (a.templates_count ?? 0))[0];
  const cid = city || best?.id || '';
  const c = cities?.find((x) => x.id === cid);
  const tpl = useQuery((a) => cid ? a.select('v_line_templates', { eq: { city_id: cid }, order: 'code' }) : Promise.resolve([]), [cid], ['line_templates', 'line_template_stops']);
  const l = useQuery((a) => cid ? a.select('v_lines', { eq: { city_id: cid }, order: 'code' }) : Promise.resolve([]), [cid], ['lines']).data;
  const [edit, setEdit] = useState<any | null>(null);
  const [route, setRoute] = useState<any | null>(null);
  const F = [{ key: 'code', label: 'Indice', required: true }, { key: 'name', label: 'Nom', required: true },
    { key: 'mode', label: 'Mode', type: 'select' as const, options: MODE_OPTS, required: true }, { key: 'color', label: 'Couleur', type: 'color' as const },
    { key: 'headway_peak_min', label: 'Fréquence en pointe (min)', type: 'number' as const },
    { key: 'headway_offpeak_min', label: 'Fréquence en creux (min)', type: 'number' as const },
    { key: 'first_departure', label: 'Premier départ', type: 'time' as const }, { key: 'last_departure', label: 'Dernier départ', type: 'time' as const },
    { key: 'fleet_needed', label: 'Véhicules nécessaires', type: 'number' as const }, { key: 'source', label: 'Source du tracé' },
    { key: 'status', label: 'Statut', type: 'select' as const, options: STATUS }];
  const save = async (v: any) => {
    const r = await act(() => edit.id ? api.update('line_templates', { id: edit.id }, v) : api.insert('line_templates', { ...v, city_id: cid }), 'Tracé enregistré');
    if (r) { setEdit(null); tpl.reload(); }
  };
  return (
    <section className="page">
      <header className="page-head"><div><h1>Lignes et tracés</h1>
        <p className="muted">Les tracés de référence sont préparés par Corail pour chaque ville. Quand une compagnie est rattachée à la ville, ils deviennent automatiquement ses lignes.</p></div>
        <div className="row"><CityPicker value={cid} onChange={setCity} cities={cities} />
          <button className="btn primary" onClick={() => setEdit({ mode: 'bus', color: '#3f9446', status: 'active', headway_peak_min: 10, headway_offpeak_min: 20, first_departure: '05:30', last_departure: '21:30' })}>+ Nouveau tracé</button></div></header>
      {c && <div className="card"><h2>{c.name}{c.launch_note ? ' · ' + c.launch_note : ''}</h2><NetworkMap key={cid} city={c} height={380} /></div>}
      <div className="card"><h2>Tracés de référence</h2>
        <Table rows={tpl.data} onRow={setEdit} empty="Aucun tracé préparé pour cette ville" cols={[
          { key: 'code', label: 'Ligne', render: (r) => <span className="pill" style={{ background: r.color }}>{r.code}</span> },
          { key: 'name', label: 'Nom' }, { key: 'mode', label: 'Mode', render: (r) => MODE_LABEL[r.mode] },
          { key: 'stops_count', label: 'Arrêts' }, { key: 'length_km', label: 'Longueur', render: (r) => r.length_km ? r.length_km + ' km' : '—' },
          { key: 'headway_peak_min', label: 'Pointe / creux', render: (r) => `${r.headway_peak_min} / ${r.headway_offpeak_min} min` },
          { key: 'fleet_needed', label: 'Véhicules' }, { key: 'status', label: 'Statut', render: (r) => <Badge v={r.status} /> },
          { key: 'act', label: '', render: (r) => <button className="btn sm" onClick={(e) => { e.stopPropagation(); setRoute(r); }}>Tracé</button> }]} />
      </div>
      <div className="card"><h2>Lignes exploitées par les compagnies</h2>
        <Table rows={l} empty="Aucune compagnie n’exploite encore cette ville : les tracés ci-dessus seront créés à son rattachement." cols={[
          { key: 'code', label: 'Ligne', render: (r) => <span className="pill" style={{ background: r.color }}>{r.code}</span> },
          { key: 'name', label: 'Nom' }, { key: 'mode', label: 'Mode', render: (r) => MODE_LABEL[r.mode] },
          { key: 'stops_count', label: 'Arrêts' }, { key: 'status', label: 'Statut', render: (r) => <Badge v={r.status} /> }]} />
      </div>
      {edit && <Modal title={edit.id ? 'Tracé ' + edit.code : 'Nouveau tracé'} onClose={() => setEdit(null)} wide><Form fields={F} initial={edit} onSubmit={save} /></Modal>}
      {route && <RouteEditor line={route} template onClose={() => { setRoute(null); tpl.reload(); }} />}
    </section>
  );
}

function Fares() {
  const { cities } = useRefData();
  return <Resource title="Tarifs des villes" intro="Tarif de référence de chaque ville, par mode. Une compagnie peut définir son propre tarif dans sa console : il remplace alors celui-ci pour ses lignes."
    view="v_fare_policies" table="fare_policies" filter={{ company_id: null }} order="city_name"
    cols={fareCols} fields={fareFields(cities)} defaults={{ fare_type: 'flat', transfer_window_min: 90, status: 'active' }} />;
}

function Tolls() {
  const { cities } = useRefData();
  const opts = (cities ?? []).map((c: any) => ({ value: c.id, label: c.name }));
  return <Resource title="Péages" intro="Gares de péage et ponts payants. Une course en taxi qui passe par l’un d’eux (à moins du rayon indiqué, ou sur le chemin) paie le péage en supplément, détaillé au client."
    view="v_toll_points" table="toll_points" order="city_name"
    cols={[{ key: 'city_name', label: 'Ville' }, { key: 'name', label: 'Péage' }, { key: 'amount', label: 'Montant', render: (r: any) => money(r.amount, r.currency_code) },
      { key: 'radius_km', label: 'Rayon', render: (r: any) => r.radius_km + ' km' }, { key: 'note', label: 'Note' }, { key: 'status', label: 'Statut', render: (r: any) => <Badge v={r.status} /> }]}
    fields={[{ key: 'city_id', label: 'Ville', type: 'select' as const, options: opts, required: true }, { key: 'name', label: 'Nom', required: true },
      { key: 'lat', label: 'Latitude', type: 'number' as const, required: true }, { key: 'lng', label: 'Longitude', type: 'number' as const, required: true },
      { key: 'amount', label: 'Montant', type: 'number' as const, required: true }, { key: 'radius_km', label: 'Rayon (km)', type: 'number' as const },
      { key: 'note', label: 'Note' }, { key: 'status', label: 'Statut', type: 'select' as const, options: [{ value: 'active', label: 'Actif' }, { value: 'archived', label: 'Archivé' }] }]}
    defaults={{ radius_km: 0.6, status: 'active', modes: ['taxi'] }} />;
}

function Passes() {
  const { cities } = useRefData();
  return <Resource title="Abonnements" intro="Abonnements de type Pass Navigo. Ceux créés ici sont valables chez toutes les compagnies de la ville."
    view="v_pass_products" table="pass_products" order="city_name" cols={passCols} fields={passFields(cities)} defaults={{ status: 'active', modes: ['bus'] }} />;
}

function CorailPay() {
  const { companies } = useRefData();
  return (
    <section className="page">
      <Resource title="Intégration Corail Pay" intro="Compte marchand Corail Pay de chaque compagnie. Les clés API ne sont jamais saisies ici : elles sont stockées dans les secrets du serveur."
        view="v_corail_pay" table="corail_pay_accounts" pk="company_id" order="company_name" canDelete={false}
        cols={[{ key: 'company_name', label: 'Compagnie' }, { key: 'merchant_id', label: 'Identifiant marchand' },
          { key: 'environment', label: 'Environnement', render: (r) => <Badge v={r.environment} /> },
          { key: 'fee_percent', label: 'Commission', render: (r) => r.fee_percent + ' %' },
          { key: 'enabled', label: 'Actif', render: (r) => r.enabled ? <Badge v="active" /> : <Badge v="suspended" /> }]}
        fields={[{ key: 'company_id', label: 'Compagnie', type: 'select', options: opts(companies), required: true },
          { key: 'merchant_id', label: 'Identifiant marchand', required: true },
          { key: 'environment', label: 'Environnement', type: 'select', options: enumOpts(STATUS_LABEL, ['sandbox', 'production']) },
          { key: 'fee_percent', label: 'Commission Corail (%)', type: 'number' }, { key: 'settlement_iban', label: 'Compte de règlement' },
          { key: 'enabled', label: 'Paiements activés', type: 'checkbox' }]} />
      <div className="card"><h2>Fonctionnement</h2>
        <ol className="muted" style={{ margin: 0, paddingLeft: 20, lineHeight: 1.7 }}>
          <li>L’app client crée une intention de paiement (billet, abonnement ou course).</li>
          <li>La fonction serveur <code>corail-pay-checkout</code> l’envoie à Corail Pay avec la clé du marchand et renvoie la page de paiement.</li>
          <li>Corail Pay appelle <code>corail-pay-webhook</code> ; la signature est vérifiée, puis le billet ou l’abonnement est délivré.</li>
          <li>Secrets à définir sur le serveur : <code>CORAIL_PAY_API_URL</code>, <code>CORAIL_PAY_API_KEY</code>, <code>CORAIL_PAY_WEBHOOK_SECRET</code>.</li>
        </ol>
      </div>
    </section>
  );
}

function Payments() {
  const p = useQuery((a) => a.select('v_payments', { order: 'created_at', desc: true, limit: 300 }), [], ['payments']).data;
  return (
    <section className="page"><header className="page-head"><div><h1>Transactions Corail Pay</h1></div></header>
      <Table rows={p} cols={[{ key: 'created_at', label: 'Date', render: (r) => dateTime(r.created_at) },
        { key: 'company_name', label: 'Compagnie', render: (r) => r.company_name ?? 'Réseau (ville)' },
        { key: 'passenger_name', label: 'Voyageur' }, { key: 'purpose', label: 'Motif', render: (r) => PURPOSE_LABEL[r.purpose] },
        { key: 'amount', label: 'Montant', render: (r) => money(r.amount, r.currency) }, { key: 'provider_ref', label: 'Référence' },
        { key: 'status', label: 'Statut', render: (r) => <Badge v={r.status} /> }]} />
    </section>
  );
}

function Users() {
  const { companies } = useRefData();
  return <Resource title="Utilisateurs" intro="Tous les comptes : personnel Corail, administrateurs et régulateurs des compagnies, chauffeurs, voyageurs."
    view="v_profiles" table="profiles" order="role" canCreate={false} canDelete={false}
    cols={[{ key: 'full_name', label: 'Nom' }, { key: 'email', label: 'E-mail' }, { key: 'role', label: 'Rôle', render: (r) => ROLE_LABEL[r.role] },
      { key: 'company_name', label: 'Compagnie' }, { key: 'phone', label: 'Téléphone' }]}
    fields={[{ key: 'full_name', label: 'Nom' }, { key: 'phone', label: 'Téléphone' },
      { key: 'role', label: 'Rôle', type: 'select', options: enumOpts(ROLE_LABEL), required: true },
      { key: 'company_id', label: 'Compagnie', type: 'select', options: opts(companies), help: 'Obligatoire sauf super admin et voyageur' }]}
    extra={(r) => <ResetLink userId={r.id} />} />;
}

// Mot de passe oublié côté administrateur : lien de réinitialisation à usage unique, sans e-mail
function ResetLink({ userId }: { userId: string }) {
  const { api } = useApp();
  const act = useAction();
  const [link, setLink] = useState<string | null>(null);
  return (
    <div className="reset-link">
      <h4>Mot de passe</h4>
      <p className="muted"><small>Générez un lien de réinitialisation à usage unique et transmettez-le à la personne (SMS, WhatsApp). Elle y choisit son nouveau mot de passe.</small></p>
      {!link ? <button type="button" className="btn" onClick={async () => {
        const r: any = await act(() => api.invoke!('admin-recovery-link', { user_id: userId }));
        if (r?.link) setLink(r.link); }}>Générer un lien de réinitialisation</button>
        : <div className="row-inp"><input readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Lien de réinitialisation" />
          <button type="button" className="btn primary" onClick={() => { navigator.clipboard?.writeText(link); }}>Copier</button></div>}
    </div>
  );
}

function Journal() {
  const j = useQuery((a) => a.select('audit_log', { order: 'at', desc: true, limit: 200 }), [], ['audit_log']).data;
  return (
    <section className="page"><header className="page-head"><div><h1>Journal</h1></div></header>
      <Table rows={j} cols={[{ key: 'at', label: 'Date', render: (r) => dateTime(r.at) }, { key: 'action', label: 'Action' },
        { key: 'entity', label: 'Objet' }, { key: 'detail', label: 'Détail', render: (r) => JSON.stringify(r.detail) }]} />
    </section>
  );
}

createRoot(document.getElementById('root')!).render(
  <AppRoot roles={['super_admin']} appName="Super console Corail LLC"><App /></AppRoot>,
);
