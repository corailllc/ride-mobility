// App des propriétaires de flotte : inscrire ses véhicules auprès d'une compagnie de la plateforme,
// suivre les recettes et sa part, les assurances, le contrôle technique, les accidents et les chauffeurs.
import React, { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../shared/ui.css';
import './owner.css';
import { AppRoot, useApp, useQuery, useAction, Badge } from '../shared/ui';
import { DocField } from '../shared/docs';
import { MODE_LABEL, money, setMoneyCurrency, SEVERITY_LABEL, FAULT_LABEL, CLAIM_LABEL, POLICY_KIND, APPROVAL_LABEL, RISK_LABEL, fmtDate } from '../shared/labels';

type Tab = 'home' | 'vehicles' | 'revenue' | 'alerts';
const TABS: [Tab, string][] = [['home', 'Accueil'], ['vehicles', 'Véhicules'], ['revenue', 'Recettes'], ['alerts', 'Alertes']];
const day = (d: any) => new Date(String(d instanceof Date ? d.toISOString() : d).slice(0, 10) + 'T12:00:00').toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
const date = (d?: any) => fmtDate(d);

function App() {
  const { uid, profile, api } = useApp();
  const me = useQuery((a) => a.select('fleet_owners', { eq: { id: uid! } }), [uid], ['fleet_owners']);
  const [tab, setTab] = useState<Tab>('home');
  const owner = me.data?.[0];
  if (me.loading) return <div className="pad muted">Chargement…</div>;
  if (!owner) return <Onboard onDone={me.reload} />;
  return (
    <div className="own">
      <header className="own-head">
        <img src={new URL('../shared/assets/ride-icon.png', import.meta.url).href} alt="" />
        <div><b>{owner.business_name}</b><small>Espace propriétaire · {profile?.full_name}</small></div>
        <button className="btn sm" onClick={() => api.signOut()}>Quitter</button>
      </header>
      <main className="own-body">
        {tab === 'home' && <Home go={setTab} />}
        {tab === 'vehicles' && <Vehicles owner={owner} />}
        {tab === 'revenue' && <Revenue />}
        {tab === 'alerts' && <Alerts />}
      </main>
      <nav className="own-tabs">{TABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</nav>
    </div>
  );
}

function Onboard({ onDone }: { onDone: () => void }) {
  const { api, profile } = useApp();
  const act = useAction();
  const cities = useQuery((a) => a.select('cities', { eq: { status: 'active' }, order: 'name' }), []).data ?? [];
  const [f, setF] = useState<any>({ name: profile?.full_name ?? '', phone: profile?.phone ?? '', city: profile?.city_id ?? '', account: '' });
  return (
    <div className="own onboard">
      <div className="ob-card">
        <img src={new URL('../shared/assets/ride-icon.png', import.meta.url).href} alt="" style={{ height: 48 }} />
        <h1>Mettez vos véhicules au travail</h1>
        <p className="muted">Inscrivez vos taxis, bus ou deux-roues auprès d’une compagnie de la plateforme RIDE. Vous suivez chaque jour les recettes de chaque véhicule, votre part, les assurances et les chauffeurs qui les conduisent.</p>
        <label className="field">Nom ou raison sociale<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label className="field">Téléphone<input type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
        <label className="field">Ville principale<select value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })}>
          <option value="">Choisir…</option>{cities.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label className="field">Compte Corail Pay (pour recevoir votre part)<input value={f.account} placeholder="CG 123 45 6789" onChange={(e) => setF({ ...f, account: e.target.value })} /></label>
        <button className="btn primary big" disabled={!f.name || !f.city} onClick={async () => {
          if (await act(() => api.rpc('become_fleet_owner', { p_name: f.name, p_phone: f.phone, p_city: f.city, p_account: f.account || null }), 'Espace propriétaire créé')) onDone(); }}>Créer mon espace propriétaire</button>
      </div>
    </div>
  );
}

function useRevenue(days: number) {
  const { uid } = useApp();
  const q = useQuery((a) => a.rpc('vehicle_revenue', { p_days: days, p_owner: uid }, { set: true }), [days, uid], ['ride_requests', 'validations', 'vehicles']);
  const rows = (Array.isArray(q.data) ? q.data : []) as any[];
  setMoneyCurrency(rows[0]?.currency ?? null);
  return rows;
}

