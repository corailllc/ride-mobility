import { PGliteWorker } from '@electric-sql/pglite/worker';
import type { Api, DemoUser, Eq, Row, SelectOpts } from './api';

const KEY = 'ride-demo-uid:' + (location.pathname.split('/').filter((x) => x && x !== 'index.html').pop() ?? 'app');
const ident = (s: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error('Nom invalide : ' + s);
  return `"${s}"`;
};

// Valeurs JS → paramètres PostgreSQL
const toParam = (v: any) => {
  if (Array.isArray(v)) return '{' + v.map((x) => `"${String(x).replace(/"/g, '\\"')}"`).join(',') + '}';
  if (v !== null && typeof v === 'object') return JSON.stringify(v);
  return v;
};
// Résultats PostgreSQL → même forme que l'API Supabase (nombres, chaînes ISO, tableaux)
const fromRow = (r: Row) => {
  const o: Row = {};
  for (const [k, v] of Object.entries(r)) {
    if (v instanceof Date) o[k] = v.toISOString();
    else if (typeof v === 'string' && /^\{.*\}$/.test(v) && !v.startsWith('{"'))
      o[k] = v === '{}' ? [] : v.slice(1, -1).split(',');
    else o[k] = v;
  }
  return o;
};
const DEMO_PAY = 'https://xunbtgtuqpugpurewmup.supabase.co/functions/v1/corail-pay-demo';
const DEMO_KEY = 'sb_publishable_ia1ZoCMADiCCMWCQnK1_3g_2Nw-Mb6N'; // clé publique Supabase
const PURPOSE: Record<string, string> = { ticket: 'Billet', pass: 'Abonnement', ride: 'Course taxi', booking: 'Voyage réservé', topup: 'Recharge' };
const parsers = { 1700: (x: string) => Number(x), 20: (x: string) => Number(x) };

