// Paiements des apps de DÉMONSTRATION → compte marchand Corail Pay de test
// (Ride Mobility Congo · CG 977 62 9385). Refuse toute clé qui n'est pas une clé de test.
//   POST { action: 'create', amount, label, ref, return_url } → { url, id }
//   POST { action: 'status', id }                             → { status, paymentStatus }
import { cors, json } from './cors.ts';

const API = (Deno.env.get('CORAIL_PAY_API_URL') ?? 'https://merchant.corail-pay.com/api/v1').replace(/\/$/, '');
const ALLOWED_RETURN = [/^https:\/\/corailllc\.github\.io\//, /^http:\/\/localhost(:\d+)?\//];

// Le bac à sable Corail Pay renvoie des liens app.test.corail-pay.com, domaine qui n'existe pas (DNS) :
// on sert la même page de paiement depuis le domaine public (CORAIL_PAY_CHECKOUT_HOST pour changer).
const CHECKOUT_HOST = (Deno.env.get('CORAIL_PAY_CHECKOUT_HOST') ?? 'https://app.corail-pay.com').replace(/\/$/, '');
const fixUrl = (u?: string) => (u ? u.replace(/^https?:\/\/app\.test\.corail-pay\.com/, CHECKOUT_HOST) : u);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const key = Deno.env.get('CORAIL_PAY_API_KEY') ?? '';
  if (!key.startsWith('cpk_test_')) return json({ error: 'Démo désactivée : seule une clé de test Corail Pay est acceptée' }, 503);
  const body = await req.json().catch(() => ({}));
  const auth = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };

  if (body.action === 'status') {
    if (!/^cs_[A-Za-z0-9_-]+$/.test(String(body.id ?? ''))) return json({ error: 'Session inconnue' }, 400);
    const r = await fetch(`${API}/checkout/sessions/${body.id}`, { headers: auth });
    if (!r.ok) return json({ status: 'unknown', http: r.status });
    const s = (await r.json().catch(() => ({})))?.data ?? {};
    return json({ status: s.status ?? 'unknown', paymentStatus: s.paymentStatus ?? 'unknown' });
  }

  const amount = Math.round(Number(body.amount));
  if (!Number.isFinite(amount) || amount < 1 || amount > 1_000_000) return json({ error: 'Montant hors limites (1 à 1 000 000 FCFA en démo)' }, 400);
  const back = String(body.return_url ?? '');
  if (!ALLOWED_RETURN.some((re) => re.test(back))) return json({ error: 'Adresse de retour non autorisée' }, 400);
  const ref = 'demo-' + String(body.ref ?? '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 40);
  const sep = back.includes('?') ? '&' : '?';
  const r = await fetch(`${API}/checkout/sessions`, {
    method: 'POST', headers: { ...auth, 'Idempotency-Key': ref },
    body: JSON.stringify({
      amount: String(amount), currency: 'XAF',
      description: `RIDE Mobility (démo) · ${String(body.label ?? 'paiement').slice(0, 80)}`,
      reference: ref, successUrl: `${back}${sep}paiement=ok`, cancelUrl: `${back}${sep}paiement=annule`,
    }),
  });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) return json({ error: out?.error?.message ?? out?.message ?? 'Corail Pay indisponible', status: r.status }, 502);
  const s = out.data ?? out;
  return json({ url: fixUrl(s.url), id: s.id });
});