function Home({ go }: { go: (t: Tab) => void }) {
  const rows = useRevenue(30);
  const { uid } = useApp();
  const veh = useQuery((a) => a.select('vehicles', { eq: { owner_id: uid! }, order: 'fleet_number' }), [uid], ['vehicles']).data ?? [];
  const alerts = useQuery((a) => a.select('v_compliance_alerts', { eq: { owner_id: uid! } }), [uid], ['insurance_policies', 'vehicles', 'accidents']).data ?? [];
  const today = rows.filter((r) => String(r.day) === String(rows[0]?.day));
  const sum = (xs: any[], k: string) => xs.reduce((t, r) => t + Number(r[k] ?? 0), 0);
  const byDay = useMemo(() => { const m = new Map<string, number>(); for (const r of rows) { const k = String(r.day instanceof Date ? r.day.toISOString() : r.day).slice(0, 10); m.set(k, (m.get(k) ?? 0) + Number(r.gross)); } return [...m.entries()].slice(0, 14).reverse(); }, [rows]);
  const max = Math.max(1, ...byDay.map(([, v]) => v));
  return (<>
    <section className="own-kpis">
      <div><small>Recettes aujourd’hui</small><b>{money(sum(today, 'gross'))}</b></div>
      <div><small>Ma part · 30 jours</small><b>{money(sum(rows, 'owner_share'))}</b></div>
      <div><small>Véhicules en service</small><b>{veh.filter((v: any) => v.approval === 'approved' && v.status === 'in_service').length} / {veh.length}</b></div>
      <button className={alerts.length ? 'warn' : ''} onClick={() => go('alerts')}><small>Alertes</small><b>{alerts.length}</b></button>
    </section>
    <section className="card"><h2>Recettes des 14 derniers jours</h2>
      <div className="bars14" role="img" aria-label="Recettes par jour">{byDay.map(([d, v]) => (
        <div key={d} className="b" title={day(d) + ' · ' + money(v)}><span style={{ height: Math.max(2, (v / max) * 100) + '%' }} /><small>{day(d).split(' ')[0]}</small></div>))}</div>
    </section>
    {alerts.slice(0, 3).map((a: any, i: number) => <div key={i} className={'own-alert ' + a.level}><b>{a.title}</b><small>{a.subject}{a.due_on ? ' · ' + date(a.due_on) : ''}</small></div>)}
    <button className="btn primary big" onClick={() => go('vehicles')}>+ Ajouter un véhicule</button>
  </>);
}

