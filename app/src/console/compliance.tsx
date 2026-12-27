// Console : véhicules des propriétaires à valider, candidatures des chauffeurs, assurances et sinistres,
// profil de risque et notation des chauffeurs
import React, { useState } from 'react';
import { useApp, useQuery, useAction, Table, Badge, Stat, Modal, Resource } from '../shared/ui';
import { DocView } from '../shared/docs';
import { useCompany } from './modules';
import { MODE_LABEL, money, dateTime, RISK_LABEL, SEVERITY_LABEL, FAULT_LABEL, CLAIM_LABEL, POLICY_KIND, APPROVAL_LABEL, APP_STATUS, fmtDate } from '../shared/labels';

const d = (x?: unknown) => fmtDate(x);
const opts = (o: Record<string, string>) => Object.entries(o).map(([value, label]) => ({ value, label }));

// Véhicules proposés par les propriétaires de flotte, et parts des propriétaires
export function OwnerVehicles() {
  const { api } = useApp();
  const act = useAction();
  const { cid, isAdmin } = useCompany();
  const v = useQuery((a) => a.select('vehicles', { eq: { company_id: cid }, order: 'submitted_at', desc: true }), [cid], ['vehicles']);
  const own = useQuery((a) => a.select('fleet_owners'), [], ['fleet_owners']).data ?? [];
  const rev = useQuery((a) => a.rpc('vehicle_revenue', { p_days: 30, p_company: cid }, { set: true }), [cid], ['ride_requests', 'validations']).data as any[] | null;
  const [rv, setRv] = useState<any | null>(null);
  const [share, setShare] = useState('20');
  const rows = (v.data ?? []).filter((x: any) => x.owner_id);
  const name = (id: string) => (own.find((o: any) => o.id === id) as any)?.business_name ?? '—';
  const r30 = (id: string, k: string) => (Array.isArray(rev) ? rev : []).filter((r) => r.vehicle_id === id).reduce((t, r) => t + Number(r[k]), 0);
  const pending = rows.filter((x: any) => x.approval === 'pending');
  if (!rows.length) return null;
  return (
    <section className="card">
      <h2>Véhicules des propriétaires de flotte</h2>
      <p className="muted">Les propriétaires inscrivent leurs véhicules depuis l’app Propriétaire. Validez chaque véhicule (papiers, assurance, état) et fixez la part du propriétaire, prélevée sur la part de la compagnie.</p>
      {pending.length > 0 && <p className="notice warn">{pending.length} véhicule(s) en attente de validation.</p>}
      <Table rows={rows} onRow={isAdmin ? (x: any) => { setRv(x); setShare(String(Number(x.owner_share_pct) || 20)); } : undefined} cols={[
        { key: 'plate', label: 'Immatriculation', render: (x: any) => <b>{x.plate ?? x.fleet_number}</b> }, { key: 'owner_id', label: 'Propriétaire', render: (x: any) => name(x.owner_id) },
        { key: 'mode', label: 'Type', render: (x: any) => MODE_LABEL[x.mode] }, { key: 'model', label: 'Modèle', render: (x: any) => `${x.model ?? ''}${x.year ? ' · ' + x.year : ''}` },
        { key: 'owner_share_pct', label: 'Part', render: (x: any) => Number(x.owner_share_pct) + ' %' },
        { key: 'gross', label: 'Recettes 30 j', render: (x: any) => money(r30(x.id, 'gross')) }, { key: 'share', label: 'Dû au propriétaire', render: (x: any) => money(r30(x.id, 'owner_share')) },
        { key: 'approval', label: 'Validation', render: (x: any) => <span className={'po po-' + x.approval}>{APPROVAL_LABEL[x.approval]}</span> }]} />
      {rv && <Modal title={'Véhicule ' + (rv.plate ?? rv.fleet_number)} onClose={() => setRv(null)} wide>
        <p>{MODE_LABEL[rv.mode]} · {rv.model} {rv.year ? '(' + rv.year + ')' : ''} · {rv.color ?? ''} · {rv.capacity} places · propriétaire <b>{name(rv.owner_id)}</b></p>
        <p className="muted">Contrôle technique : {d(rv.inspection_expiry)}</p>
        <div className="docs-row"><DocView refId={rv.registration_doc} label="Carte grise" /><DocView refId={rv.photo_url} label="Photo" /></div>
        <label className="field" style={{ maxWidth: 260 }}>Part du propriétaire (%)<input type="number" min={0} max={80} value={share} onChange={(e) => setShare(e.target.value)} /></label>
        <div className="row">
          <button className="btn primary" onClick={async () => { if (await act(() => api.rpc('review_vehicle', { p_vehicle: rv.id, p_ok: true, p_share: Number(share), p_reason: null }), 'Véhicule validé')) { setRv(null); v.reload(); } }}>Valider</button>
          <button className="btn" onClick={async () => { const why = prompt('Motif du refus (envoyé au propriétaire) :'); if (why == null) return;
            if (await act(() => api.rpc('review_vehicle', { p_vehicle: rv.id, p_ok: false, p_share: null, p_reason: why || 'Refusé' }), 'Véhicule refusé')) { setRv(null); v.reload(); } }}>Refuser</button>
        </div>
      </Modal>}
    </section>
  );
}

