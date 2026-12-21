// Synchronise l'audience consentante d'une compagnie vers son audience Mailchimp.
// Secret serveur : MAILCHIMP_API_KEY. Préfixe du serveur et identifiant d'audience :
// table marketing_settings (console › Marketing).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { cors, json } from './cors.ts';
import { crypto as stdCrypto } from 'jsr:@std/crypto@1';

async function md5(s: string) {
  const buf = await stdCrypto.subtle.digest('MD5', new TextEncoder().encode(s.toLowerCase()));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const key = Deno.env.get('MAILCHIMP_API_KEY');
  if (!key) return json({ error: 'Mailchimp n’est pas encore configuré sur le serveur (MAILCHIMP_API_KEY)' }, 503);
  const auth = req.headers.get('Authorization') ?? '';
  const user = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { company_id } = await req.json();
  const { data: ok } = await user.rpc('is_admin_of', { cid: company_id });
  if (!ok) return json({ error: 'Accès refusé' }, 403);
  const { data: st } = await admin.from('marketing_settings').select('*').eq('company_id', company_id).single();
  if (!st?.audience_id || !st?.mailchimp_server) return json({ error: 'Renseignez le serveur et l’audience Mailchimp' }, 400);
  const { data: aud, error } = await user.rpc('marketing_audience', { p_company: company_id });
  if (error) return json({ error: error.message }, 400);

  let synced = 0;
  for (const c of aud ?? []) {
    const [first, ...rest] = String(c.full_name ?? '').split(' ');
    const r = await fetch(`https://${st.mailchimp_server}.api.mailchimp.com/3.0/lists/${st.audience_id}/members/${await md5(c.email)}`, {
      method: 'PUT',
      headers: { Authorization: 'Basic ' + btoa('ride:' + key), 'Content-Type': 'application/json' },
      body: JSON.stringify({ email_address: c.email, status_if_new: 'subscribed',
        merge_fields: { FNAME: first ?? '', LNAME: rest.join(' '), CITY: c.city ?? '', TRIPS: Number(c.trips ?? 0) } }),
    });
    if (r.ok) synced++;
  }
  await admin.from('marketing_settings').update({ last_sync_at: new Date().toISOString(), last_sync_count: synced }).eq('company_id', company_id);
  return json({ synced, total: aud?.length ?? 0 });
});