function Vehicles({ owner }: { owner: any }) {
  const { uid } = useApp();
  const q = useQuery((a) => a.select('vehicles', { eq: { owner_id: uid! }, order: 'fleet_number' }), [uid], ['vehicles']);
  const pol = useQuery((a) => a.select('insurance_policies', { order: 'ends_on', desc: true }), [], ['insurance_policies']).data ?? [];
  const drv = useQuery((a) => a.rpc('my_vehicle_drivers', { p_days: 30 }, { set: true }), [], ['assignments']).data as any[] | null;
  const [add, setAdd] = useState(false);
  const [ins, setIns] = useState<any | null>(null);
  const rows = q.data ?? [];
  return (<>
    <div className="row-h"><h1>Mes véhicules</h1><button className="btn primary" onClick={() => setAdd(true)}>+ Ajouter</button></div>
    {!rows.length && <div className="empty">Aucun véhicule. Ajoutez votre premier véhicule : la compagnie choisie le vérifie puis le met en service.</div>}
    {rows.map((v: any) => {
      const p = pol.find((x: any) => x.vehicle_id === v.id);
      const ds = (Array.isArray(drv) ? drv : []).filter((x) => x.vehicle_id === v.id);
      const todayD = new Date(new Date().toDateString());
      const insOk = p && new Date(p.ends_on) >= todayD;
      return (
        <article key={v.id} className="veh">
          <div className="veh-h"><b>{v.plate ?? v.fleet_number}</b><span className={'ap ap-' + v.approval}>{APPROVAL_LABEL[v.approval]}</span></div>
          <small className="muted">{MODE_LABEL[v.mode]} · {v.model ?? ''}{v.year ? ' (' + v.year + ')' : ''} · n° de parc {v.fleet_number}</small>
          {v.approval === 'rejected' && <p className="notice err">Refusé : {v.rejection_reason}</p>}
          {v.approval === 'approved' && <small>Votre part : <b>{Number(v.owner_share_pct)} %</b> des recettes · <Badge v={v.status} /></small>}
          <div className="veh-docs">
            <span className={insOk ? 'ok' : 'ko'}>{p ? `Assurance ${p.insurer} · fin ${date(p.ends_on)}` : 'Aucune assurance enregistrée'}</span>
            <span className={v.inspection_expiry && new Date(v.inspection_expiry) >= todayD ? 'ok' : 'ko'}>Contrôle technique : {v.inspection_expiry ? date(v.inspection_expiry) : 'non renseigné'}</span>
          </div>
          {ds.length > 0 && <div className="veh-drv">{ds.map((x: any) => <span key={x.driver_id}>{x.full_name} · {x.services} service(s)
            {x.risk_grade && <> · <span className={'grade grade-' + x.risk_grade} title={RISK_LABEL[x.risk_grade]}>{x.risk_grade}</span></>}{x.stars ? ' · ★ ' + x.stars : ''}</span>)}</div>}
          <div className="row"><button className="btn sm" onClick={() => setIns(v)}>Assurance et contrôle technique</button></div>
        </article>);
    })}
    {add && <AddVehicle owner={owner} onClose={() => { setAdd(false); q.reload(); }} />}
    {ins && <InsuranceForm v={ins} onClose={() => { setIns(null); q.reload(); }} />}
  </>);
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return <div className="own-ov" onClick={onClose}><div className="own-sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
    <div className="row-h"><h2>{title}</h2><button className="btn sm" onClick={onClose} aria-label="Fermer">✕</button></div>{children}</div></div>;
}