// Candidatures des chauffeurs (enrôlement depuis l'app chauffeur)
export function Applications() {
  const { api } = useApp();
  const act = useAction();
  const { cid, isAdmin } = useCompany();
  const q = useQuery((a) => a.select('driver_applications', { eq: { company_id: cid }, order: 'submitted_at', desc: true }), [cid], ['driver_applications']);
  const [cur, setCur] = useState<any | null>(null);
  const rows = (q.data ?? []).filter((x: any) => x.status !== 'draft');
  const todo = rows.filter((x: any) => x.status === 'submitted').length;
  const decide = async (decision: string) => {
    let note: string | null = null;
    if (decision !== 'approved') { note = prompt(decision === 'needs_info' ? 'Que manque-t-il ? (envoyé au candidat)' : 'Motif du refus (envoyé au candidat) :'); if (note == null) return; }
    if (await act(() => api.rpc('review_driver_application', { p_app: cur.id, p_decision: decision, p_note: note }),
      decision === 'approved' ? 'Chauffeur validé : son compte est actif' : decision === 'needs_info' ? 'Complément demandé' : 'Candidature refusée')) { setCur(null); q.reload(); }
  };
  const age = (b?: string) => b ? Math.floor((Date.now() - new Date(b).getTime()) / 31557600000) : null;
  return (
    <section className="card">
      <h2>Candidatures {todo > 0 && <span className="pill" style={{ background: '#c9821a' }}>{todo} à traiter</span>}</h2>
      <p className="muted">Les chauffeurs s’inscrivent eux-mêmes dans l’app chauffeur (permis, pièce d’identité, photo, véhicule). Vérifiez les pièces, puis validez : le compte chauffeur est activé aussitôt.</p>
      <Table rows={rows} onRow={setCur} empty="Aucune candidature" cols={[
        { key: 'full_name', label: 'Candidat', render: (x: any) => <b>{x.full_name}</b> }, { key: 'phone', label: 'Téléphone' },
        { key: 'modes', label: 'Métier', render: (x: any) => (x.modes ?? []).map((m: string) => MODE_LABEL[m]).join(', ') },
        { key: 'vehicle_source', label: 'Véhicule', render: (x: any) => x.vehicle_source === 'own' ? 'Le sien · ' + (x.vehicle_plate ?? '') : x.vehicle_source === 'fleet_owner' ? 'D’un propriétaire' : 'De la compagnie' },
        { key: 'submitted_at', label: 'Envoyée le', render: (x: any) => x.submitted_at ? dateTime(x.submitted_at) : '—' },
        { key: 'status', label: 'État', render: (x: any) => <span className={'po po-' + (x.status === 'submitted' ? 'pending' : x.status === 'approved' ? 'approved' : 'rejected')}>{APP_STATUS[x.status]}</span> }]} />
      {cur && <Modal title={'Candidature · ' + cur.full_name} onClose={() => setCur(null)} wide>
        <div className="grid2">
          <div><h3>Identité</h3><p>{cur.full_name}<br />{cur.phone}<br />Né(e) le {d(cur.birth_date)}{age(cur.birth_date) != null ? ` (${age(cur.birth_date)} ans)` : ''}</p>
            <h3>Permis</h3><p>N° {cur.license_no} · catégorie {cur.license_category ?? '—'}<br />Valable jusqu’au {d(cur.license_expiry)} · {cur.years_driving ?? '—'} ans de conduite</p></div>
          <div><h3>Véhicule</h3>{cur.vehicle_source === 'own' ? <p>{cur.vehicle_plate} · {cur.vehicle_model} {cur.vehicle_year ? '(' + cur.vehicle_year + ')' : ''}<br />
            Assurance {cur.insurer ?? '—'} n° {cur.insurance_policy ?? '—'} jusqu’au {d(cur.insurance_expiry)}</p> : <p>{cur.vehicle_source === 'fleet_owner' ? 'Conduira le véhicule d’un propriétaire de flotte' : 'Conduira un véhicule de la compagnie'}</p>}
            <h3>Consentements</h3><p>{cur.consent_background ? '✓' : '✗'} Vérification des antécédents · {cur.consent_terms ? '✓' : '✗'} Conditions et charte</p></div>
        </div>
        <h3>Pièces</h3>
        <div className="docs-row">{[['license_front', 'Permis recto'], ['license_back', 'Permis verso'], ['id_card', 'Pièce d’identité'], ['selfie', 'Photo'],
          ['registration', 'Carte grise'], ['insurance', 'Assurance'], ['record', 'Casier judiciaire']].map(([k, l]) => <DocView key={k} refId={cur.docs?.[k]} label={l} />)}</div>
        {cur.review_note && <p className="muted">Note : {cur.review_note}</p>}
        {isAdmin && cur.status === 'submitted' && <div className="row" style={{ marginTop: 12 }}>
          <button className="btn primary" onClick={() => decide('approved')}>Valider et activer le chauffeur</button>
          <button className="btn" onClick={() => decide('needs_info')}>Demander un complément</button>
          <button className="btn" onClick={() => decide('rejected')}>Refuser</button></div>}
      </Modal>}
    </section>
  );
}

