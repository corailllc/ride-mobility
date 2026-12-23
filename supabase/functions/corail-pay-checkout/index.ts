// Crée une session de paiement Corail Pay (API marchand) et renvoie la page de paiement.
//   POST https://merchant.corail-pay.com/api/v1/checkout/sessions
//   En-têtes : Authorization: Bearer <clé marchand cpk_test_… / cpk_live_…>, Idempotency-Key
//   Corps    : { amount: "25.00", currency, description, reference, successUrl, cancelUrl }
//   Réponse  : { data: { id: "cs_…", object: "checkout.session", status: "open", paymentStatus: "unpaid",
//              url: "https://app.test.corail-pay.com/client/checkout/cs_…", amountMinor, currency, livemode, expiresAt } }
//   (vérifié le 21/12/2026 avec la clé de test : 100 XAF → amountMinor 100, session valable 1 h)
// La clé identifie le compte marchand (Ride Mobility Congo · CG 977 62 9385).
// Devise : XAF. Secrets : CORAIL_PAY_API_KEY (compte XAF), CORAIL_PAY_API_URL (facultatif).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { cors, json } from './cors.ts';

const API = (Deno.env.get('CORAIL_PAY_API_URL') ?? 'https://merchant.corail-pay.com/api/v1').replace(/\/$/, '');
const ZERO_DECIMAL = new Set(['XAF', 'XOF']); // francs CFA : pas de centimes

// Le bac à sable Corail Pay renvoie des liens app.test.corail-pay.com, domaine qui n'existe pas (DNS) :
// on sert la même page de paiement depuis le domaine public (CORAIL_PAY_CHECKOUT_HOST pour changer).
const CHECKOUT_HOST = (Deno.env.get('CORAIL_PAY_CHECKOUT_HOST') ?? 'https://app.corail-pay.com').replace(/\/$/, '');
const fixUrl = (u?: string) => (u ? u.replace(/^https?:\/\/app\.test\.corail-pay\.com/, CHECKOUT_HOST) : u);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const auth = req.headers.get('Authorization') ?? '';
  const user = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { payment_id, return_url, action } = await req.json();
  // Lecture avec les droits du voyageur : il ne peut payer que ses propres intentions
  const { data: pay, error } = await user.from('payments').select('*').eq('id', payment_id).single();
  if (error || !pay) return json({ error: 'Paiement introuvable' }, 404);
  const keyFor = (c: string) => Deno.env.get(`CORAIL_PAY_API_KEY_${c}`) ?? (c === 'XAF' ? Deno.env.get('CORAIL_PAY_API_KEY') : undefined);

  // Vérification au retour de la page de paiement (filet de sécurité si la notification
  // serveur de Corail Pay n'est pas encore configurée) : on lit l'état de la session et on
  // délivre le titre si elle est payée. confirm_payment est idempotente.
  if (action === 'verify') {
    if (pay.status !== 'pending') return json({ status: pay.status });
    if (!pay.provider_ref) return json({ status: 'pending' });
    const k = keyFor(String(pay.currency ?? 'XAF').toUpperCase());
    if (!k) return json({ status: 'pending' });
    const rs = await fetch(`${API}/checkout/sessions/${encodeURIComponent(pay.provider_ref)}`, { headers: { Authorization: `Bearer ${k}` } });
    const sb = await rs.json().catch(() => ({}));
    const ss = sb.data ?? sb;
    if (rs.ok && ss.paymentStatus === 'paid') {
      const { error: e } = await admin.rpc('confirm_payment', { p_payment: pay.id, p_provider_ref: pay.provider_ref, p_success: true });
      if (e) return json({ error: e.message }, 400);
      return json({ status: 'succeeded' });
    }
    return json({ status: 'pending', session: ss.status ?? null });
  }
  if (pay.status !== 'pending') return json({ error: 'Paiement déjà traité' }, 409);

  if (pay.company_id) {
    const { data: acc } = await admin.from('corail_pay_accounts').select('enabled').eq('company_id', pay.company_id).single();
    if (!acc?.enabled) return json({ error: 'Paiements Corail Pay non activés pour cette compagnie' }, 400);
  }

  // Devise de règlement : XAF (Congo, compte CG 977 62 9385). Clé par devise :
  // CORAIL_PAY_API_KEY = compte XAF ; un futur pays dans une autre devise aura sa propre clé.
  const cur = String(pay.currency ?? 'XAF').toUpperCase();
  const key = keyFor(cur);
  if (!key) return json({ error: `Corail Pay n’est pas encore configuré pour la devise ${cur}` }, 503);
  const amount = ZERO_DECIMAL.has(cur) ? String(Math.round(Number(pay.amount))) : Number(pay.amount).toFixed(2);
  const back = return_url || 'https://corailllc.github.io/ride-mobility/app/passenger/';
  const sep = back.includes('?') ? '&' : '?';

  const r = await fetch(`${API}/checkout/sessions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': `ride-${pay.id}` },
    body: JSON.stringify({
      amount, currency: cur,
      description: `RIDE Mobility · ${pay.purpose}`,
      reference: pay.id,
      successUrl: `${back}${sep}paiement=ok&ref=${pay.id}`,
      cancelUrl: `${back}${sep}paiement=annule&ref=${pay.id}`,
    }),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) return json({ error: body?.error?.message ?? body?.message ?? 'Corail Pay indisponible', status: r.status }, 502);
  const s = body.data ?? body;
  const url = fixUrl(s.url ?? s.checkoutUrl ?? s.checkout_url ?? s.paymentUrl);
  const id = s.id ?? s.sessionId ?? s.session_id;
  await admin.from('payments').update({ provider_ref: id, checkout_url: url }).eq('id', pay.id);
  return json({ checkout_url: url, session_id: id });
});
