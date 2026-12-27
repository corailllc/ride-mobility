import { createClient } from '@supabase/supabase-js';
import type { Api, Eq, Row, SelectOpts } from './api';

export function createSupabaseApi(url: string, key: string): Api {
  const sb = createClient(url, key);
  let uid: string | null = null;
  const listeners = new Set<(u: string | null) => void>();
  sb.auth.getSession().then(({ data }) => { uid = data.session?.user.id ?? null; listeners.forEach((l) => l(uid)); });
  const recovery = new Set<() => void>();
  let recovering = /type=recovery/.test(location.hash);
  sb.auth.onAuthStateChange((e, s) => {
    uid = s?.user.id ?? null; listeners.forEach((l) => l(uid));
    if (e === 'PASSWORD_RECOVERY') { recovering = true; recovery.forEach((r) => r()); }
  });
  // Lien des e-mails (confirmation, mot de passe oublié) : dans l'APK la page est servie depuis
  // « https://localhost », adresse qu'un lien d'e-mail ne peut pas ouvrir ; on renvoie alors vers
  // la version en ligne de l'app voyageur, où le nouveau mot de passe est choisi.
  const WEB_PASSENGER = 'https://corailllc.github.io/ride-mobility/app/passenger/';
  const inApk = () => !!(window as any).Capacitor?.isNativePlatform?.() || location.hostname === 'localhost' && !location.port;
  const here = () => inApk() ? WEB_PASSENGER : location.origin + location.pathname;

  const fail = (e: { message: string } | null) => { if (e) throw new Error(e.message); };
  const applyEq = (q: any, eq?: Eq) => {
    for (const [k, v] of Object.entries(eq ?? {})) q = v === null ? q.is(k, null) : q.eq(k, v);
    return q;
  };

  return {
    mode: 'supabase',
    userId: () => uid,
    onAuth(cb) { listeners.add(cb); cb(uid); return () => listeners.delete(cb); },
    async signIn(email, password) { fail((await sb.auth.signInWithPassword({ email, password })).error); },
    async signUp(email, password, full_name, phone) {
      const { data, error } = await sb.auth.signUp({ email, password, options: { data: { full_name, phone }, emailRedirectTo: here() } });
      fail(error);
      // Supabase renvoie un utilisateur sans identité si l'adresse existe déjà
      if (data.user && (data.user.identities ?? []).length === 0) throw new Error('Un compte existe déjà avec cette adresse : connectez-vous ou réinitialisez le mot de passe.');
      return { needsConfirm: !data.session };
    },
    async resetPassword(email) { fail((await sb.auth.resetPasswordForEmail(email, { redirectTo: here() })).error); },
    async updatePassword(password) { fail((await sb.auth.updateUser({ password })).error); recovering = false; },
    onRecovery(cb) { recovery.add(cb); if (recovering) cb(); return () => recovery.delete(cb); },
    async signOut() { await sb.auth.signOut(); },

    async select(table, o: SelectOpts = {}) {
      let q: any = applyEq(sb.from(table).select('*'), o.eq);
      for (const [k, v] of Object.entries(o.in ?? {})) q = q.in(k, v);
      for (const [k, v] of Object.entries(o.gte ?? {})) q = q.gte(k, v);
      if (o.order) q = q.order(o.order, { ascending: !o.desc });
      if (o.limit) q = q.limit(o.limit);
      const { data, error } = await q; fail(error); return data ?? [];
    },
    async insert(table, rows) {
      const { data, error } = await sb.from(table).insert(rows as Row).select(); fail(error); return (data ?? []) as any;
    },
    async update(table, eq, patch) {
      const { data, error } = await applyEq(sb.from(table).update(patch), eq).select(); fail(error); return data ?? [];
    },
    async remove(table, eq) { const { error } = await applyEq(sb.from(table).delete(), eq); fail(error); },
    async rpc(fn, args = {}) { const { data, error } = await sb.rpc(fn, args); fail(error); return data as any; },

    async invite(email, full_name, role, company_id) {
      const { data, error } = await sb.functions.invoke('invite-user', { body: { email, full_name, role, company_id } });
      fail(error); return data.user_id;
    },
    async checkout(payment_id) {
      const { data, error } = await sb.functions.invoke('corail-pay-checkout', {
        // retour sur la page de l'app, sans ancre ni paramètres précédents
        body: { payment_id, return_url: window.location.origin + window.location.pathname },
      });
      fail(error); return { url: data.checkout_url };
    },
    async uploadMedia(file, bucket) {
      const ext = (file.name.split('.').pop() ?? 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
      const path = `${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.${ext}`;
      fail((await sb.storage.from(bucket).upload(path, file, { contentType: file.type, upsert: false })).error);
      return sb.storage.from(bucket).getPublicUrl(path).data.publicUrl;
    },
    async uploadPrivate(file, bucket) {
      const ext = (file.name.split('.').pop() ?? 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
      const { data: u } = await sb.auth.getUser();
      const path = `${u.user?.id ?? 'anonyme'}/${crypto.randomUUID()}.${ext}`;
      fail((await sb.storage.from(bucket).upload(path, file, { contentType: file.type, upsert: false })).error);
      return `${bucket}/${path}`;
    },
    async fileUrl(ref) {
      if (!ref || /^(data:|https?:)/.test(ref)) return ref || null;
      const i = ref.indexOf('/'); if (i < 0) return null;
      const r = await sb.storage.from(ref.slice(0, i)).createSignedUrl(ref.slice(i + 1), 3600);
      return r.data?.signedUrl ?? null;
    },
    async verifyPayment(payment_id) {
      const { data, error } = await sb.functions.invoke('corail-pay-checkout', { body: { payment_id, action: 'verify' } });
      fail(error); return data?.status ?? 'pending';
    },
    async invoke(fn, body) { const { data, error } = await sb.functions.invoke(fn, { body }); fail(error); return data; },
    watch(tables, cb) {
      const ch = sb.channel('watch-' + tables.join('-') + Math.random());
      for (const t of tables) ch.on('postgres_changes', { event: '*', schema: 'public', table: t }, cb);
      ch.subscribe();
      const timer = setInterval(cb, 30000);
      return () => { clearInterval(timer); sb.removeChannel(ch); };
    },
  };
}