// Assurances, sinistres et alertes
export function Insurance() {
  const { cid, isAdmin } = useCompany();
  const [tab, setTab] = useState<'alertes' | 'polices' | 'accidents'>('alertes');
  const al = useQuery((a) => a.select('v_compliance_alerts', { eq: { company_id: cid } }), [cid], ['insurance_policies', 'vehicles', 'accidents', 'drivers']).data ?? [];
  const veh = useQuery((a) => a.select('vehicles', { eq: { company_id: cid }, order: 'fleet_number' }), [cid], ['vehicles']).data ?? [];
  const drv = useQuery((a) => a.select('v_drivers', { eq: { company_id: cid }, order: 'full_name' }), [cid], ['drivers']).data ?? [];
  const pol = useQuery((a) => a.select('insurance_policies', { eq: { company_id: cid } }), [cid], ['insurance_policies']).data ?? [];
  const acc = useQuery((a) => a.select('accidents', { eq: { company_id: cid } }), [cid], ['accidents']).data ?? [];
  const vOpts = veh.map((v: any) => ({ value: v.id, label: `${v.fleet_number}${v.plate ? ' · ' + v.plate : ''}` }));
  const dOpts = drv.map((x: any) => ({ value: x.id, label: x.full_name }));
  const pOpts = pol.map((p: any) => ({ value: p.id, label: `${p.insurer} · ${p.policy_no}` }));
  const vName = (id: string) => vOpts.find((o) => o.value === id)?.label ?? 'Toute la flotte';
  const dName = (id: string) => dOpts.find((o) => o.value === id)?.label ?? '—';
  const crit = al.filter((a: any) => a.level === 'critical').length;
  const open = acc.filter((a: any) => a.status === 'open');
  const year = acc.filter((a: any) => new Date(a.occurred_at).getFullYear() === new Date().getFullYear());
  return (
    <section className="page">
      <header className="page-head"><div><h1>Assurances et sinistres</h1>
        <p className="muted">Polices de la flotte et des véhicules des propriétaires, échéances, contrôles techniques, permis, accidents et suivi des déclarations à l’assureur. Les alertes partent aussi par SMS aux administrateurs, aux propriétaires et aux chauffeurs concernés.</p></div></header>
      <div className="stats">
        <Stat label="Alertes critiques" value={crit} sub={`${al.length} alerte(s) au total`} />
        <Stat label="Polices actives" value={pol.filter((p: any) => new Date(p.ends_on) >= new Date(new Date().toDateString())).length} sub={`${pol.length} enregistrée(s)`} />
        <Stat label="Accidents ouverts" value={open.length} sub={`${year.length} cette année`} />
        <Stat label="Indemnisations reçues" value={money(acc.reduce((t: number, a: any) => t + Number(a.paid_amount ?? 0), 0))} />
      </div>
      <div className="seg" role="tablist">
        <button className={tab === 'alertes' ? 'on' : ''} onClick={() => setTab('alertes')}>Alertes{al.length ? ` (${al.length})` : ''}</button>
        <button className={tab === 'polices' ? 'on' : ''} onClick={() => setTab('polices')}>Polices d’assurance</button>
        <button className={tab === 'accidents' ? 'on' : ''} onClick={() => setTab('accidents')}>Accidents et sinistres</button>
      </div>
      {tab === 'alertes' && <Table rows={al} empty="Aucune alerte : tout est en règle." cols={[
        { key: 'level', label: 'Niveau', render: (a: any) => <span className={'lvl-' + a.level}>{a.level === 'critical' ? 'Critique' : 'À prévoir'}</span> },
        { key: 'title', label: 'Alerte' }, { key: 'subject', label: 'Concerne' }, { key: 'due_on', label: 'Échéance', render: (a: any) => d(a.due_on) }]} />}
      {tab === 'polices' && <Resource title="Polices d’assurance" intro="Une police sans véhicule couvre toute la flotte de la compagnie."
        view="insurance_policies" table="insurance_policies" filter={{ company_id: cid }} order="ends_on" defaults={{ company_id: cid, kind: 'rc' }}
        cols={[{ key: 'vehicle_id', label: 'Véhicule', render: (p: any) => vName(p.vehicle_id) }, { key: 'insurer', label: 'Assureur' }, { key: 'policy_no', label: 'N° de police' },
          { key: 'kind', label: 'Garantie', render: (p: any) => POLICY_KIND[p.kind] }, { key: 'ends_on', label: 'Fin', render: (p: any) => <span className={new Date(p.ends_on) < new Date(new Date().toDateString()) ? 'lvl-critical' : ''}>{d(p.ends_on)}</span> },
          { key: 'premium', label: 'Prime', render: (p: any) => p.premium ? money(p.premium, p.currency) : '—' }]}
        fields={[{ key: 'vehicle_id', label: 'Véhicule (vide = toute la flotte)', type: 'select', options: vOpts }, { key: 'insurer', label: 'Assureur', required: true },
          { key: 'policy_no', label: 'N° de police', required: true }, { key: 'kind', label: 'Garantie', type: 'select', options: opts(POLICY_KIND) },
          { key: 'starts_on', label: 'Début', type: 'date' }, { key: 'ends_on', label: 'Fin de validité', type: 'date', required: true },
          { key: 'premium', label: 'Prime annuelle', type: 'number' }, { key: 'currency', label: 'Devise (XAF, XOF, USD)' }, { key: 'notes', label: 'Notes', type: 'textarea' }]} />}
      {tab === 'accidents' && <Resource title="Accidents et sinistres" intro="Les accidents déclarés par les chauffeurs (app chauffeur ou bouton SOS) arrivent ici. Suivez la déclaration à l’assureur jusqu’à l’indemnisation."
        view="accidents" table="accidents" filter={{ company_id: cid }} order="occurred_at" desc defaults={{ company_id: cid, severity: 'material', at_fault: 'unknown', claim_status: 'to_declare', status: 'open' }}
        cols={[{ key: 'occurred_at', label: 'Date', render: (a: any) => dateTime(a.occurred_at) }, { key: 'vehicle_id', label: 'Véhicule', render: (a: any) => a.vehicle_id ? vName(a.vehicle_id) : '—' },
          { key: 'driver_id', label: 'Chauffeur', render: (a: any) => dName(a.driver_id) }, { key: 'severity', label: 'Gravité', render: (a: any) => SEVERITY_LABEL[a.severity] },
          { key: 'at_fault', label: 'Responsabilité', render: (a: any) => FAULT_LABEL[a.at_fault] }, { key: 'claim_status', label: 'Assurance', render: (a: any) => CLAIM_LABEL[a.claim_status] },
          { key: 'status', label: 'Dossier', render: (a: any) => a.status === 'open' ? 'Ouvert' : 'Clos' }]}
        fields={[{ key: 'occurred_at', label: 'Date et heure', type: 'datetime' }, { key: 'vehicle_id', label: 'Véhicule', type: 'select', options: vOpts },
          { key: 'driver_id', label: 'Chauffeur', type: 'select', options: dOpts }, { key: 'place', label: 'Lieu' },
          { key: 'severity', label: 'Gravité', type: 'select', options: opts(SEVERITY_LABEL) }, { key: 'at_fault', label: 'Responsabilité', type: 'select', options: opts(FAULT_LABEL) },
          { key: 'injuries', label: 'Blessés', type: 'number' }, { key: 'description', label: 'Circonstances', type: 'textarea' },
          { key: 'third_party', label: 'Tiers impliqué' }, { key: 'police_report_no', label: 'N° de procès-verbal' },
          { key: 'policy_id', label: 'Police d’assurance', type: 'select', options: pOpts }, { key: 'claim_status', label: 'Déclaration à l’assureur', type: 'select', options: opts(CLAIM_LABEL) },
          { key: 'claim_ref', label: 'N° de sinistre' }, { key: 'claim_amount', label: 'Montant réclamé', type: 'number' }, { key: 'paid_amount', label: 'Montant indemnisé', type: 'number' },
          { key: 'status', label: 'Dossier', type: 'select', options: [{ value: 'open', label: 'Ouvert' }, { value: 'closed', label: 'Clos' }] }]}
        extra={(a: any) => a.photos?.length ? <div className="docs-row">{a.photos.map((p: string, i: number) => <DocView key={i} refId={p} label={'Photo ' + (i + 1)} />)}</div> : null} />}
      {!isAdmin && <p className="muted"><small>Seuls les administrateurs peuvent modifier les polices.</small></p>}
    </section>
  );
}