function AddVehicle({ owner, onClose }: { owner: any; onClose: () => void }) {
  const { api } = useApp();
  const act = useAction();
  const cities = useQuery((a) => a.select('cities', { eq: { status: 'active' }, order: 'name' }), []).data ?? [];
  const [f, setF] = useState<any>({ city: owner.city_id ?? '', mode: 'taxi', energy: 'petrol', capacity: 4 });
  const ops = (useQuery((a) => f.city ? a.rpc('list_operators', { p_city: f.city }, { set: true }) : Promise.resolve([]), [f.city]).data ?? []) as any[];
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const ok = f.city && f.company && f.plate && f.model && f.registration && f.insurer && f.policy && f.ends;
  return (
    <Sheet title="Ajouter un véhicule" onClose={onClose}>
      <label className="field">Ville<select value={f.city} onChange={set('city')}><option value="">Choisir…</option>{cities.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label className="field">Compagnie exploitante<select value={f.company ?? ''} onChange={set('company')}><option value="">Choisir…</option>{ops.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
      <div className="g2">
        <label className="field">Type<select value={f.mode} onChange={set('mode')}>{['taxi', 'scooter', 'bus', 'navette', 'autocar'].map((m) => <option key={m} value={m}>{MODE_LABEL[m] ?? m}</option>)}</select></label>
        <label className="field">Énergie<select value={f.energy} onChange={set('energy')}><option value="petrol">Essence</option><option value="diesel">Diesel</option><option value="hybrid">Hybride</option><option value="electric">Électrique</option></select></label>
        <label className="field">Immatriculation<input value={f.plate ?? ''} onChange={set('plate')} placeholder="BZ-123-AB" /></label>
        <label className="field">Marque et modèle<input value={f.model ?? ''} onChange={set('model')} placeholder="Toyota Corolla" /></label>
        <label className="field">Année<input type="number" value={f.year ?? ''} onChange={set('year')} /></label>
        <label className="field">Places<input type="number" value={f.capacity} onChange={set('capacity')} /></label>
        <label className="field">Couleur<input value={f.color ?? ''} onChange={set('color')} /></label>
        <label className="field">Fin du contrôle technique<input type="date" value={f.inspection ?? ''} onChange={set('inspection')} /></label>
      </div>
      <DocField label="Carte grise" value={f.registration} onChange={(r) => setF({ ...f, registration: r })} />
      <DocField label="Photo du véhicule" value={f.photo} onChange={(r) => setF({ ...f, photo: r })} accept="image/*" />
      <h3>Assurance</h3>
      <div className="g2">
        <label className="field">Assureur<input value={f.insurer ?? ''} onChange={set('insurer')} /></label>
        <label className="field">N° de police<input value={f.policy ?? ''} onChange={set('policy')} /></label>
        <label className="field">Garantie<select value={f.kind ?? 'rc'} onChange={set('kind')}>{Object.entries(POLICY_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field">Fin de validité<input type="date" value={f.ends ?? ''} onChange={set('ends')} /></label>
      </div>
      <DocField label="Attestation d’assurance" value={f.insdoc} onChange={(r) => setF({ ...f, insdoc: r })} />
      <button className="btn primary big" disabled={!ok} onClick={async () => {
        const v = await act(() => api.rpc('submit_my_vehicle', { p_company: f.company, p_city: f.city, p_mode: f.mode, p_plate: f.plate, p_model: f.model,
          p_year: f.year ? Number(f.year) : null, p_color: f.color || null, p_energy: f.energy, p_capacity: Number(f.capacity) || 4,
          p_inspection: f.inspection || null, p_registration_doc: f.registration, p_photo: f.photo || null }));
        if (!v) return;
        await act(() => api.rpc('add_my_policy', { p_vehicle: (v as any).id, p_insurer: f.insurer, p_policy: f.policy, p_kind: f.kind ?? 'rc', p_starts: null, p_ends: f.ends, p_doc: f.insdoc ?? null }),
          'Véhicule envoyé à la compagnie pour validation');
        onClose();
      }}>Envoyer pour validation</button>
      {!ok && <small className="muted">Ville, compagnie, immatriculation, modèle, carte grise et assurance sont nécessaires.</small>}
    </Sheet>
  );
}

function InsuranceForm({ v, onClose }: { v: any; onClose: () => void }) {
  const { api } = useApp();
  const act = useAction();
  const [f, setF] = useState<any>({ kind: 'rc', inspection: v.inspection_expiry ?? '' });
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  return (
    <Sheet title={'Pièces · ' + (v.plate ?? v.fleet_number)} onClose={onClose}>
      <h3>Contrôle technique</h3>
      <label className="field">Valable jusqu’au<input type="date" value={f.inspection} onChange={set('inspection')} /></label>
      <button className="btn" onClick={async () => { if (await act(() => api.rpc('update_my_vehicle', { p_vehicle: v.id, p_inspection: f.inspection || null, p_registration_doc: null, p_photo: null, p_color: null }), 'Contrôle technique enregistré')) onClose(); }}>Enregistrer la date</button>
      <h3>Nouvelle attestation d’assurance</h3>
      <div className="g2">
        <label className="field">Assureur<input value={f.insurer ?? ''} onChange={set('insurer')} /></label>
        <label className="field">N° de police<input value={f.policy ?? ''} onChange={set('policy')} /></label>
        <label className="field">Garantie<select value={f.kind} onChange={set('kind')}>{Object.entries(POLICY_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field">Début<input type="date" value={f.starts ?? ''} onChange={set('starts')} /></label>
        <label className="field">Fin<input type="date" value={f.ends ?? ''} onChange={set('ends')} /></label>
      </div>
      <DocField label="Attestation" value={f.doc} onChange={(r) => setF({ ...f, doc: r })} />
      <button className="btn primary big" disabled={!f.insurer || !f.policy || !f.ends} onClick={async () => {
        if (await act(() => api.rpc('add_my_policy', { p_vehicle: v.id, p_insurer: f.insurer, p_policy: f.policy, p_kind: f.kind, p_starts: f.starts || null, p_ends: f.ends, p_doc: f.doc ?? null }), 'Assurance enregistrée')) onClose();
      }}>Enregistrer l’assurance</button>
    </Sheet>
  );
}

function Revenue() {
  const [days, setDays] = useState(30);
  const rows = useRevenue(days);
  const per = useMemo(() => {
    const m = new Map<string, any>();
    for (const r of rows) { const x = m.get(r.vehicle_id) ?? { ...r, gross: 0, owner_share: 0, rides: 0, tickets: 0, active: 0 }; x.gross += Number(r.gross); x.owner_share += Number(r.owner_share); x.rides += r.rides; x.tickets += r.tickets; if (Number(r.gross) > 0) x.active++; m.set(r.vehicle_id, x); }
    return [...m.values()].sort((a, b) => b.gross - a.gross);
  }, [rows]);
  const tot = (k: string) => per.reduce((t, r) => t + Number(r[k]), 0);
  return (<>
    <div className="row-h"><h1>Recettes</h1>
      <div className="seg" role="tablist">{[7, 30, 90].map((d) => <button key={d} className={days === d ? 'on' : ''} onClick={() => setDays(d)}>{d} j</button>)}</div></div>
    <section className="own-kpis"><div><small>Recettes encaissées</small><b>{money(tot('gross'))}</b></div><div><small>Ma part</small><b>{money(tot('owner_share'))}</b></div>
      <div><small>Courses</small><b>{tot('rides')}</b></div><div><small>Billets à bord</small><b>{tot('tickets')}</b></div></section>
    {per.map((r) => <article key={r.vehicle_id} className="veh">
      <div className="veh-h"><b>{r.plate ?? r.fleet_number}</b><b>{money(r.gross, r.currency)}</b></div>
      <small className="muted">{MODE_LABEL[r.mode]} · {r.company_name} · {r.active} jour(s) d’activité sur {days}</small>
      <small>{r.rides} course(s) · {r.tickets} billet(s) · ma part ({Number(r.owner_share_pct)} %) : <b>{money(r.owner_share, r.currency)}</b></small>
    </article>)}
    <p className="muted"><small>Votre part est calculée sur les montants encaissés avec chaque véhicule, au taux convenu avec la compagnie. Elle est prélevée sur la part de la compagnie : la rémunération des chauffeurs n’est pas modifiée.</small></p>
  </>);
}

function Alerts() {
  const { uid } = useApp();
  const alerts = useQuery((a) => a.select('v_compliance_alerts', { eq: { owner_id: uid! } }), [uid], ['insurance_policies', 'vehicles', 'accidents']).data ?? [];
  const veh = useQuery((a) => a.select('vehicles', { eq: { owner_id: uid! } }), [uid], ['vehicles']).data ?? [];
  const mine = new Set(veh.map((v: any) => v.id));
  const acc = (useQuery((a) => a.select('accidents', { order: 'occurred_at', desc: true }), [], ['accidents']).data ?? []).filter((x: any) => mine.has(x.vehicle_id));
  const plate = (id: string) => { const v: any = veh.find((x: any) => x.id === id); return v ? v.plate ?? v.fleet_number : '—'; };
  return (<>
    <h1>Alertes</h1>
    {!alerts.length && <div className="empty">Tout est en règle : assurances, contrôles techniques et sinistres.</div>}
    {alerts.map((a: any, i: number) => <div key={i} className={'own-alert ' + a.level}><b>{a.title}</b><small>{a.subject}{a.due_on ? ' · échéance ' + date(a.due_on) : ''}</small></div>)}
    <h2>Accidents de mes véhicules</h2>
    {!acc.length && <div className="empty">Aucun accident déclaré.</div>}
    {acc.map((x: any) => <article key={x.id} className="veh">
      <div className="veh-h"><b>{plate(x.vehicle_id)} · {SEVERITY_LABEL[x.severity]}</b><small>{date(x.occurred_at)}</small></div>
      <small>{x.place ?? ''} {x.description ?? ''}</small>
      <small className="muted">{FAULT_LABEL[x.at_fault]} · assurance : {CLAIM_LABEL[x.claim_status]}{x.claim_ref ? ' (' + x.claim_ref + ')' : ''}{x.paid_amount ? ' · indemnisé ' + money(x.paid_amount) : ''}</small>
    </article>)}
  </>);
}

createRoot(document.getElementById('root')!).render(
  <AppRoot roles={['passenger', 'driver', 'company_admin', 'dispatcher', 'super_admin']} appName="RIDE Propriétaire"><App /></AppRoot>,
);
