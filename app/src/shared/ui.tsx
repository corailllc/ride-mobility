import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Api, DemoUser, Row } from './api';
import { getApi } from './api';
import { ROLE_LABEL, STATUS_LABEL } from './labels';

// ---------------------------------------------------------------------
// Contexte : API + profil de l'utilisateur connecté
// ---------------------------------------------------------------------
interface Ctx { api: Api; uid: string | null; profile: Row | null; reloadProfile: () => void }
const C = createContext<Ctx | null>(null);
export const useApp = () => useContext(C)!;

export function AppRoot({ children, roles, appName, theme = 'light' }: {
  children: React.ReactNode; roles: string[]; appName: string; theme?: 'light' | 'dark';
}) {
  const [api, setApi] = useState<Api | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [uid, setUid] = useState<string | null>(null);
  const [profile, setProfile] = useState<Row | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => { getApi().then(setApi).catch((e) => setErr(String(e?.message ?? e))); }, []);
  useEffect(() => api?.onAuth(setUid), [api]);
  // Retour par le lien « mot de passe oublié » : on affiche le formulaire de nouveau mot de passe
  const [recovering, setRecovering] = useState(false);
  useEffect(() => api?.onRecovery?.(() => setRecovering(true)), [api]);
  // Retour de la page de paiement Corail Pay (?paiement=ok&ref=…) : on vérifie la session
  // et on délivre le titre sans attendre la notification serveur, puis on nettoie l'adresse.
  const [payNote, setPayNote] = useState<string | null>(null);
  useEffect(() => {
    if (!api || !uid) return;
    const q = new URLSearchParams(location.search); const st = q.get('paiement'), ref = q.get('ref');
    if (!st || !ref) return;
    history.replaceState(null, '', location.pathname + location.hash);
    if (st !== 'ok') { setPayNote('Paiement annulé : rien n’a été débité.'); return; }
    setPayNote('Vérification du paiement Corail Pay…');
    const check = async (n: number): Promise<void> => {
      const r = await api.verifyPayment?.(ref).catch(() => 'pending');
      if (r === 'succeeded') { setPayNote('✓ Paiement confirmé : votre titre est disponible.'); setTick((t) => t + 1); }
      else if (n > 0) { await new Promise((ok) => setTimeout(ok, 4000)); return check(n - 1); }
      else setPayNote('Paiement en cours de confirmation par Corail Pay : votre titre apparaîtra dès réception.');
    };
    check(5);
  }, [api, uid]);
  useEffect(() => {
    if (!api || !uid) { setProfile(null); return; }
    api.select('v_profiles', { eq: { id: uid } }).then((r) => setProfile(r[0] ?? null));
  }, [api, uid, tick]);

  if (err) return <div className="boot">Erreur de démarrage : {err}</div>;
  if (!api) return <div className="boot"><span className="spin" />Chargement de {appName}…</div>;
  const ctx = { api, uid, profile, reloadProfile: () => setTick((t) => t + 1) };
  const allowed = profile && roles.includes(profile.role);
  return (
    <C.Provider value={ctx}>
      <ToastHost>
        {payNote && <div className="pay-note" role="status" onClick={() => setPayNote(null)}>{payNote}</div>}
        {recovering ? <Login roles={roles} appName={appName} theme={theme} startMode="reset" onDone={() => setRecovering(false)} />
          : !uid || !profile ? <Login roles={roles} appName={appName} theme={theme} />
          : !allowed ? <Denied appName={appName} roles={roles} />
          : children}
      </ToastHost>
    </C.Provider>
  );
}