export async function createDemoApi(): Promise<Api> {
  const db = await PGliteWorker.create(
    new Worker(new URL('./demo/worker.ts', import.meta.url), { type: 'module' }),
  );
  await db.refreshArrayTypes();
  const bc = new BroadcastChannel('ride-demo');
  const listeners = new Set<(u: string | null) => void>();
  // sessionStorage : chaque onglet a sa propre session (voyageur ici, chauffeur là)
  let uid: string | null = sessionStorage.getItem(KEY);
  const setUid = (u: string | null) => {
    uid = u;
    if (u) sessionStorage.setItem(KEY, u); else sessionStorage.removeItem(KEY);
    listeners.forEach((l) => l(uid));
  };

  const local = new EventTarget();
  const changed = () => { bc.postMessage('changed'); local.dispatchEvent(new Event('changed')); };

  // Requête exécutée avec les droits de l'utilisateur connecté (RLS active)
  async function run(sql: string, params: any[] = []): Promise<Row[]> {
    return db.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid ?? '']);
      await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`);
      const r = await tx.query<Row>(sql, params.map(toParam), { parsers });
      return r.rows.map(fromRow);
    });
  }
  // Requête de service (équivalent de la clé service_role, jamais exposée en production)
  async function service(sql: string, params: any[] = []) {
    const r = await db.query<Row>(sql, params.map(toParam), { parsers });
    return r.rows.map(fromRow);
  }

  const where = (eq: Eq = {}, p: any[], extra: string[] = []) => {
    const parts = [...extra];
    for (const [k, v] of Object.entries(eq)) {
      if (v === null) parts.push(`${ident(k)} is null`);
      else { p.push(v); parts.push(`${ident(k)} = $${p.length}`); }
    }
    return parts.length ? ' where ' + parts.join(' and ') : '';
  };

  return {
    mode: 'demo',
    userId: () => uid,
    onAuth(cb) { listeners.add(cb); cb(uid); return () => listeners.delete(cb); },
    async signIn(email) {
      const r = await service(`select id from auth.users where lower(email) = lower($1)`, [email]);
      if (!r.length) throw new Error('Compte inconnu (mode démo : choisissez un compte ci-dessous)');
      setUid(r[0].id);
    },
    async signUp(email, _pw, full_name, phone) {
      const ex = await service(`select 1 from auth.users where lower(email) = lower($1)`, [email]);
      if (ex.length) throw new Error('Un compte existe déjà avec cette adresse.');
      const r = await service(`insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
        [email, { full_name, phone }]);
      setUid(r[0].id); changed();
    },
    async signOut() { setUid(null); },
    async demoUsers() {
      const rows = await service(`select u.id, u.email, p.full_name, p.role::text as role,
        coalesce((select array_to_string(d.modes, ',') from drivers d where d.id = p.id), '') as modes,
        exists (select 1 from fleet_owners o where o.id = p.id) as owner, exists (select 1 from driver_applications x where x.user_id = p.id and x.status <> 'approved') as applicant
        from auth.users u join profiles p on p.id = u.id order by p.role, u.email`);
      const label: Record<string, string> = {
        super_admin: 'Super admin Corail', company_admin: 'Admin compagnie', dispatcher: 'Régulateur',
        driver: 'Chauffeur', passenger: 'Voyageur',
      };
      return rows.map((r: any) => ({ ...r, label: r.owner && r.role === 'passenger' ? 'Propriétaire de flotte' : r.applicant ? 'Candidat chauffeur' : label[r.role] + (r.modes ? ' · ' + r.modes : '') })) as DemoUser[];
    },
    async signInAs(id) { setUid(id); },
    async resetPassword() { /* démo : pas d'e-mail envoyé */ },
    async updatePassword() { /* démo */ },
    async resetDemo() {
      sessionStorage.removeItem(KEY);
      await db.close?.();
      indexedDB.deleteDatabase('/pglite/ride-demo');
      bc.postMessage('reset');
      location.reload();
    },

    async select(table, o: SelectOpts = {}) {
      const p: any[] = [];
      const extra: string[] = [];
      for (const [k, v] of Object.entries(o.in ?? {})) { p.push(v); extra.push(`${ident(k)} = any($${p.length})`); }
      for (const [k, v] of Object.entries(o.gte ?? {})) { p.push(v); extra.push(`${ident(k)} >= $${p.length}`); }
      let sql = `select * from ${ident(table)}` + where(o.eq, p, extra);
      if (o.order) sql += ` order by ${ident(o.order)} ${o.desc ? 'desc' : 'asc'} nulls last`;
      if (o.limit) sql += ` limit ${Number(o.limit)}`;
      return run(sql, p) as any;
    },
    async insert(table, rows) {
      const list = Array.isArray(rows) ? rows : [rows];
      const cols = [...new Set(list.flatMap((r) => Object.keys(r)))];
      const p: any[] = [];
      const values = list.map((r) => '(' + cols.map((c) => {
        if (r[c] === undefined) return 'default';
        p.push(r[c]); return `$${p.length}`;
      }).join(',') + ')');
      const out = await run(`insert into ${ident(table)} (${cols.map(ident).join(',')}) values ${values.join(',')} returning *`, p);
      changed(); return out as any;
    },
    async update(table, eq, patch) {
      const p: any[] = [];
      const sets = Object.entries(patch).map(([k, v]) => { p.push(v); return `${ident(k)} = $${p.length}`; });
      const out = await run(`update ${ident(table)} set ${sets.join(', ')}` + where(eq, p) + ' returning *', p);
      changed(); return out as any;
    },
    async remove(table, eq) {
      const p: any[] = [];
      await run(`delete from ${ident(table)}` + where(eq, p), p); changed();
    },
    async rpc(fn, args = {}, opts = {}) {
      const keys = Object.keys(args);
      const sql = `select * from ${ident(fn)}(${keys.map((k, i) => `${ident(k)} => $${i + 1}`).join(', ')})`;
      const rows = await run(sql, keys.map((k) => args[k]));
      // une fonction qui ne fait que lire ne déclenche pas le rafraîchissement des écrans
      if (!/^(demand_zones|quote_fare|taxi_quote|plan_journey|trip_seats|city_currency|payment_ticket|device_playlist|stop_playlist|search_trips|list_operators|vehicle_revenue|my_vehicle_drivers|avi_board|next_departures|kiosk_status|company_kpis|find_routes|marketing_audience)$/.test(fn)) changed();
      if (opts.set) return rows as any;
      const r = rows[0];
      if (!r) return null as any;
      const ks = Object.keys(r);
      return (ks.length === 1 && ks[0] === fn ? r[fn] : r) as any;
    },

    async invite(email, full_name, role, company_id) {
      const ok = await run(`select is_super_admin() or ($1::uuid is not null and is_admin_of($1::uuid)) as ok`, [company_id]);
      if (!ok[0]?.ok) throw new Error('Accès refusé');
      const ex = await service(`select id from auth.users where lower(email) = lower($1)`, [email]);
      const id = ex[0]?.id ?? (await service(
        `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`, [email, { full_name }]))[0].id;
      await service(`update profiles set role = $2::app_role, company_id = $3, full_name = coalesce(full_name, $4) where id = $1`,
        [id, role, company_id, full_name]);
      changed(); return id;
    },
    // Les paiements de la démo partent vers le compte marchand Corail Pay de TEST
    // (Ride Mobility Congo · CG 977 62 9385), via la fonction serveur corail-pay-demo.
    async checkout(id) {
      const p = (await service(`select amount, purpose, currency as currency_code from payments where id = $1`, [id]))[0];
      if (!p) throw new Error('Paiement introuvable');
      // Le compte de test Corail Pay est en XAF : un montant en XOF (parité 1:1) ou en dollars
      // (≈ 600 FCFA, conversion indicative de démo) est converti pour la session de test.
      const xaf = p.currency_code === 'USD' ? Math.round(Number(p.amount) * 600) : Number(p.amount);
      try {
        const r = await fetch(DEMO_PAY, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: DEMO_KEY },
          body: JSON.stringify({ action: 'create', amount: xaf, label: (PURPOSE[p.purpose] ?? p.purpose) + (p.currency_code === 'USD' ? ` (${Number(p.amount).toFixed(2)} $)` : ''), ref: id,
            return_url: location.origin + location.pathname }) });
        const j = await r.json();
        if (r.ok && j.url) return { url: j.url, session: j.id, external: true };
        console.warn('Corail Pay (démo) :', j.error);
      } catch (e) { console.warn('Corail Pay (démo) injoignable', e); }
      return { simulated: true };
    },
    async paymentStatus(session) {
      const r = await fetch(DEMO_PAY, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: DEMO_KEY },
        body: JSON.stringify({ action: 'status', id: session }) });
      const j = await r.json().catch(() => ({}));
      return j.paymentStatus ?? 'unknown';
    },
    // Démo : le fichier est gardé dans le navigateur (adresse data:), 2 Mo au plus
    async uploadMedia(file) {
      if (file.size > 2e6) throw new Error('Mode démo : fichier de 2 Mo au plus');
      return await new Promise<string>((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => ko(new Error('Lecture impossible')); r.readAsDataURL(file); });
    },
    async uploadPrivate(file) {
      if (file.size > 2e6) throw new Error('Mode démo : fichier de 2 Mo au plus');
      return await new Promise<string>((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => ko(new Error('Lecture impossible')); r.readAsDataURL(file); });
    },
    async fileUrl(ref) { return ref && ref.startsWith('data:') ? ref : null; },
    async invoke(fn) { throw new Error(`Mode démo : la fonction serveur « ${fn} » n’est disponible qu’en production`); },
    async simulatePayment(id, success) {
      await service(`select confirm_payment($1, $2, $3)`, [id, 'CP-DEMO-' + Date.now().toString(36).toUpperCase(), success]);
      changed();
    },
    watch(_tables, cb) {
      // Rafraîchit après chaque écriture (cet onglet ou un autre), avec un léger délai pour regrouper
      let pending: ReturnType<typeof setTimeout> | undefined;
      const later = () => { clearTimeout(pending); pending = setTimeout(cb, 150 + Math.random() * 250); };
      const h = (e: MessageEvent) => (e.data === 'reset' ? location.reload() : later());
      bc.addEventListener('message', h);
      local.addEventListener('changed', later);
      const t = setInterval(cb, 20000);
      return () => { bc.removeEventListener('message', h); local.removeEventListener('changed', later); clearInterval(t); clearTimeout(pending); };
    },
  };
}
