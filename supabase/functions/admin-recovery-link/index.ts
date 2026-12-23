// Lien de réinitialisation du mot de passe généré par un administrateur, sans envoi d'e-mail
// (utile tant que l'envoi d'e-mails du projet est limité). Le lien est à usage unique et expire.
// Super admin : tout compte. Administrateur de compagnie : comptes de SA compagnie (hors super admin).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { cors, json } from './cors.ts';

const BASE = 'https://corailllc.github.io/ride-mobility/app/';
const APP_OF: Record<string, string> = { super_admin: 'super-console/', company_admin: 'console/', dispatcher: 'console/', driver: 'driver/', passenger: 'passenger/' };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const auth = req.headers.get('Authorization') ?? '';
  const user = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { user_id } = await req.json();
  const { data: target } = await admin.from('profiles').select('id, role, company_id').eq('id', user_id).single();
  if (!target) return json({ error: 'Compte introuvable' }, 404);
  const { data: isSuper } = await user.rpc('is_super_admin');
  const { data: isAdmin } = target.company_id ? await user.rpc('is_admin_of', { cid: target.company_id }) : { data: false };
  if (!isSuper && !(isAdmin && target.role !== 'super_admin')) return json({ error: 'Accès refusé' }, 403);
  const { data: u, error: e1 } = await admin.auth.admin.getUserById(user_id);
  if (e1 || !u?.user?.email) return json({ error: 'Compte sans e-mail' }, 400);
  const { data, error } = await admin.auth.admin.generateLink({
    type: 'recovery', email: u.user.email, options: { redirectTo: BASE + (APP_OF[target.role] ?? 'passenger/') },
  });
  if (error) return json({ error: error.message }, 400);
  await admin.from('audit_log').insert({ action: 'password_reset_link', entity: 'profiles', entity_id: user_id, detail: { by_super: !!isSuper } });
  return json({ link: data.properties?.action_link, email: u.user.email });
});