function Login({ roles, appName, theme, startMode, onDone }: { roles: string[]; appName: string; theme: string; startMode?: 'reset'; onDone?: () => void }) {
  const { api } = useApp();
  const [users, setUsers] = useState<DemoUser[]>([]);
  type Mode = 'signin' | 'signup' | 'forgot' | 'reset';
  const [mode, setMode] = useState<Mode>(startMode ?? 'signin');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [show, setShow] = useState(false);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const canSignup = roles.includes('passenger');
  useEffect(() => { api.demoUsers?.().then((u) => setUsers(u.filter((x) => roles.includes(x.role)))); }, [api]);
  useEffect(() => api.onRecovery?.(() => { setMode('reset'); setInfo(''); setErr(''); }), [api]);
  const switchTo = (m: Mode) => { setMode(m); setErr(''); setInfo(''); setPw(''); setPw2(''); };
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setInfo('');
    if ((mode === 'signup' || mode === 'reset') && api.mode === 'supabase') {
      if (pw.length < 8) return setErr('Le mot de passe doit faire au moins 8 caractères.');
      if (pw !== pw2) return setErr('Les deux mots de passe ne sont pas identiques.');
    }
    setBusy(true);
    try {
      if (mode === 'signin') await api.signIn(email.trim(), pw);
      else if (mode === 'signup') {
        const r = await api.signUp(email.trim(), pw, name.trim(), phone.trim() || undefined);
        if (r && r.needsConfirm) { switchTo('signin'); setInfo(`Compte créé. Un e-mail de confirmation a été envoyé à ${email.trim()} : cliquez sur le lien, puis connectez-vous.`); }
      } else if (mode === 'forgot') {
        await api.resetPassword!(email.trim());
        setInfo(api.mode === 'demo' ? 'En démo, aucun e-mail n’est envoyé : choisissez un compte ci-dessous.'
          : `Si un compte existe pour ${email.trim()}, un lien de réinitialisation vient d’être envoyé. Ouvrez-le sur cet appareil.`);
      } else {
        await api.updatePassword!(pw);
        setInfo('Mot de passe modifié. Vous êtes connecté.'); setMode('signin');
        history.replaceState(null, '', location.pathname + location.search); setTimeout(() => onDone?.(), 1200);
      }
    } catch (x: any) {
      const m = String(x.message ?? x);
      setErr(/Invalid login credentials/i.test(m) ? 'E-mail ou mot de passe incorrect.'
        : /Email not confirmed/i.test(m) ? 'Adresse pas encore confirmée : ouvrez le lien reçu par e-mail.'
        : /rate limit|too many|security purposes|after \d+ seconds/i.test(m) ? 'Demande déjà envoyée : patientez une minute avant de réessayer. Si vous venez de créer votre compte, vérifiez votre boîte mail (et les indésirables).'
        : /User already registered/i.test(m) ? 'Un compte existe déjà avec cette adresse : connectez-vous ou utilisez « Mot de passe oublié ».'
        : /Password should be/i.test(m) ? 'Mot de passe trop faible : au moins 8 caractères.' : m);
    } finally { setBusy(false); }
  };
  const title = { signin: 'Connexion', signup: 'Créer un compte voyageur', forgot: 'Mot de passe oublié', reset: 'Nouveau mot de passe' }[mode];
  return (
    <div className={'login ' + theme}>
      <div className="login-card">
        <img src={new URL('./assets/ride-logo.jpg', import.meta.url).href} alt="RIDE" className="login-logo" />
        <h1>{appName}</h1>
        <p className="muted" style={{ margin: '-4px 0 6px' }}>{title}</p>
        <form onSubmit={go} className="stack">
          {mode === 'signup' && <>
            <input placeholder="Nom complet" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required />
            <input type="tel" placeholder="Téléphone (facultatif)" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </>}
          {mode !== 'reset' && <input type="email" placeholder="E-mail" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />}
          {mode !== 'forgot' && <div className="pw-row">
            <input type={show ? 'text' : 'password'} placeholder={mode === 'reset' ? 'Nouveau mot de passe' : 'Mot de passe'}
                   autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                   value={pw} onChange={(e) => setPw(e.target.value)} required={api.mode === 'supabase'} />
            <button type="button" className="link" onClick={() => setShow(!show)} aria-label={show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}>{show ? 'Masquer' : 'Afficher'}</button>
          </div>}
          {(mode === 'signup' || mode === 'reset') && api.mode === 'supabase' &&
            <input type={show ? 'text' : 'password'} placeholder="Confirmer le mot de passe" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required />}
          {(mode === 'signup' || mode === 'reset') && api.mode === 'supabase' && <small className="muted">Au moins 8 caractères.</small>}
          {err && <p className="error">{err}</p>}
          {info && <p className="notice">{info}</p>}
          <button className="btn primary" disabled={busy}>{busy ? 'Patientez…' :
            { signin: 'Se connecter', signup: 'Créer mon compte', forgot: 'Envoyer le lien', reset: 'Enregistrer le mot de passe' }[mode]}</button>
          {mode === 'signin' && <button type="button" className="link" onClick={() => switchTo('forgot')}>Mot de passe oublié ?</button>}
          {mode === 'signin' && canSignup && <button type="button" className="link" onClick={() => switchTo('signup')}>Pas encore de compte ? Créer un compte voyageur</button>}
          {(mode === 'signup' || mode === 'forgot') && <button type="button" className="link" onClick={() => switchTo('signin')}>← Retour à la connexion</button>}
        </form>
        {api.mode === 'demo' && (
          <div className="demo-box">
            <p><b>Mode démo</b> · base de données dans votre navigateur, partagée entre les apps.</p>
            {users.map((u) => (
              <button key={u.id} className="demo-user" onClick={() => api.signInAs!(u.id)}>
                <b>{u.full_name}</b><span>{u.label}</span>
              </button>
            ))}
            <button className="link" onClick={() => confirm('Remettre la démo à zéro ?') && api.resetDemo!()}>
              Remettre la démo à zéro
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function Denied({ appName, roles }: { appName: string; roles: string[] }) {
  const { api, profile } = useApp();
  return (
    <div className="login"><div className="login-card">
      <h1>{appName}</h1>
      <p>Votre compte ({ROLE_LABEL[profile?.role]}) n’a pas accès à cette application.</p>
      <p className="muted">Rôles autorisés : {roles.map((r) => ROLE_LABEL[r]).join(', ')}.</p>
      <button className="btn" onClick={() => api.signOut()}>Changer de compte</button>
    </div></div>
  );
}

// ---------------------------------------------------------------------
// Données
// ---------------------------------------------------------------------
// Cache des requêtes : la donnée déjà connue s'affiche tout de suite, puis elle est rafraîchie
// en arrière-plan ; deux écrans qui demandent la même chose partagent une seule requête.
// Les tables publiques de référence (villes, arrêts, lignes, tarifs…) sont aussi gardées sur le
// téléphone pour un démarrage instantané ; les données personnelles restent en mémoire seulement.
const QC = new Map<string, { data: any; at: number }>();
const INFLIGHT = new Map<string, Promise<any>>();
const PERSIST = /["'`](cities|countries|stops|v_stops|v_lines|lines|v_line_stops|line_stops|transfers|fare_policies|intercity_routes|v_line_templates|v_line_template_stops|v_pass_products|toll_points)["'`]/;
const LS = 'ride-qc-v1:';
function qcGet(k: string) {
  const m = QC.get(k); if (m) return m.data;
  if (!PERSIST.test(k)) return undefined;
  try { const v = localStorage.getItem(LS + k); if (v) { const d = JSON.parse(v); QC.set(k, { data: d, at: 0 }); return d; } } catch { /* stockage indisponible */ }
  return undefined;
}
function qcSet(k: string, d: any) {
  QC.set(k, { data: d, at: Date.now() });
  if (PERSIST.test(k)) try { const v = JSON.stringify(d); if (v.length < 400_000) localStorage.setItem(LS + k, v); } catch { /* quota */ }
}
export function useQuery<T = Row[]>(fn: (api: Api) => Promise<T>, deps: any[] = [], watch?: string[]) {
  const { api, uid } = useApp();
  const key = api.mode + '|' + (uid ?? '') + '|' + fn.toString().replace(/\s+/g, ' ') + '|' + JSON.stringify(deps);
  // la donnée est rangée avec la requête qui l'a produite : quand les paramètres changent (autre ville, autre compagnie),
  // l'écran ne montre jamais, même un instant, le résultat de la requête précédente
  const [slot, setSlot] = useState<{ k: string; d: T | null }>(() => ({ k: key, d: qcGet(key) ?? null }));
  const data: T | null = slot.k === key ? slot.d : (qcGet(key) ?? null);
  const setData = useCallback((d: T | null, k: string) => setSlot({ k, d }), []);
  const [error, setError] = useState<string | null>(null);
  const fnRef = useRef(fn); fnRef.current = fn;
  const keyRef = useRef(key); keyRef.current = key;
  // share = true au montage (requête partagée) ; un rafraîchissement demandé après une action repart toujours du serveur
  const reload = useCallback((share?: unknown) => {
    const k = keyRef.current;
    let p = share === true ? INFLIGHT.get(k) : undefined;
    if (!p) { const q: Promise<any> = fnRef.current(api).finally(() => { if (INFLIGHT.get(k) === q) INFLIGHT.delete(k); }); p = q; INFLIGHT.set(k, q); }
    p.then((d) => { qcSet(k, d); if (keyRef.current === k) { setData(d, k); setError(null); } })
     .catch((e) => { console.error('Requête :', e.message); if (keyRef.current === k) setError(e.message); });
  }, [api]);
  useEffect(() => { const c = qcGet(key); setData(c !== undefined ? c : null, key); reload(true); }, [reload, key]);
  // mises à jour en direct regroupées : au plus un rafraîchissement toutes les 3 s
  useEffect(() => {
    if (!watch) return undefined;
    let t: any = null, last = 0;
    const kick = () => { if (t) return; const wait = Math.max(0, 3000 - (Date.now() - last)); t = setTimeout(() => { t = null; last = Date.now(); reload(); }, wait); };
    const off = api.watch(watch, kick);
    return () => { off(); if (t) clearTimeout(t); };
  }, [api, reload, watch?.join()]);
  return { data, error, reload, loading: data === null && !error };
}

// Hash router minimal : #/page/param
export function useRoute(): [string[], (p: string) => void] {
  const get = () => (location.hash.replace(/^#\/?/, '') || '').split('/').filter(Boolean);
  const [r, setR] = useState(get);
  useEffect(() => { const h = () => setR(get()); addEventListener('hashchange', h); return () => removeEventListener('hashchange', h); }, []);
  return [r, (p: string) => { location.hash = '#/' + p; }];
}

// ---------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------
const T = createContext<(m: string, kind?: 'ok' | 'err') => void>(() => {});
export const useToast = () => useContext(T);
function ToastHost({ children }: { children: React.ReactNode }) {
  const [list, setList] = useState<{ id: number; m: string; kind: string }[]>([]);
  const push = useCallback((m: string, kind: 'ok' | 'err' = 'ok') => {
    const id = Date.now() + Math.random();
    setList((l) => [...l, { id, m, kind }]);
    setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), 4200);
  }, []);
  return <T.Provider value={push}>{children}
    <div className="toasts">{list.map((t) => <div key={t.id} className={'toast ' + t.kind}>{t.m}</div>)}</div>
  </T.Provider>;
}

/** Exécute une action et affiche le résultat */
export function useAction() {
  const toast = useToast();
  return useCallback(async <R,>(fn: () => Promise<R>, okMsg?: string): Promise<R | undefined> => {
    try { const r = await fn(); if (okMsg) toast(okMsg); return r; }
    catch (e: any) { toast(e.message ?? String(e), 'err'); return undefined; }
  }, [toast]);
}

// ---------------------------------------------------------------------
// Composants
// ---------------------------------------------------------------------
export const Badge = ({ v, map = STATUS_LABEL }: { v: string; map?: Record<string, string> }) =>
  <span className={'badge b-' + v}>{map[v] ?? v}</span>;

export const Stat = ({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) =>
  <div className="stat"><span>{label}</span><b>{value}</b>{sub && <small>{sub}</small>}</div>;

export interface Col { key: string; label: string; render?: (r: Row) => React.ReactNode; width?: string }
export function Table({ rows, cols, onRow, empty = 'Aucune donnée' }: {
  rows: Row[] | null; cols: Col[]; onRow?: (r: Row) => void; empty?: string;
}) {
  if (!rows) return <div className="muted pad">Chargement…</div>;
  if (!rows.length) return <div className="empty">{empty}</div>;
  return (
    <div className="table-wrap"><table>
      <thead><tr>{cols.map((c) => <th key={c.key} style={{ width: c.width }}>{c.label}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => (
        <tr key={r.id ?? i} onClick={onRow ? () => onRow(r) : undefined} className={onRow ? 'click' : ''}>
          {cols.map((c) => <td key={c.key}>{c.render ? c.render(r) : fmt(r[c.key])}</td>)}
        </tr>))}
      </tbody>
    </table></div>
  );
}
const fmt = (v: any) => v == null || v === '' ? '—' : Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? 'Oui' : 'Non') : String(v);

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', h); return () => removeEventListener('keydown', h); }, [onClose]);
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={'modal' + (wide ? ' wide' : '')} role="dialog" aria-label={title}>
        <header><h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="Fermer">×</button></header>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

// Formulaire déclaratif
export interface Field {
  key: string; label: string;
  type?: 'text' | 'number' | 'select' | 'multi' | 'checkbox' | 'color' | 'time' | 'date' | 'datetime' | 'email' | 'textarea';
  options?: { value: string; label: string }[];
  required?: boolean; step?: string; help?: string; hidden?: boolean; readOnly?: boolean;
}
export function Form({ fields, initial, onSubmit, submitLabel = 'Enregistrer', onDelete, children }: {
  fields: Field[]; initial?: Row; onSubmit: (v: Row) => Promise<any> | void; submitLabel?: string;
  onDelete?: () => void; children?: React.ReactNode;
}) {
  const [v, setV] = useState<Row>(() => {
    const o: Row = { ...(initial ?? {}) };
    for (const f of fields) {
      if (o[f.key] === undefined) o[f.key] = f.type === 'multi' ? [] : f.type === 'checkbox' ? false : '';
      if (f.type === 'datetime' && o[f.key]) o[f.key] = toLocalInput(o[f.key]);
      if (f.type === 'time' && o[f.key]) o[f.key] = String(o[f.key]).slice(0, 5);
    }
    return o;
  });
  const [busy, setBusy] = useState(false);
  const set = (k: string, x: any) => setV((o) => ({ ...o, [k]: x }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    const out: Row = {};
    for (const f of fields) {
      if (f.hidden || f.readOnly) continue;
      let x = v[f.key];
      if (f.type === 'number') x = x === '' ? null : Number(x);
      else if (f.type === 'datetime') x = x ? new Date(x).toISOString() : null;
      else if (x === '' && f.type !== 'text' && f.type !== 'textarea') x = null;
      else if (x === '') x = null;
      // nouvelle ligne : un champ facultatif laissé vide garde la valeur par défaut de la base
      if (x === null && !(initial as any)?.id && !(initial as any)?.[f.key]) continue;
      out[f.key] = x;
    }
    try { await onSubmit(out); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="form">
      {fields.filter((f) => !f.hidden).map((f) => (
        <label key={f.key} className={'field' + (f.type === 'checkbox' ? ' check' : '') + (f.type === 'multi' || f.type === 'textarea' ? ' full' : '')}>
          <span>{f.label}{f.required && ' *'}</span>
          {f.type === 'select' ? (
            <select value={v[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)} required={f.required} disabled={f.readOnly}>
              <option value="">—</option>
              {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          ) : f.type === 'multi' ? (
            <div className="chips">{f.options?.map((o) => {
              const on = (v[f.key] ?? []).includes(o.value);
              return <button type="button" key={o.value} className={'chip' + (on ? ' on' : '')}
                onClick={() => set(f.key, on ? v[f.key].filter((x: string) => x !== o.value) : [...(v[f.key] ?? []), o.value])}>{o.label}</button>;
            })}</div>
          ) : f.type === 'checkbox' ? (
            <input type="checkbox" checked={!!v[f.key]} onChange={(e) => set(f.key, e.target.checked)} />
          ) : f.type === 'textarea' ? (
            <textarea value={v[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)} rows={3} />
          ) : (
            <input type={f.type === 'datetime' ? 'datetime-local' : f.type ?? 'text'} step={f.step ?? (f.type === 'number' ? 'any' : undefined)}
              value={v[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)} required={f.required} readOnly={f.readOnly} />
          )}
          {f.help && <small className="muted">{f.help}</small>}
        </label>
      ))}
      {children}
      <div className="form-actions">
        {onDelete && <button type="button" className="btn danger" onClick={onDelete}>Supprimer</button>}
        <span style={{ flex: 1 }} />
        <button className="btn primary" disabled={busy}>{busy ? '…' : submitLabel}</button>
      </div>
    </form>
  );
}
const toLocalInput = (s: string) => { const d = new Date(s); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
export const opts = (rows: Row[] | null, label = 'name', value = 'id') => (rows ?? []).map((r) => ({ value: String(r[value]), label: String(r[label]) }));
export const enumOpts = (map: Record<string, string>, keys?: readonly string[]) =>
  (keys ?? Object.keys(map)).map((k) => ({ value: k, label: map[k] }));

/** Page standard : liste + création + édition + suppression d'une table */
export function Resource({ title, intro, view, table, cols, fields, filter, defaults, canEdit = true, canCreate = true, canDelete = true, extra, order, desc, toolbar, pk = 'id' }: {
  title: string; intro?: string; view: string; table: string; cols: Col[]; fields: Field[];
  filter?: Row; defaults?: Row; canEdit?: boolean; canCreate?: boolean; canDelete?: boolean;
  extra?: (r: Row, close: () => void) => React.ReactNode; order?: string; desc?: boolean; toolbar?: React.ReactNode; pk?: string;
}) {
  const act = useAction();
  const { api } = useApp();
  const { data, reload } = useQuery((a) => a.select(view, { eq: filter, order, desc }), [JSON.stringify(filter)], [table]);
  const [edit, setEdit] = useState<Row | null>(null);
  const save = async (v: Row) => {
    const r = await act(() => edit![pk] && !(pk !== 'id' && edit!.__new)
      ? api.update(table, { [pk]: edit![pk] }, v)
      : api.insert(table, { ...defaults, ...v }), 'Enregistré');
    if (r) { setEdit(null); reload(); }
  };
  const del = async () => {
    if (!confirm('Supprimer définitivement cet élément ?')) return;
    const r = await act(() => api.remove(table, { [pk]: edit![pk] }).then(() => true), 'Supprimé');
    if (r) { setEdit(null); reload(); }
  };
  return (
    <section className="page">
      <header className="page-head">
        <div><h1>{title}</h1>{intro && <p className="muted">{intro}</p>}</div>
        <div className="row">{toolbar}{canCreate && <button className="btn primary" onClick={() => setEdit({ ...defaults, __new: true })}>+ Ajouter</button>}</div>
      </header>
      <Table rows={data} cols={cols} onRow={canEdit ? setEdit : undefined} />
      {edit && (
        <Modal title={edit.id ? 'Modifier' : 'Ajouter'} onClose={() => setEdit(null)} wide>
          <Form fields={fields} initial={edit} onSubmit={save} onDelete={edit.id && canDelete ? del : undefined} />
          {edit.id && extra?.(edit, () => { setEdit(null); reload(); })}
        </Modal>
      )}
    </section>
  );
}
// ---------------------------------------------------------------------
// Mise en page des consoles
// ---------------------------------------------------------------------
export interface NavItem { id: string; label: string; icon: string; group?: string }
export function ConsoleLayout({ product, nav, route, children, subtitle }: {
  product: string; nav: NavItem[]; route: string; children: React.ReactNode; subtitle?: React.ReactNode;
}) {
  const { api, profile } = useApp();
  const [open, setOpen] = useState(false);
  const groups = useMemo(() => [...new Set(nav.map((n) => n.group ?? ''))], [nav]);
  return (
    <div className={'console' + (open ? ' nav-open' : '')}>
      <aside className="side">
        <div className="brand">
          <img src={new URL('./assets/ride-logo-blanc.png', import.meta.url).href} alt="" />
          <div><b>{product}</b><small>{subtitle}</small></div>
        </div>
        <nav>{groups.map((g) => (
          <div key={g}>{g && <p className="nav-group">{g}</p>}
            {nav.filter((n) => (n.group ?? '') === g).map((n) => (
              <a key={n.id} href={'#/' + n.id} className={route === n.id ? 'on' : ''} onClick={() => setOpen(false)}>
                <span className="ic">{n.icon}</span>{n.label}
              </a>))}
          </div>))}
        </nav>
        <div className="me">
          <b>{profile?.full_name}</b><small>{ROLE_LABEL[profile?.role]}{profile?.company_name ? ' · ' + profile.company_name : ''}</small>
          <button className="link light" onClick={() => api.signOut()}>Se déconnecter</button>
          {api.mode === 'demo' && <small className="demo-tag">Mode démo</small>}
        </div>
      </aside>
      <button className="burger" onClick={() => setOpen(!open)} aria-label="Menu">☰</button>
      <main className="main">{children}</main>
    </div>
  );
}
