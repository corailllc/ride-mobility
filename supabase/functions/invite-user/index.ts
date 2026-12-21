// Crée ou invite un compte et lui attribue un rôle.
// Super admin : tout rôle. Administrateur de compagnie : régulateur, chauffeur ou admin de SA compagnie.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { cors, json } from '../_shared/cors.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const auth = req.headers.get('Authorization') ?? '';
  const user = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { email, full_name, role, company_id } = await req.json();
  if (!['company_admin', 'dispatcher', 'driver', 'super_admin'].includes(role)) return json({ error: 'Rôle invalide' }, 400);

  const { data: isSuper } = await user.rpc('is_super_admin');
  const { data: isAdmin } = company_id ? await user.rpc('is_admin_of', { cid: company_id }) : { data: false };
  if (!isSuper && !(isAdmin && role !== 'super_admin')) return json({ error: 'Accès refusé' }, 403);

  const { data: inv, error } = await admin.auth.admin.inviteUserByEmail(email, { data: { full_name } });
  let id = inv?.user?.id;
  if (error) {
    // Compte déjà existant : on le retrouve
    const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    id = list?.users.find((u) => u.email?.toLowerCase() === email.toLowerCase())?.id;
    if (!id) return json({ error: error.message }, 400);
  }
  const { error: e2 } = await admin.from('profiles')
    .update({ role, company_id: role === 'super_admin' ? null : company_id, full_name }).eq('id', id);
  if (e2) return json({ error: e2.message }, 400);
  await admin.from('audit_log').insert({ action: 'user_invited', entity: 'profiles', entity_id: id, detail: { role, company_id } });
  return json({ user_id: id });
});