// Profil de risque et notation de chaque chauffeur
export function DriverRisk() {
  const { cid } = useCompany();
  const r = useQuery((a) => a.select('v_driver_risk', { eq: { company_id: cid }, order: 'risk_score' }), [cid], ['accidents', 'ride_requests', 'drivers']).data ?? [];
  const [cur, setCur] = useState<any | null>(null);
  const n = (g: string) => r.filter((x: any) => x.risk_grade === g).length;
  const F: Record<string, string> = { accidents: 'Accidents (12 mois, selon gravité et responsabilité)', incidents: 'Incidents signalés', note: 'Note des voyageurs', annulations: 'Taux d’annulation', acceptation: 'Taux d’acceptation', permis: 'Permis expiré ou proche de l’échéance', experience: 'Bonus d’expérience' };
  return (
    <section className="page">
      <header className="page-head"><div><h1>Profil de risque des chauffeurs</h1>
        <p className="muted">Indice sur 100 (100 = risque le plus faible) recalculé en continu : accidents des 12 derniers mois pondérés par la gravité et la responsabilité, incidents, note des voyageurs, annulations, taux d’acceptation, validité du permis et expérience. Classe A (faible) à D (très élevé). L’indice sert au suivi de sécurité et peut être partagé avec l’assureur de la flotte.</p></div></header>
      <div className="stats"><Stat label="Classe A · faible" value={n('A')} /><Stat label="Classe B · modéré" value={n('B')} /><Stat label="Classe C · élevé" value={n('C')} /><Stat label="Classe D · très élevé" value={n('D')} /></div>
      <Table rows={r} onRow={setCur} empty="Aucun chauffeur" cols={[
        { key: 'risk_grade', label: 'Classe', render: (x: any) => <span className={'grade grade-' + x.risk_grade} title={RISK_LABEL[x.risk_grade]}>{x.risk_grade}</span> },
        { key: 'risk_score', label: 'Indice', render: (x: any) => <b>{x.risk_score}</b> }, { key: 'full_name', label: 'Chauffeur' },
        { key: 'modes', label: 'Métier', render: (x: any) => (x.modes ?? []).map((m: string) => MODE_LABEL[m]).join(', ') },
        { key: 'stars', label: 'Note', render: (x: any) => x.stars ? `★ ${x.stars} (${x.ratings_count})` : '—' },
        { key: 'rides_total', label: 'Courses' }, { key: 'accidents_12m', label: 'Accidents 12 mois', render: (x: any) => `${x.accidents_12m}${x.at_fault_12m ? ` dont ${x.at_fault_12m} responsable(s)` : ''}` },
        { key: 'acceptance_pct', label: 'Acceptation', render: (x: any) => x.acceptance_pct != null ? x.acceptance_pct + ' %' : '—' },
        { key: 'is_new', label: '', render: (x: any) => x.is_new ? <small className="muted">Nouveau</small> : null }]} />
      {cur && <Modal title={`${cur.full_name} · indice ${cur.risk_score}/100`} onClose={() => setCur(null)}>
        <p><span className={'grade grade-' + cur.risk_grade}>{cur.risk_grade}</span> {RISK_LABEL[cur.risk_grade]}{cur.is_new ? ' · nouveau chauffeur, indice encore peu fiable' : ''}</p>
        <Table rows={Object.entries(cur.factors ?? {}).map(([k, v]) => ({ k, v }))} cols={[{ key: 'k', label: 'Facteur', render: (x: any) => F[x.k] ?? x.k },
          { key: 'v', label: 'Points', render: (x: any) => x.k === 'experience' ? '+' + x.v : Number(x.v) > 0 ? '−' + x.v : '0' }]} />
        <p className="muted"><small>Permis valable jusqu’au {d(cur.license_expiry)} · {cur.rides_90d} course(s) et {cur.cancels_90d} annulation(s) sur 90 jours · {cur.incidents_12m} incident(s) sur 12 mois.</small></p>
      </Modal>}
    </section>
  );
}
