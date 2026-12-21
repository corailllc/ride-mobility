// Notification de Corail Pay : vérifie la signature puis délivre le titre.
// HYPOTHÈSE à aligner sur Corail Pay : en-tête X-CorailPay-Signature = HMAC-SHA256 hexadécimal
// du corps brut avec CORAIL_PAY_WEBHOOK_SECRET ; corps { event, data: { id, reference } }.
// Déployer avec --no-verify-jwt (appel venant de Corail Pay, pas d'un utilisateur).
import { createClient } from 'npm:@supabase/supabase-js@2';

const enc = new TextEncoder();
async function hmac(secret: string, body: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(body));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('CORAIL_PAY_WEBHOOK_SECRET');
  if (!secret) return new Response('non configuré', { status: 503 });
  const raw = await req.text();
  const expected = await hmac(secret, raw);
  if (!same(expected, req.headers.get('X-CorailPay-Signature') ?? '')) return new Response('signature invalide', { status: 401 });

  const { event, data } = JSON.parse(raw);
  if (!['payment.succeeded', 'payment.failed'].includes(event)) return new Response('ignoré', { status: 200 });
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  // confirm_payment est idempotente : un webhook rejoué ne délivre pas deux billets
  const { error } = await admin.rpc('confirm_payment', {
    p_payment: data.reference, p_provider_ref: data.id, p_success: event === 'payment.succeeded',
  });
  if (error) return new Response(error.message, { status: 400 });
  return new Response('ok', { status: 200 });
});
