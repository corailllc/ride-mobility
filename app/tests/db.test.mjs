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
-- Rôle de l'appel (comme Supabase) : sans utilisateur, la base locale agit comme le serveur
create function auth.role() returns text language sql stable as
  $$ select case when nullif(current_setting('request.jwt.claim.sub', true), '') is null then 'service_role' else 'authenticated' end $$;
grant execute on function auth.role() to anon, authenticated;
`);
for (const f of fs.readdirSync(R + 'migrations').sort()) await db.exec(fs.readFileSync(R + 'migrations/' + f, 'utf8'));
await db.exec(`grant usage on schema public to anon, authenticated;
grant all on all tables in schema public to anon, authenticated;
grant all on all sequences in schema public to anon, authenticated;`);
await db.exec(fs.readFileSync(R + 'seed.sql', 'utf8'));
await db.exec(fs.readFileSync(R + 'seed.sql', 'utf8')); // rejouable sans doublon d'arrêts ni de tracés
ok(true, 'migrations + seed');
ok((await db.query(`select count(*)::int n from lines`)).rows[0].n === 0, 'aucune ligne avant la création d’une compagnie');
ok((await db.query(`select count(*)::int n from line_templates`)).rows[0].n === 2, '2 tracés de référence prêts à Ouesso');
// Création de la compagnie puis rattachement à Ouesso : les lignes apparaissent
await db.exec(`insert into companies (id, country_id, name, modes) values ('00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-0000000000c9', 'Ride Mobility Ouesso', '{bus,taxi}');
insert into company_cities values ('00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-00000000b001');
insert into corail_pay_accounts (company_id, merchant_id, enabled) values ('00000000-0000-0000-0000-00000000a001', 'TEST', true);
insert into vehicles (company_id, city_id, mode, fleet_number, capacity) select '00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-00000000b001', 'bus', 'RB-' || lpad(n::text, 3, '0'), 80 from generate_series(1, 19) n;
insert into vehicles (company_id, city_id, mode, fleet_number, capacity) values ('00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-00000000b001', 'taxi', 'RT-001', 4), ('00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-00000000b001', 'taxi', 'RT-002', 4);`);
const lc = (await db.query(`select count(*)::int n, sum((select count(*) from line_stops s where s.line_id = l.id))::int st from lines l`)).rows[0];
ok(lc.n === 2 && lc.st === 16, 'lignes 10 et 11 créées avec leurs 16 arrêts dès le rattachement');
ok((await db.query(`select apply_line_templates('00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-00000000b001') n`)).rows[0].n === 0, 'pas de doublon si on réimporte');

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
ok(await fare('taxi', 10, 25) === 2650, 'taxi 10 km / 25 min = 2 625 XAF arrondi à 2 650 (50 FCFA près)');

// Admin compagnie : voit sa flotte, ne peut pas toucher Corail Pay ni les tarifs de ville
await as(adm, async () => {
  ok((await q(`select count(*)::int n from vehicles`))[0].n === 21, 'admin voit ses 21 véhicules');
  ok((await q(`select count(*)::int n from corail_pay_accounts`))[0].n === 1, 'admin voit son compte Corail Pay');
  let e = null; try { await q(`update corail_pay_accounts set enabled=false`); } catch (x) { e = x; }
  ok((await q(`select enabled from corail_pay_accounts`))[0].enabled === true, 'admin ne modifie pas Corail Pay');
  const u = await q(`update fare_policies set base_amount=1 where company_id is null returning id`);
  ok(u.length === 0, 'admin ne modifie pas les tarifs de ville');
  await q(`insert into fare_policies (city_id, company_id, mode, base_amount, transfer_window_min) values ($1,$2,'bus',200,60)`, [OUESSO, COMPANY]);
  const c = await q(`insert into cities (country_id, name, lat, lng, created_by_company, status) values ('00000000-0000-0000-0000-0000000000c9','Impfondo',1.6,18.06,$1,'draft') returning id`, [COMPANY]);
  ok(c.length === 1, 'admin crée une ville (brouillon)');
  ok((await q(`select count(*)::int n from company_cities where city_id=$1`, [c[0].id]))[0].n === 1, 'ville rattachée à la compagnie');
  await q(`insert into assignments (company_id, driver_id, vehicle_id, line_id, starts_at, ends_at) values ($1,$2,(select id from vehicles where fleet_number='RB-001'),(select id from lines where code='10'), now(), now()+interval '8 hours'), ($1,$3,(select id from vehicles where fleet_number='RT-001'),null, now(), now()+interval '8 hours')`, [COMPANY, drv, tx]);
  ok(Number((await q(`select company_kpis($1) k`, [COMPANY]))[0].k.vehicles_total) === 21, 'KPI compagnie');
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
  let skip = false; try { await q(`select advance_ride($1,'completed')`, [ride.id]); } catch { skip = true; }
  ok(skip, 'course : impossible de passer directement à « terminée »');
  for (const st of ['arrived', 'in_progress', 'completed']) await q(`select advance_ride($1,$2)`, [ride.id, st]);
  await q(`select report_position((select vehicle_id from assignments where id=$1), 1.61, 16.05, 80)`, [txa]);
});
ok((await q(`select status from ride_requests where id=$1`, [ride.id]))[0].status === 'completed', 'course terminée');
await as(sup, async () => ok((await q(`select count(*)::int n from audit_log`))[0].n === 3, 'super admin lit le journal'));

// ---------------- Exploitation avancée ----------------
ok((await q(`select call_sign from drivers where id=$1`, [tx]))[0].call_sign === 'RI-02', 'indicatif chauffeur au format AA-00 (RI-02)');
const venue = (await q(`insert into clients (company_id, city_id, kind, name, lat, lng, on_account, commission_pct) values ($1,$2,'venue','Hôtel Résidence Ouesso',1.61504,16.04543,true,10) returning id`, [COMPANY, OUESSO]))[0].id;
let dev;
await as(adm, async () => {
  dev = {
    kiosk: (await q(`select create_device($1,'kiosk','Borne hôtel',null,null,$2) d`, [COMPANY, venue]))[0].d,
    tpe: (await q(`select create_device($1,'tpe','TPE RT-001',(select id from vehicles where fleet_number='RT-001')) d`, [COMPANY]))[0].d,
    tab: (await q(`select create_device($1,'tablet','Tablette RT-001',(select id from vehicles where fleet_number='RT-001')) d`, [COMPANY]))[0].d,
  };
  ok(dev.kiosk.token.length === 36, 'équipement créé avec un jeton affiché une fois');
});
await db.exec(`set role anon`);
const hello = (await q(`select device_hello($1) h`, [dev.kiosk.token]))[0].h;
ok(hello.venue.name === 'Hôtel Résidence Ouesso', 'la borne s’identifie sans compte (jeton)');
let bad = null; try { await q(`select device_hello('faux')`); } catch (e) { bad = e.message; }
ok(bad && bad.includes('inconnu'), 'jeton invalide refusé');
const ko = (await q(`select kiosk_order_taxi($1, 2, null, null, null, 'M. Diallo', null, true) k`, [dev.kiosk.token]))[0].k;
ok(Number(ko.quoted_amount) === 1000, 'borne : taxi commandé en un geste (prix minimum)');
await db.exec(`reset role`);
await as(tx, async () => {
  const rr = (await q(`select * from v_rides where status='requested' and source='kiosk'`));
  ok(rr.length === 1 && rr[0].passenger_name === 'M. Diallo', 'le chauffeur voit la course de la borne');
  await q(`select * from accept_ride($1,$2)`, [rr[0].id, txa]);
});
await db.exec(`set role anon`);
const ks = (await q(`select kiosk_status($1) s`, [dev.kiosk.token]))[0].s;
ok(ks[0].status === 'accepted' && ks[0].call_sign === 'RI-02' && ks[0].eta_min >= 2, `écran de la borne : taxi ${ks[0].call_sign}, arrivée ${ks[0].eta_min} min`);
await db.exec(`reset role`);
await as(tx, async () => { for (const st of ['arrived', 'in_progress', 'completed']) await q(`select advance_ride((select id from ride_requests where source='kiosk'),$1)`, [st]); });

// TPE dans le bus : ticket papier puis lecture du code
await db.exec(`insert into devices (company_id, type, label, vehicle_id, token_hash) values ($1, 'tpe', 'TPE RB-001', (select id from vehicles where fleet_number='RB-001'), 'x')`.replace('$1', `'${COMPANY}'`));
const tp = await as(drv, async () => (await q(`select * from create_terminal_payment($1,'ticket')`, [asg]))[0]);
ok(tp.channel === 'tpe' && Number(tp.amount) === 150, 'encaissement TPE déclenché depuis l’app chauffeur (150 XAF)');
await q(`select confirm_payment($1,'CP-TPE-1',true)`, [tp.id]);
const code = await as(drv, async () => (await q(`select payment_ticket($1) t`, [tp.id]))[0].t.code);
ok(/^T[0-9A-F]{10}$/.test(code), 'ticket papier imprimé avec un code');
await as(drv, async () => {
  const r1 = (await q(`select validate_go_pass($1,$2) v`, [code.toLowerCase(), asg]))[0].v;
  const r2 = (await q(`select validate_go_pass($1,$2) v`, [code, asg]))[0].v;
  ok(r1.ok && r2.ok, 'lecteur de tickets : validation puis correspondance');
});
ok((await q(`select count(*)::int n from journal_entries where payment_id=$1`, [tp.id]))[0].n === 1, 'encaissement passé en comptabilité');
const jl = (await q(`select sum(debit)::numeric d, sum(credit)::numeric c from journal_lines l join journal_entries e on e.id=l.entry_id where e.payment_id=$1`, [tp.id]))[0];
ok(Number(jl.d) === 150 && Number(jl.c) === 150, 'écriture équilibrée (débit = crédit)');

// AVI
await db.exec(`set role anon`);
const board = (await q(`select avi_board((select id from stops where code='GAR')) b`))[0].b;
ok(board.departures.length === 1 && board.departures[0].code === '10' && board.departures[0].stops.length === 8, 'écran AVI : prochains passages et thermomètre de ligne');
await db.exec(`reset role`);

// Régie publicitaire
await as(adm, async () => {
  await q(`insert into ad_campaigns (company_id, advertiser_id, title, media_url, cpm, target_modes) values ($1,$2,'Hôtel Résidence','https://exemple/ad.jpg',5000,'{taxi}')`, [COMPANY, venue]);
});
await db.exec(`set role anon`);
const pl = (await q(`select tablet_playlist($1, 1.61, 16.05) p`, [dev.tab.token]))[0].p;
ok(pl.ads.length === 1, 'tablette : programme publicitaire ciblé sur le taxi');
ok((await q(`select tablet_log($1, $2::uuid[]) n`, [dev.tab.token, '{' + pl.ads[0].id + '}']))[0].n === 1, 'diffusion enregistrée');
await db.exec(`reset role`);

// Facturation du mois
await q(`update ride_requests set completed_at = date_trunc('month', now()) + interval '2 days' where source='kiosk'`);
await q(`update ad_impressions set at = date_trunc('month', now()) + interval '3 days'`);
const nInv = await as(adm, async () => (await q(`select generate_invoices($1, date_trunc('month', now())::date) n`, [COMPANY]))[0].n);
const inv = (await q(`select * from invoices`))[0];
ok(nInv === 1 && Number(inv.total_ttc) > 0, `facture du partenaire générée (${inv.number}, ${inv.total_ttc} XAF TTC)`);



// ---------------- Grandes lignes et voyage multimodal ----------------
await db.exec(fs.readFileSync(R + 'congo.sql', 'utf8'));
await db.exec(fs.readFileSync(R + 'brazzaville_bus.sql', 'utf8'));
await db.exec(fs.readFileSync(R + 'brazzaville_navette.sql', 'utf8'));
await db.exec(fs.readFileSync(R + 'brazzaville_bus_2.sql', 'utf8'));
await db.exec(fs.readFileSync(R + 'brazzaville_reseau_3.sql', 'utf8'));
await db.exec(fs.readFileSync(R + 'abidjan.sql', 'utf8'));
await db.exec(fs.readFileSync(R + 'abidjan.sql', 'utf8')); // rejouable
for (const f of ['dmv.sql', 'pointe_noire_bus.sql', 'intercity_congo.sql', 'taxi_supplements.sql', 'dmv.sql', 'intercity_congo.sql', 'cfco.sql', 'cfco.sql']) await db.exec(fs.readFileSync(R + f, 'utf8'));
{ const r = await q(`select string_agg(s.code, '>' order by ts.seq) c, max(ts.minutes) mn from line_template_stops ts join stops s on s.id = ts.stop_id join line_templates t on t.id = ts.template_id where t.code = '25' and t.city_id = '00000000-0000-0000-0000-00000000b002'`);
  ok(r[0].c === 'CCF>MOU>MOK>SAD>MCP>MFI>HMF' && r[0].mn > 15 && r[0].mn < 90, 'Ligne 25 CCF → Hôpital de Mfilou : ' + r[0].c + ' · ' + r[0].mn + ' min'); }
{ const r = await q(`select string_agg(s.code, '>' order by ts.seq) c from line_template_stops ts join stops s on s.id = ts.stop_id join line_templates t on t.id = ts.template_id where t.code = '1' and t.city_id = '00000000-0000-0000-0000-00000000b002'`);
  ok(r[0].c.includes('MAK>HMK>MAF'), 'Ligne 1 dessert l’hôpital de Makélékélé'); }
{ const r = await q(`select string_agg(s.code, '>' order by ts.seq) c from line_template_stops ts join stops s on s.id = ts.stop_id join line_templates t on t.id = ts.template_id where t.code = '4' and t.city_id = '00000000-0000-0000-0000-00000000b002'`);
  ok(r[0].c.startsWith('HMF>MFI'), 'Ligne 4 part de l’hôpital de Mfilou : ' + r[0].c); }
await db.exec(`insert into pending_roles (email, role) values ('futur.admin@test.cg', 'super_admin')`);
await db.exec(`insert into auth.users (email, raw_user_meta_data) values ('Futur.Admin@test.cg', '{"full_name":"Futur"}')`);
ok((await q(`select role::text r from profiles where email = 'Futur.Admin@test.cg'`))[0].r === 'super_admin', 'Rôle réservé appliqué à la création du compte');
ok((await q(`select count(*)::int n from line_template_stops s join line_templates t on t.id = s.template_id where t.code = 'N1'`))[0].n === 5, 'Navette fluviale N1 : Beach → Mbamou → Feignan → Kintélé → Maluku');
ok((await q(`select count(*)::int n from line_templates where city_id='00000000-0000-0000-0000-00000000b002' and mode = 'bus'`))[0].n === 14, 'Brazzaville : 14 lignes de bus de référence (1 à 8, 20 à 25)');
ok((await q(`select count(*)::int n from trips`))[0].n > 100, 'départs train et autocars générés pour 30 jours');
const day = (await q(`select (current_date + 1)::text d`))[0].d;
const cmp = await as(pax, async () => q(`select * from search_trips('00000000-0000-0000-0000-00000000b002','00000000-0000-0000-0000-00000000b003',$1)`, [day]));
ok(cmp.length >= 5 && Number(cmp[0].price) <= Number(cmp[cmp.length - 1].price), `comparateur Brazzaville → Pointe-Noire : ${cmp.length} offres, dès ${cmp[0].price} XAF`);
const plans = await as(pax, async () => (await q(`select plan_journey('Chez moi · Poto-Poto', -4.2589, 15.2836, 'Hôtel Elaïs', -4.7756, 11.8517, $1) p`, [day]))[0].p);
const p0 = plans[0];
ok(plans.length >= 5 && p0.legs.length === 3 && p0.legs[0].mode === 'taxi' && p0.legs[2].mode === 'taxi',
   `itinéraire taxi → ${p0.legs[1].mode} → taxi, total ${p0.total} XAF`);
ok(new Date(p0.legs[0].arrives_at) <= new Date(new Date(p0.legs[1].departs_at).getTime() - p0.legs[1].checkin_min * 60000),
   'le taxi arrive à la gare avant l’heure de présentation');
ok(new Date(p0.legs[2].departs_at) > new Date(p0.legs[1].arrives_at), 'le dernier taxi part après l’arrivée du voyage principal');
const bag = (await q(`select id from baggage_options where company_id = $1 limit 1`, [p0.legs[1].company_id]))[0]?.id ?? null;
const bk = await as(pax, async () => (await q(`select book_journey('Chez moi · Poto-Poto', -4.2589, 15.2836, 'Hôtel Elaïs', -4.7756, 11.8517, $1, $2, 'taxi', 'taxi', $3) b`,
  [p0.legs[1].trip_id, p0.legs[1].class_id, bag]))[0].b);
ok(/^[0-9A-F]{6}$/.test(bk.pnr) && Number(bk.total) >= Number(p0.total), `réservation ${bk.pnr} · ${bk.total} XAF (bagage inclus) · place ${bk.seat}`);
await q(`select confirm_payment($1,'CP-BK-1',true)`, [bk.payment.id]);
const segs = await as(pax, async () => q(`select * from booking_segments where booking_id = $1 order by seq`, [bk.booking_id]));
ok(segs.length === 3 && segs.every((s) => s.status === 'issued' && /^R[0-9A-F]{9}$/.test(s.ticket_code)), 'paiement : 3 billets émis, un par étape');
let dup = null; try { await as(other, async () => q(`select book_journey('x', -4.2589, 15.2836, 'y', -4.7756, 11.8517, $1, $2, 'taxi', 'taxi', null, $3) b`, [p0.legs[1].trip_id, p0.legs[1].class_id, bk.seat])); } catch (e) { dup = e.message; }
const seat2 = dup ? null : (await q(`select seat_no from booking_segments where trip_id=$1 order by seat_no`, [p0.legs[1].trip_id])).map((r) => r.seat_no);
ok(dup || new Set(seat2).size === seat2.length, 'une place ne peut pas être vendue deux fois');
const rideSeg = await as(pax, async () => (await q(`select * from request_segment_ride($1)`, [segs[0].id]))[0]);
ok(rideSeg.status === 'requested' && rideSeg.payment_id, 'taxi de la 1re étape commandé, déjà payé');

const DMV = '00000000-0000-0000-0000-00000000b0f1', BZV = '00000000-0000-0000-0000-00000000b002', PNR = '00000000-0000-0000-0000-00000000b003';
{ const r = await q(`select mode::text m, count(*)::int n from lines where city_id = $1 group by 1 order by 1`, [DMV]);
  const n = Object.fromEntries(r.map((x) => [x.m, x.n]));
  ok(n.metro === 6 && n.bus === 6, `DMV : ${n.metro} lignes de métro, ${n.bus} lignes Metrobus`);
  ok((await q(`select currency_code c from countries where iso_code = 'US'`))[0].c === 'USD', 'DMV en dollars'); }
{ const t = (await q(`select taxi_quote($1, 'taxi', 38.8977, -77.0074, 38.9559, -77.4479) q`, [DMV]))[0].q;
  ok(t.currency === 'USD' && Number(t.toll_total) > 0 && Number(t.airport_fee) === 3 && /\.\d{1,2}$|^\d+$/.test(String(t.base)),
     `taxi Union Station → Dulles : ${t.total} $ dont péage ${t.toll_total} $ et aéroport ${t.airport_fee} $`); }
{ const t = (await q(`select taxi_quote($1, 'taxi', -4.2634, 15.2429, -4.40, 15.12, null, null, '2026-12-22 23:30+01') q`, [BZV]))[0].q;
  ok(Number(t.toll_total) === 1000 && Number(t.night) > 0, `taxi Brazzaville de nuit par le péage RN1 : ${t.total} FCFA (péage ${t.toll_total}, nuit ${t.night})`); }
ok((await q(`select count(*)::int n from lines where city_id = $1 and mode = 'bus'`, [PNR]))[0].n === 6, 'Pointe-Noire : 6 lignes de bus actives');
{ const day = (await q(`select (current_date + 1)::text d`))[0].d;
  const r = await as(pax, async () => q(`select * from search_trips($1, '00000000-0000-0000-0000-00000000b004', $2)`, [BZV, day]));
  ok(r.length >= 2, `autocars Brazzaville → Oyo : ${r.length} départs dès ${r[0]?.price} XAF`); }
{ const r = await as(pax, async () => (await q(`select * from request_ride($1, 'taxi', 'Aéroport Maya-Maya', -4.2517, 15.2530, 'Poto-Poto', -4.2589, 15.2836, null, null, now() + interval '3 hours', 'af 886')`, [BZV]))[0]);
  ok(r.flight_number === 'AF886' && r.flight_status === 'scheduled' && Number(r.fare_breakdown.airport_fee) === 500, `course aéroport avec vol ${r.flight_number}, supplément ${r.fare_breakdown.airport_fee} FCFA`);
  await q(`select set_flight_status($1, 'landed', now())`, [r.id]);
  const v = (await q(`select flight_status, driver_notice, pickup_at from v_rides where id = $1`, [r.id]))[0];
  ok(v.flight_status === 'landed' && /atterri/.test(v.driver_notice) && v.pickup_at, 'vol atterri : avis au chauffeur et heure de prise en charge');
  let refused = false; try { await as(pax, () => q(`select set_flight_status($1, 'cancelled')`, [r.id])); } catch { refused = true; }
  ok(refused, 'un voyageur ne peut pas modifier l’état du vol'); }
// Rémunération des chauffeurs
{ await q(`update ride_requests set status = 'cancelled' where passenger_id = $1 and scheduled_at is null and status in ('requested', 'accepted', 'arrived', 'in_progress')`, [pax]);
  let twice = false; await as(pax, () => q(`select * from request_ride($1, 'taxi', 'A', -4.2589, 15.2836, 'B', -4.2766, 15.2662)`, [BZV]));
  try { await as(pax, () => q(`select * from request_ride($1, 'taxi', 'A', -4.2589, 15.2836, 'B', -4.2766, 15.2662)`, [BZV])); } catch { twice = true; }
  ok(twice, 'une seule course en cours à la fois par voyageur');
  await q(`update ride_requests set status = 'cancelled' where passenger_id = $1 and status = 'requested'`, [pax]);
  const D = (await q(`select id from drivers where 'taxi' = any (modes) order by id limit 1`))[0].id; // un chauffeur de taxi
  const ride = (await as(pax, () => q(`select * from request_ride($1, 'taxi', 'Poto-Poto', -4.2589, 15.2836, 'CHU', -4.2766, 15.2662)`, [BZV])))[0];
  await q(`update ride_requests set status = 'accepted', driver_id = $2 where id = $1`, [ride.id, D]);
  await q(`update ride_requests set status = 'completed' where id = $1`, [ride.id]);
  const e = (await q(`select * from driver_earnings where ride_id = $1`, [ride.id]))[0];
  ok(e && Number(e.platform_fee) > 0 && Number(e.platform_fee) / Number(e.gross) <= 0.33 && Number(e.platform_fee) / Number(e.gross) > 0.28, `course taxi ${e?.gross} FCFA : commission ${e?.platform_fee}, chauffeur ${e?.net}`);
  await as(D, () => q(`select set_my_payout_frequency('per_ride')`));
  const po = (await q(`select * from driver_payouts where driver_id = $1 order by created_at desc limit 1`, [D]))[0];
  ok(po && po.status === 'on_hold', 'à la course sans compte Corail Pay : virement en attente du compte');
  let bad = false; try { await as(D, () => q(`select link_my_corail_pay('CI 123 45 6789')`)); } catch { bad = true; }
  ok(bad, 'compte Corail Pay d’un autre pays refusé');
  await as(D, () => q(`select link_my_corail_pay('cg123456789')`));
  const po2 = (await q(`select status, account from driver_payouts where id = $1`, [po.id]))[0];
  ok(po2.status === 'pending' && po2.account === 'CG 123 45 6789', `compte relié : virement prêt vers ${po2.account}`);
  const bus = (await q(`select a.id from assignments a join vehicles v on v.id = a.vehicle_id where v.mode = 'bus' and a.status <> 'completed' limit 1`))[0];
  await q(`update assignments set status = 'in_progress', started_at = now() - interval '8 hours' where id = $1`, [bus.id]);
  await q(`update assignments set status = 'completed', ended_at = now() where id = $1`, [bus.id]);
  const s2 = (await q(`select net from driver_earnings where assignment_id = $1`, [bus.id]))[0];
  ok(s2 && Number(s2.net) === 12000, `service de bus de 8 h : ${s2?.net} FCFA`);
  ok((await q(`select run_driver_payouts('weekly') n`))[0].n >= 1, 'virements de la semaine générés'); }
// CFCO : gares intermédiaires
{ const n = (await q(`select count(*)::int n from intercity_route_stops where route_id = '00000000-0000-0000-0000-0000000e0002'`))[0].n;
  ok(n === 31, `CFCO Pointe-Noire → Brazzaville : ${n} gares`);
  const city = async (name) => (await q(`select id from cities where name = $1`, [name]))[0].id;
  let found = null;
  for (let i = 0; i < 9 && !found; i++) {
    const day = (await q(`select (current_date + $1::int)::text d`, [i]))[0].d;
    const r = await q(`select * from search_trips($1, $2, $3)`, [await city('Nkayi'), BZV, day]);
    if (r.length) found = r; }
  ok(found && found[0].origin === 'Gare de Nkayi' && Number(found[0].price) < 12000, `train Nkayi → Brazzaville : ${found?.[0]?.origin} → ${found?.[0]?.destination}, ${found?.[0]?.duration_min} min, dès ${found?.[0]?.price} XAF`);
  let br = null;
  for (let i = 0; i < 9 && !br; i++) {
    const day = (await q(`select (current_date + $1::int)::text d`, [i]))[0].d;
    const r = await q(`select * from search_trips($1, $2, $3)`, [await city('Mossendjo'), PNR, day]);
    if (r.length) br = r; }
  ok(br && br.length > 0, `branche Mbinda : Mossendjo → Pointe-Noire, ${br?.[0]?.duration_min} min, ${br?.[0]?.price} XAF`); }
// Corrections de l'audit
{ const r = (await q(`select id, driver_id from ride_requests where status = 'completed' and passenger_id = $1 and driver_id is not null limit 1`, [pax]))[0];
  let badTip = false; try { await as(pax, () => q(`select rate_driver($1, 5, 999999)`, [r.id])); } catch { badTip = true; }
  ok(badTip, 'pourboire sans paiement refusé');
  const before = Number((await q(`select coalesce(sum(net),0) s from driver_earnings where driver_id = $1 and kind = 'bonus'`, [r.driver_id]))[0].s);
  const tp = (await as(pax, () => q(`select * from tip_driver($1, 500)`, [r.id])))[0];
  ok(tp.status === 'pending', 'pourboire : paiement Corail Pay en attente');
  ok(Number((await q(`select coalesce(sum(net),0) s from driver_earnings where driver_id = $1 and kind = 'bonus'`, [r.driver_id]))[0].s) === before, 'rien n’est crédité avant le paiement');
  await q(`select confirm_payment($1, 'TIP-1', true)`, [tp.id]);
  ok(Number((await q(`select coalesce(sum(net),0) s from driver_earnings where driver_id = $1 and kind = 'bonus'`, [r.driver_id]))[0].s) === before + 500, 'pourboire crédité au chauffeur après paiement');
  const po = (await q(`select * from driver_payouts where status = 'pending' and account is not null limit 1`))[0];
  if (po) { await as(adm, () => q(`select mark_payout($1, 'sent', 'X')`, [po.id])).catch(() => {});
    let twice = false; try { await q(`select mark_payout($1, 'failed')`, [po.id]); } catch { twice = true; }
    ok(twice, 'virement envoyé : ne peut plus repasser en échec ni être repayé'); }
  const disp = await mk('disp@ride', 'Régulateur');
  await q(`update profiles set role = 'dispatcher', company_id = $2 where id = $1`, [disp, COMPANY]);
  const ad = (await q(`insert into ad_campaigns (company_id, title, media_type, headline, approval) values ($1, 'Test', 'text', 'Bonjour', 'pending') returning id`, [COMPANY]))[0].id;
  let self = false; try { await as(disp, () => q(`update ad_campaigns set approval = 'approved' where id = $1`, [ad])); } catch { self = true; }
  ok(self, 'un régulateur ne peut pas valider lui-même une annonce'); }

// Propriétaires de flotte, enrôlement, assurances, accidents, profil de risque
{ const own = await mk('proprio@x', 'Patrice Ibara'), cand = await mk('candidat@x', 'Junior Mpassi');
  await as(own, () => q(`select become_fleet_owner('Ibara Transports', '+242 06 111 11 11', $1)`, [OUESSO]));
  const ops = await as(own, () => q(`select * from list_operators($1)`, [OUESSO]));
  ok(ops.some((o) => o.id === COMPANY), `opérateurs à Ouesso proposés au propriétaire : ${ops.map((o) => o.name).join(', ')}`);
  const veh = (await as(own, () => q(`select * from submit_my_vehicle($1, $2, 'taxi', 'OU-777-AB', 'Toyota Corolla', 2021)`, [COMPANY, OUESSO])))[0];
  ok(veh.approval === 'pending' && veh.status === 'out_of_service', `véhicule proposé en attente de validation (${veh.fleet_number})`);
  let blocked = false; try { await q(`insert into assignments (company_id, driver_id, vehicle_id, starts_at, ends_at) values ($1,$2,$3, now(), now()+interval '1 hour')`, [COMPANY, tx, veh.id]); } catch { blocked = true; }
  ok(blocked, 'véhicule non validé : affectation refusée');
  let denied = false; try { await as(other, () => q(`select review_vehicle($1, true, 20)`, [veh.id])); } catch { denied = true; }
  ok(denied, 'validation réservée à la compagnie');
  await as(adm, () => q(`select review_vehicle($1, true, 20)`, [veh.id]));
  ok((await q(`select approval, owner_share_pct::int s from vehicles where id = $1`, [veh.id]))[0].s === 20, 'véhicule validé, part propriétaire 20 %');
  await as(own, () => q(`select add_my_policy($1, 'NSIA Assurances', 'POL-001', 'rc', current_date - 300, current_date + 12)`, [veh.id]));
  const al = await as(own, () => q(`select * from v_compliance_alerts where vehicle_id = $1`, [veh.id]));
  ok(al.some((a) => a.kind === 'insurance' && a.level === 'warning'), `alerte assurance à 12 jours visible du propriétaire : ${al.map((a) => a.title).join(' · ')}`);
  ok((await q(`select compliance_notify() n`))[0].n >= 1 && (await q(`select compliance_notify() n`))[0].n === 0, 'alertes notifiées une seule fois');
  // course faite avec son véhicule → recette du propriétaire
  const a2 = (await q(`insert into assignments (company_id, driver_id, vehicle_id, starts_at, ends_at, status, started_at) values ($1,$2,$3, now(), now()+interval '4 hours', 'in_progress', now()) returning id`, [COMPANY, tx, veh.id]))[0].id;
  const rr = (await q(`insert into ride_requests (city_id, passenger_id, mode, pickup_label, pickup_lat, pickup_lng, dropoff_label, dropoff_lat, dropoff_lng, quoted_amount, distance_km, status, driver_id, vehicle_id, company_id, completed_at) values ($1,$2,'taxi','A',1.61,16.05,'B',1.62,16.04,2000,2,'accepted',$3,$4,$5, now()) returning id`, [OUESSO, pax, tx, veh.id, COMPANY]))[0].id;
  await q(`update ride_requests set status = 'completed', completed_at = now() where id = $1`, [rr]);
  const rev = await as(own, () => q(`select sum(gross)::int g, sum(owner_share)::int s, sum(rides)::int n from vehicle_revenue(7, $1)`, [own]));
  ok(rev[0].g === 2000 && rev[0].s === 400 && rev[0].n === 1, `recettes du véhicule : ${rev[0].g} FCFA, part propriétaire ${rev[0].s} FCFA`);
  let leak = false; try { await as(other, () => q(`select * from vehicle_revenue(7, $1)`, [own])); } catch { leak = true; }
  ok(leak, 'recettes d’un propriétaire invisibles pour les autres');
  // accident déclaré par le chauffeur, puis profil de risque
  await as(tx, () => q(`select report_accident('material', 'Accrochage au rond-point', 1.61, 16.05, 'Taxi tiers OU-12', 'PV-88', 0, '{}', null, 'driver')`));
  const acc = (await q(`select * from accidents where driver_id = $1`, [tx]));
  ok(acc.length === 1 && acc[0].vehicle_id === veh.id && acc[0].policy_id, 'accident enregistré avec le véhicule et sa police d’assurance');
  ok((await q(`select count(*)::int n from safety_alerts where user_id = $1 and kind = 'accident'`, [tx]))[0].n === 1, 'régulation alertée de l’accident');
  const ow = await as(own, () => q(`select * from accidents`));
  ok(ow.length === 1, 'le propriétaire voit l’accident de son véhicule');
  const rk = (await as(adm, () => q(`select * from v_driver_risk where driver_id = $1`, [tx])))[0];
  ok(rk && rk.risk_score <= 85 && rk.accidents_12m === 1, `profil de risque du chauffeur : ${rk?.risk_score}/100, classe ${rk?.risk_grade}`);
  const md = await as(own, () => q(`select * from my_vehicle_drivers(30)`));
  ok(md.length === 1 && md[0].risk_grade, `le propriétaire voit la classe de risque de ses chauffeurs : ${md[0]?.full_name} ${md[0]?.risk_grade}`);
  // enrôlement d'un chauffeur
  await as(cand, () => q(`insert into driver_applications (user_id, company_id, city_id, modes, full_name, phone, birth_date, license_no, license_expiry, vehicle_source, vehicle_plate, vehicle_model, insurance_expiry, docs)
    values ($1, $2, $3, '{taxi}', 'Junior Mpassi', '+242 06 222 22 22', '1995-04-02', 'CG-B-77777', current_date + 900, 'own', 'OU-888-CD', 'Hyundai Accent', current_date + 200,
    '{"license_front":"x","id_card":"x","selfie":"x","registration":"x"}')`, [cand, COMPANY, OUESSO]));
  await as(cand, () => q(`update driver_applications set docs = '{}' where user_id = $1`, [cand]));
  let missingDocs = ''; try { await as(cand, () => q(`select submit_driver_application()`)); } catch (e) { missingDocs = e.message; }
  ok(/photo du permis/.test(missingDocs) && /pièce d’identité/.test(missingDocs), `dossier incomplet expliqué : ${missingDocs}`);
  await as(cand, () => q(`update driver_applications set docs = '{"license_front":"x","id_card":"x","selfie":"x","registration":"x"}' where user_id = $1`, [cand]));
  let incomplete = false; try { await as(cand, () => q(`select submit_driver_application()`)); } catch (e) { incomplete = /consentements/.test(e.message); }
  ok(incomplete, 'dossier sans consentement refusé');
  await as(cand, () => q(`update driver_applications set consent_background = true, consent_terms = true where user_id = $1`, [cand]));
  await as(cand, () => q(`select submit_driver_application()`));
  let frozen = false; try { await as(cand, () => q(`update driver_applications set license_no = 'X' where user_id = $1 returning id`, [cand])).then((r) => { if (!r.length) frozen = true; }); } catch { frozen = true; }
  ok(frozen, 'dossier envoyé : plus modifiable par le candidat');
  const ap = (await q(`select id from driver_applications where user_id = $1`, [cand]))[0].id;
  await as(adm, () => q(`select review_driver_application($1, 'approved', null)`, [ap]));
  const pr = (await q(`select role::text r, company_id from profiles where id = $1`, [cand]))[0];
  const dv = (await q(`select count(*)::int n from drivers where id = $1`, [cand]))[0].n;
  const ve = (await q(`select approval, owner_id from vehicles where plate = 'OU-888-CD'`))[0];
  ok(pr.r === 'driver' && pr.company_id === COMPANY && dv === 1 && ve?.owner_id === cand, 'candidature validée : compte chauffeur, rattachement et véhicule créés');
  let self = false; try { await as(other, () => q(`update profiles set role = 'driver', company_id = $2 where id = $1`, [other, COMPANY])); } catch { self = true; }
  ok(self, 'un utilisateur ne peut toujours pas se donner le rôle chauffeur lui-même'); }

const ABJ = '00000000-0000-0000-0000-00000000b0a1';
const abl = await q(`select mode::text m, count(*)::int n from lines where city_id = $1 and company_id = '00000000-0000-0000-0000-00000000a0e1' group by 1 order by 1`, [ABJ]);
const nb = Object.fromEntries(abl.map((r) => [r.m, r.n]));
ok(nb.bus === 8 && nb.navette === 4 && nb.metro === 1, `Abidjan · Corail Mobility CI : ${nb.bus} lignes SOTRA, ${nb.navette} lignes lagunaires, ${nb.metro} ligne de métro`);
ok((await q(`select count(*)::int n from line_stops ls join lines l on l.id = ls.line_id where l.city_id = $1 and l.code = 'M1'`, [ABJ]))[0].n === 20, 'Métro ligne 1 : 20 stations d’Anyama Centre à Aérocité');
ok((await q(`select currency_code c from countries where iso_code = 'CI'`))[0].c === 'XOF', 'Côte d’Ivoire en XOF');
ok((await q(`select count(*)::int n from fare_policies where city_id = $1 and mode = 'taxi'`, [ABJ]))[0].n === 1, 'tarif taxi Abidjan');

console.log(fails ? `\n${fails} échec(s)` : '\nTous les tests passent');
process.exit(fails ? 1 : 0);
