import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import fs from 'node:fs';

const R = new URL('../../supabase/', import.meta.url).pathname;
const db = new PGlite({ extensions: { pgcrypto } });
let fails = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) fails++; };

// Simulation minimale de Supabase
await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, phone text,
  raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
`);
for (const f of fs.readdirSync(R + 'migrations').sort()) await db.exec(fs.readFileSync(R + 'migrations/' + f, 'utf8'));
await db.exec(`grant usage on schema public to anon, authenticated;
grant all on all tables in schema public to anon, authenticated;
grant all on all sequences in schema public to anon, authenticated;`);
await db.exec(fs.readFileSync(R + 'seed.sql', 'utf8'));
ok(true, 'migrations + seed');

const q = async (sql, p) => (await db.query(sql, p)).rows;
const as = async (uid, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false);`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`); }
};
const COMPANY = '00000000-0000-0000-0000-00000000a001', OUESSO = '00000000-0000-0000-0000-00000000b001';

// Utilisateurs
const mk = async (email, name) => (await q(`insert into auth.users (email, raw_user_meta_data) values ($1, jsonb_build_object('full_name', $2::text)) returning id`, [email, name]))[0].id;
const sup = await mk('jack@corail', 'Super'), adm = await mk('admin@ride', 'Admin'),
      drv = await mk('bus@ride', 'Chauffeur'), tx = await mk('taxi@ride', 'Taxi'), pax = await mk('pax@x', 'Voyageur'),
      other = await mk('other@x', 'Autre');
ok((await q(`select count(*)::int n from go_passes`))[0].n === 6, 'profil + Go Pass créés à l’inscription');
await q(`update profiles set role='super_admin' where id=$1`, [sup]);
await q(`update profiles set role='company_admin', company_id=$2 where id=$1`, [adm, COMPANY]);
await q(`update profiles set role='driver', company_id=$2 where id=any($1)`, [[drv, tx], COMPANY]);
await q(`insert into drivers (id, company_id, modes) values ($1,$3,'{bus}'), ($2,$3,'{taxi}')`, [drv, tx, COMPANY]);

// Voyageur ne peut pas se promouvoir
let err = null;
await as(pax, async () => { try { await q(`update profiles set role='super_admin' where id=$1`, [pax]); } catch (e) { err = e.message; } });
ok(err && err.includes('non autorisé'), 'élévation de rôle refusée');

// Lecture publique
await as(pax, async () => {
  ok((await q(`select count(*)::int n from stops`))[0].n === 14, 'voyageur voit les 14 arrêts');
  ok((await q(`select count(*)::int n from vehicles`))[0].n === 0, 'voyageur ne voit pas la flotte hors service');
  ok((await q(`select count(*)::int n from corail_pay_accounts`))[0].n === 0, 'voyageur ne voit pas Corail Pay');
  const r = await q(`select * from find_routes((select id from stops where code='MAR'), (select id from stops where code='MOK'))`);
  ok(r.length === 1 && r[0].code === '10' && Number(r[0].km) === 16, 'itinéraire Marché → Mokéko par L10 (16 km)');
});

// Tarifs
const fare = async (mode, km, mn) => Number((await q(`select quote_fare($1,null,$2,$3,$4) f`, [OUESSO, mode, km, mn]))[0].f);
ok(await fare('bus', 0, 0) === 150, 'billet bus 150 XAF');
ok(await fare('taxi', 2, 5) === 1000, 'taxi court = minimum 1 000 XAF');
ok(await fare('taxi', 10, 25) === 2625, 'taxi 10 km / 25 min = 2 625 XAF');

// Admin compagnie : voit sa flotte, ne peut pas toucher Corail Pay ni les tarifs de ville
await as(adm, async () => {
  ok((await q(`select count(*)::int n from vehicles`))[0].n === 22, 'admin voit ses 22 véhicules');
  ok((await q(`select count(*)::int n from corail_pay_accounts`))[0].n === 1, 'admin voit son compte Corail Pay');
  let e = null; try { await q(`update corail_pay_accounts set enabled=false`); } catch (x) { e = x; }
  ok((await q(`select enabled from corail_pay_accounts`))[0].enabled === true, 'admin ne modifie pas Corail Pay');
  const u = await q(`update fare_policies set base_amount=1 where company_id is null returning id`);
  ok(u.length === 0, 'admin ne modifie pas les tarifs de ville');
  await q(`insert into fare_policies (city_id, company_id, mode, base_amount, transfer_window_min) values ($1,$2,'bus',200,60)`, [OUESSO, COMPANY]);
  const c = await q(`insert into cities (country_id, name, lat, lng, created_by_company, status) values ('00000000-0000-0000-0000-0000000000c9','Impfondo',1.6,18.06,$1,'draft') returning id`, [COMPANY]);
  ok(c.length === 1, 'admin crée une ville (brouillon)');
  ok((await q(`select count(*)::int n from company_cities where city_id=$1`, [c[0].id]))[0].n === 1, 'ville rattachée à la compagnie');
  await q(`insert into assignments (company_id, driver_id, vehicle_id, line_id, starts_at, ends_at) values ($1,$2,(select id from vehicles where fleet_number='RB-001'),'00000000-0000-0000-0000-00000000c010', now(), now()+interval '8 hours'), ($1,$3,(select id from vehicles where fleet_number='RT-001'),null, now(), now()+interval '8 hours')`, [COMPANY, drv, tx]);
  ok(Number((await q(`select company_kpis($1) k`, [COMPANY]))[0].k.vehicles_total) === 22, 'KPI compagnie');
});
ok(await (async () => Number((await q(`select quote_fare($1,$2,'bus') f`, [OUESSO, COMPANY]))[0].f))() === 200, 'tarif compagnie prioritaire sur la ville');
await q(`update fare_policies set status='archived' where company_id is not null`);

// Autre utilisateur ne voit pas les données de la compagnie
await as(other, async () => {
  ok((await q(`select count(*)::int n from assignments`))[0].n === 0, 'tiers ne voit pas le dispatching');
});

// Achat d'un billet par Corail Pay
const pay = await as(pax, async () => (await q(`select * from create_payment_intent('ticket', $1)`, [OUESSO]))[0]);
ok(Number(pay.amount) === 150 && pay.status === 'pending', 'intention de paiement 150 XAF');
err = null;
await as(pax, async () => { try { await q(`select confirm_payment($1,'x',true)`, [pay.id]); } catch (e) { err = e.message; } });
ok(err && err.includes('permission'), 'voyageur ne peut pas confirmer lui-même le paiement');
await q(`select confirm_payment($1,'CP-123',true)`, [pay.id]);
await q(`select confirm_payment($1,'CP-123',true)`, [pay.id]); // webhook rejoué
ok((await q(`select count(*)::int n from tickets where passenger_id=$1`, [pax]))[0].n === 1, 'billet délivré une seule fois');

// Validation dans le bus
const qr = (await q(`select qr_token from go_passes where passenger_id=$1`, [pax]))[0].qr_token;
const asg = (await q(`select id from assignments where driver_id=$1`, [drv]))[0].id;
await as(drv, async () => {
  let r = (await q(`select validate_go_pass($1,$2) v`, [qr, asg]))[0].v;
  ok(!r.ok && r.message === 'Service non démarré', 'validation refusée avant la prise de service');
  await q(`select start_assignment($1)`, [asg]);
  r = (await q(`select validate_go_pass($1,$2) v`, [qr, asg]))[0].v;
  ok(r.ok && r.kind === 'first', 'premier passage : billet validé, franchise ouverte');
  r = (await q(`select validate_go_pass($1,$2) v`, [qr, asg]))[0].v;
  ok(r.ok && r.kind === 'transfer', 'second passage : correspondance gratuite');
  r = (await q(`select validate_go_pass('inconnu',$1) v`, [asg]))[0].v;
  ok(!r.ok, 'QR inconnu refusé');
});
await q(`update tickets set window_ends_at = now() - interval '1 minute'`);
await as(drv, async () => {
  const r = (await q(`select validate_go_pass($1,$2) v`, [qr, asg]))[0].v;
  ok(!r.ok && r.message.includes('achat requis'), 'après 90 min : nouveau billet requis');
});

// Abonnement
const pp = await as(pax, async () => (await q(`select * from create_payment_intent('pass',$1,null,(select id from pass_products where duration_days=30))`, [OUESSO]))[0]);
await q(`select confirm_payment($1,'CP-124',true)`, [pp.id]);
await as(drv, async () => {
  const r = (await q(`select validate_go_pass($1,$2) v`, [qr, asg]))[0].v;
  ok(r.ok && r.kind === 'pass', 'abonnement mensuel valide');
});

// Taxi
const ride = await as(pax, async () => (await q(`select * from request_ride($1,'taxi','Marché',1.61573,16.05726,'Aéroport',1.6179,16.0456)`, [OUESSO]))[0]);
ok(Number(ride.quoted_amount) >= 1000, `course taxi chiffrée ${ride.quoted_amount} XAF (${ride.distance_km} km)`);
await as(drv, async () => ok((await q(`select count(*)::int n from ride_requests`))[0].n === 0, 'chauffeur bus ne voit pas les courses taxi'));
const txa = (await q(`select id from assignments where driver_id=$1`, [tx]))[0].id;
await as(tx, async () => {
  ok((await q(`select count(*)::int n from ride_requests where status='requested'`))[0].n === 1, 'chauffeur taxi voit la course');
  await q(`select start_assignment($1)`, [txa]);
  const r = (await q(`select * from accept_ride($1,$2)`, [ride.id, txa]))[0];
  ok(r.status === 'accepted' && r.driver_id === tx, 'course acceptée');
  ok((await q(`select full_name from profiles where id=$1`, [pax]))[0]?.full_name === 'Voyageur', 'chauffeur voit le nom du client');
  await q(`select advance_ride($1,'completed')`, [ride.id]);
  await q(`select report_position((select vehicle_id from assignments where id=$1), 1.61, 16.05, 80)`, [txa]);
});
ok((await q(`select status from ride_requests where id=$1`, [ride.id]))[0].status === 'completed', 'course terminée');
await as(sup, async () => ok((await q(`select count(*)::int n from audit_log`))[0].n === 2, 'super admin lit le journal'));

console.log(fails ? `\n${fails} échec(s)` : '\nTous les tests passent');
process.exit(fails ? 1 : 0);
