// Virements des gains des chauffeurs vers leur compte Corail Pay.
// Traite les ordres « pending » (créés à la course, chaque lundi ou chaque 1er du mois) et
// les marque « sent » (ou « failed », les gains repartent alors dans le solde).
// HYPOTHÈSE à aligner sur l'API de transfert Corail Pay (non publiée à ce jour) :
//   POST {CORAIL_PAY_API_URL}/payouts  { amount, currency, destination: { account }, reference, description }
//   → { data: { id, status } }
// Sécurité : désactivé tant que CORAIL_PAY_PAYOUTS_ENABLED ≠ "true" ; clé de transfert
// CORAIL_PAY_PAYOUT_KEY (distincte de la clé d'encaissement) ; en-tête x-cron-secret si CRON_SECRET.
import { createClient } from 'npm:@supabase/supabase-js@2';

const API = (Deno.env.get('CORAIL_PAY_API_URL') ?? 'https://merchant.corail-pay.com/api/v1').replace(/\/$/, '');

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET');
  if (secret && req.headers.get('x-cron-secret') !== secret) return json({ error: 'Accès refusé' }, 401);
  if (Deno.env.get('CORAIL_PAY_PAYOUTS_ENABLED') !== 'true') return json({ enabled: false, message: 'Virements Corail Pay non activés (CORAIL_PAY_PAYOUTS_ENABLED).' });
  const key = Deno.env.get('CORAIL_PAY_PAYOUT_KEY');
  if (!key) return json({ enabled: false, message: 'Clé de transfert CORAIL_PAY_PAYOUT_KEY manquante.' });
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: rows, error } = await db.from('driver_payouts').select('*').eq('status', 'pending').not('account', 'is', null).limit(100);
  if (error) return json({ error: error.message }, 500);
  const out: unknown[] = [];
  for (const p of rows ?? []) {
    const amount = ['XAF', 'XOF'].includes(p.currency) ? String(Math.round(Number(p.amount))) : Number(p.amount).toFixed(2);
    try {
      const r = await fetch(`${API}/payouts`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': `payout-${p.id}` },
        body: JSON.stringify({ amount, currency: p.currency, destination: { account: p.account }, reference: p.id, description: 'RIDE Mobility · gains chauffeur' }),
      });
      const b = await r.json().catch(() => ({}));
      const st = r.ok ? 'sent' : 'failed';
      await db.rpc('mark_payout', { p_payout: p.id, p_status: st, p_ref: (b.data ?? b)?.id ?? null });
      out.push({ id: p.id, status: st, http: r.status });
    } catch (e) { out.push({ id: p.id, error: String(e) }); }
  }
  return json({ enabled: true, processed: out.length, results: out });
});

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });
