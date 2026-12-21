// Envoie une intention de paiement à Corail Pay et renvoie la page de paiement.
// HYPOTHÈSE D'API à aligner sur la spécification réelle de Corail Pay :
//   POST {CORAIL_PAY_API_URL}/v1/checkout-sessions   (Authorization: Bearer {CORAIL_PAY_API_KEY})
//   corps  : { merchant_id, amount, currency, reference, description, return_url, webhook_url }
//   réponse: { id, checkout_url }
import { createClient } from 'npm:@supabase/supabase-js@2';
import { cors, json } from './cors.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (!Deno.env.get('CORAIL_PAY_API_URL') || !Deno.env.get('CORAIL_PAY_API_KEY')) {
    return json({ error: 'Corail Pay n’est pas encore configuré sur le serveur' }, 503);
  }
  const auth = req.headers.get('Authorization') ?? '';
  const user = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { payment_id, return_url } = await req.json();
  // Lecture avec les droits du voyageur : il ne peut payer que ses propres intentions
  const { data: pay, error } = await user.from('payments').select('*').eq('id', payment_id).single();
  if (error || !pay) return json({ error: 'Paiement introuvable' }, 404);
  if (pay.status !== 'pending') return json({ error: 'Paiement déjà traité' }, 409);

  // Compte marchand : celui de la compagnie, sinon le compte réseau de Corail
  let merchant = Deno.env.get('CORAIL_PAY_NETWORK_MERCHANT_ID') ?? '';
  if (pay.company_id) {
    const { data: acc } = await admin.from('corail_pay_accounts').select('*').eq('company_id', pay.company_id).single();
    if (!acc?.enabled) return json({ error: 'Paiements Corail Pay non activés pour cette compagnie' }, 400);
    merchant = acc.merchant_id;
  }

  const r = await fetch(`${Deno.env.get('CORAIL_PAY_API_URL')}/v1/checkout-sessions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${Deno.env.get('CORAIL_PAY_API_KEY')}`, 'Content-Type': 'application/json', 'Idempotency-Key': pay.id },
    body: JSON.stringify({
      merchant_id: merchant, amount: Number(pay.amount), currency: pay.currency, reference: pay.id,
      description: `RIDE Mobility · ${pay.purpose}`, return_url,
      webhook_url: `${Deno.env.get('SUPABASE_URL')}/functions/v1/corail-pay-webhook`,
    }),
  });
  if (!r.ok) return json({ error: 'Corail Pay indisponible', status: r.status }, 502);
  const session = await r.json();
  await admin.from('payments').update({ provider_ref: session.id, checkout_url: session.checkout_url }).eq('id', pay.id);
  return json({ checkout_url: session.checkout_url });
});
