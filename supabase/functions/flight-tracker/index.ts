// Suivi des vols des courses aéroport : interroge un fournisseur officiel de données de vol
// (FlightAware AeroAPI) pour chaque course avec numéro de vol, puis met à jour le statut ;
// à l'atterrissage, set_flight_status prévient le chauffeur et calcule l'heure de prise en charge.
// Secrets : FLIGHT_API_KEY (clé AeroAPI), CRON_SECRET (facultatif : en-tête x-cron-secret exigé).
// À appeler toutes les 5 minutes (pg_cron + pg_net, ou planificateur externe).
import { createClient } from 'npm:@supabase/supabase-js@2';

const AERO = 'https://aeroapi.flightaware.com/aeroapi';

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET');
  if (secret && req.headers.get('x-cron-secret') !== secret) return json({ error: 'Accès refusé' }, 401);
  const key = Deno.env.get('FLIGHT_API_KEY');
  if (!key) return json({ configured: false, message: 'Ajoutez le secret FLIGHT_API_KEY (FlightAware AeroAPI) pour activer le suivi des vols.' });
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const since = new Date(Date.now() - 24 * 3600e3).toISOString();
  const { data: rides, error } = await db.from('ride_requests')
    .select('id, flight_number, flight_status, scheduled_at, requested_at')
    .not('flight_number', 'is', null).not('flight_status', 'in', '(landed,cancelled)')
    .in('status', ['requested', 'accepted']).gte('requested_at', since).limit(50);
  if (error) return json({ error: error.message }, 500);
  const out: unknown[] = [];
  for (const r of rides ?? []) {
    try {
      const res = await fetch(`${AERO}/flights/${encodeURIComponent(r.flight_number)}`, { headers: { 'x-apikey': key } });
      if (!res.ok) { out.push({ id: r.id, http: res.status }); continue; }
      const flights: any[] = (await res.json()).flights ?? [];
      const ref = new Date(r.scheduled_at ?? r.requested_at).getTime();
      const f = flights.sort((a, b) => Math.abs(new Date(a.scheduled_on ?? a.scheduled_in).getTime() - ref)
        - Math.abs(new Date(b.scheduled_on ?? b.scheduled_in).getTime() - ref))[0];
      if (!f) { out.push({ id: r.id, found: false }); continue; }
      let status = 'scheduled'; let eta: string | null = f.estimated_on ?? f.scheduled_on ?? null;
      if (f.cancelled) status = 'cancelled';
      else if (f.actual_on) { status = 'landed'; eta = f.actual_on; }
      else if (f.actual_off) status = 'en_route';
      if (status !== 'landed' && status !== 'cancelled' && f.estimated_on && f.scheduled_on
          && new Date(f.estimated_on).getTime() - new Date(f.scheduled_on).getTime() > 15 * 60e3) status = 'delayed';
      if (status !== r.flight_status || status === 'delayed') {
        const { error: e2 } = await db.rpc('set_flight_status', { p_ride: r.id, p_status: status, p_eta: eta });
        out.push({ id: r.id, flight: r.flight_number, status, eta, error: e2?.message });
      }
    } catch (e) { out.push({ id: r.id, error: String(e) }); }
  }
  return json({ configured: true, checked: rides?.length ?? 0, updated: out });
});

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });
