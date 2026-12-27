-- Comptes et activité de démonstration (mode démo uniquement, jamais en production)
-- La compagnie Ride Mobility Congo vient de congo.sql ; son rattachement à Ouesso
-- a créé automatiquement les lignes 10 et 11 à partir des tracés de référence.
insert into vehicles (company_id, city_id, mode, fleet_number, model, energy, capacity, battery_pct)
select '00000000-0000-0000-0000-00000000a0c0', '00000000-0000-0000-0000-00000000b001', 'bus',
       'RB-' || lpad(n::text, 3, '0'), 'Yutong E12 (à confirmer par appel d’offres)', 'electric', 80, 100
from generate_series(1, 19) n;
insert into vehicles (company_id, city_id, mode, fleet_number, model, energy, capacity) values
 ('00000000-0000-0000-0000-00000000a0c0', '00000000-0000-0000-0000-00000000b001', 'taxi', 'RT-001', 'Berline électrique', 'electric', 4),
 ('00000000-0000-0000-0000-00000000a0c0', '00000000-0000-0000-0000-00000000b001', 'taxi', 'RT-002', 'Berline électrique', 'electric', 4);

insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000a1', 'jack@corail-holding.com', '{"full_name":"Jack Ondze · Corail LLC"}'),
 ('00000000-0000-0000-0000-0000000000a2', 'admin@ride-ouesso.cg', '{"full_name":"Admin Ride Ouesso"}'),
 ('00000000-0000-0000-0000-0000000000a3', 'regulation@ride-ouesso.cg', '{"full_name":"Régulation Ouesso"}'),
 ('00000000-0000-0000-0000-0000000000d1', 'bus@ride-ouesso.cg', '{"full_name":"Patrick Mabiala"}'),
 ('00000000-0000-0000-0000-0000000000d2', 'taxi@ride-ouesso.cg', '{"full_name":"Grâce Okemba"}'),
 ('00000000-0000-0000-0000-0000000000d4', 'bus2@ride-ouesso.cg', '{"full_name":"Alain Ngoma"}'),
 ('00000000-0000-0000-0000-0000000000d5', 'bus3@ride-ouesso.cg', '{"full_name":"Chancel Itoua"}'),
 ('00000000-0000-0000-0000-0000000000e1', 'voyageur@exemple.cg', '{"full_name":"Merveille Nkounkou"}');

update profiles set role = 'super_admin' where id = '00000000-0000-0000-0000-0000000000a1';
update profiles set role = 'company_admin', company_id = '00000000-0000-0000-0000-00000000a0c0'
 where id = '00000000-0000-0000-0000-0000000000a2';
update profiles set role = 'dispatcher', company_id = '00000000-0000-0000-0000-00000000a0c0'
 where id = '00000000-0000-0000-0000-0000000000a3';
update profiles set role = 'driver', company_id = '00000000-0000-0000-0000-00000000a0c0', phone = '+242 06 000 00 00'
 where id::text like '00000000-0000-0000-0000-0000000000d%';
update profiles set phone = '+242 05 000 00 00', city_id = '00000000-0000-0000-0000-00000000b001'
 where id = '00000000-0000-0000-0000-0000000000e1';

insert into drivers (id, company_id, modes, license_no, license_expiry) values
 ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-00000000a0c0', '{bus}', 'CG-D-10421', '2028-06-30'),
 ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-00000000a0c0', '{taxi}', 'CG-B-55310', '2027-11-30'),
 ('00000000-0000-0000-0000-0000000000d4', '00000000-0000-0000-0000-00000000a0c0', '{bus}', 'CG-D-10988', '2028-02-28'),
 ('00000000-0000-0000-0000-0000000000d5', '00000000-0000-0000-0000-00000000a0c0', '{bus}', 'CG-D-11002', '2027-09-30');

-- Services du jour
insert into assignments (company_id, driver_id, vehicle_id, line_id, starts_at, ends_at, status, started_at)
select '00000000-0000-0000-0000-00000000a0c0', d, (select id from vehicles where fleet_number = v),
       (select id from lines where code = l and company_id = '00000000-0000-0000-0000-00000000a0c0'),
       (date_trunc('day', now() at time zone 'Africa/Brazzaville') + interval '5 hours') at time zone 'Africa/Brazzaville',
       (date_trunc('day', now() at time zone 'Africa/Brazzaville') + interval '22 hours') at time zone 'Africa/Brazzaville', s::assignment_status,
       case when s = 'in_progress' then now() - interval '2 hours' end
from (values
  ('00000000-0000-0000-0000-0000000000d1'::uuid, 'RB-001', '10', 'planned'),
  ('00000000-0000-0000-0000-0000000000d2'::uuid, 'RT-001', null, 'planned'),
  ('00000000-0000-0000-0000-0000000000d4'::uuid, 'RB-002', '10', 'in_progress'),
  ('00000000-0000-0000-0000-0000000000d5'::uuid, 'RB-003', '11', 'in_progress')
) x(d, v, l, s);

update vehicles set status = 'in_service', last_lat = 1.6097, last_lng = 16.0488, last_seen_at = now(), battery_pct = 74
 where fleet_number = 'RB-002';
update vehicles set status = 'in_service', last_lat = 1.6077, last_lng = 16.0472, last_seen_at = now(), battery_pct = 61
 where fleet_number = 'RB-003';
update vehicles set status = 'maintenance', battery_pct = 12 where fleet_number = 'RB-019';

-- Le voyageur a déjà payé un billet (non encore validé) et une course passée
insert into payments (id, company_id, passenger_id, amount, currency, purpose, metadata, status, provider_ref, confirmed_at)
values ('00000000-0000-0000-0000-00000000f001', null, '00000000-0000-0000-0000-0000000000e1', 150, 'XAF', 'ticket',
        '{"city_id":"00000000-0000-0000-0000-00000000b001","transfer_window_min":90}', 'succeeded', 'CP-DEMO-0001', now() - interval '1 day');
insert into tickets (passenger_id, city_id, amount, currency, transfer_window_min, payment_id)
values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000b001', 150, 'XAF', 90,
        '00000000-0000-0000-0000-00000000f001');

insert into ride_requests (city_id, company_id, passenger_id, mode, pickup_label, pickup_lat, pickup_lng,
  dropoff_label, dropoff_lat, dropoff_lng, distance_km, quoted_amount, status, driver_id, requested_at, completed_at)
values ('00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000a0c0', '00000000-0000-0000-0000-0000000000e1',
  'taxi', 'Marché de Ouésso', 1.61573, 16.05726, 'Aéroport de Ouésso', 1.6179, 16.0456, 1.71, 1000, 'completed',
  '00000000-0000-0000-0000-0000000000d2', now() - interval '2 days', now() - interval '2 days' + interval '9 minutes');

insert into payments (company_id, passenger_id, amount, currency, purpose, status, provider_ref, confirmed_at) values
 ('00000000-0000-0000-0000-00000000a0c0', '00000000-0000-0000-0000-0000000000e1', 1000, 'XAF', 'ride', 'succeeded', 'CP-DEMO-0002', now() - interval '2 days'),
 ('00000000-0000-0000-0000-00000000a0c0', '00000000-0000-0000-0000-0000000000e1', 3000, 'XAF', 'ride', 'succeeded', 'CP-DEMO-0003', now() - interval '3 hours');

-- ---------------------------------------------------------------------
-- Partenaires, équipements, régie, info trafic (démo)
-- Jetons de démonstration des appareils (à saisir dans les apps Borne, Tablette, TPE, AVI) :
--   demo-borne-hotel · demo-tablette-rt001 · demo-tpe-rt001 · demo-tpe-rb001 · demo-valideur-rb001 · demo-avi-gare
-- ---------------------------------------------------------------------
insert into clients (id, company_id, city_id, kind, name, contact_name, email, phone, lat, lng, commission_pct, on_account) values
 ('00000000-0000-0000-0000-0000000c1001', '00000000-0000-0000-0000-00000000a0c0', '00000000-0000-0000-0000-00000000b001', 'venue',
  'Hôtel Résidence Ouesso', 'Réception', 'reception@exemple.cg', '+242 06 000 00 01', 1.61504, 16.04543, 10, true),
 ('00000000-0000-0000-0000-0000000c1002', '00000000-0000-0000-0000-00000000a0c0', '00000000-0000-0000-0000-00000000b003', 'venue',
  'Hôtel Elaïs', 'Conciergerie', 'concierge@exemple.cg', '+242 06 000 00 02', -4.7756, 11.8517, 10, true),
 ('00000000-0000-0000-0000-0000000c1003', '00000000-0000-0000-0000-00000000a0c0', null, 'advertiser',
  'Corail Pay', 'Marketing', 'marketing@corail-holding.com', null, null, null, 0, false);

insert into devices (company_id, type, label, vehicle_id, stop_id, client_id, token_hash, last_seen_at) values
 ('00000000-0000-0000-0000-00000000a0c0', 'kiosk', 'Borne taxi · Hôtel Résidence Ouesso', null, null, '00000000-0000-0000-0000-0000000c1001',
  encode(digest('demo-borne-hotel', 'sha256'), 'hex'), now()),
 ('00000000-0000-0000-0000-00000000a0c0', 'tablet', 'Tablette pub · RT-001', (select id from vehicles where fleet_number = 'RT-001'), null, null,
  encode(digest('demo-tablette-rt001', 'sha256'), 'hex'), now()),
 ('00000000-0000-0000-0000-00000000a0c0', 'tpe', 'TPE Corail Pay · RT-001', (select id from vehicles where fleet_number = 'RT-001'), null, null,
  encode(digest('demo-tpe-rt001', 'sha256'), 'hex'), now()),
 ('00000000-0000-0000-0000-00000000a0c0', 'tpe', 'TPE Corail Pay · RB-001', (select id from vehicles where fleet_number = 'RB-001'), null, null,
  encode(digest('demo-tpe-rb001', 'sha256'), 'hex'), now()),
 ('00000000-0000-0000-0000-00000000a0c0', 'validator', 'Valideur porte avant · RB-001', (select id from vehicles where fleet_number = 'RB-001'), null, null,
  encode(digest('demo-valideur-rb001', 'sha256'), 'hex'), now()),
 ('00000000-0000-0000-0000-00000000a0c0', 'avi_screen', 'Écran AVI · Gare routière Stelimac', null, (select id from stops where code = 'GAR'), null,
  encode(digest('demo-avi-gare', 'sha256'), 'hex'), now()),
 ('00000000-0000-0000-0000-00000000a0c0', 'router', 'Routeur 5G · RB-001', (select id from vehicles where fleet_number = 'RB-001'), null, null,
  null, now() - interval '2 hours');
update devices set settings = '{"provider":"Corail Telecom","portal":"Portail captif fourni par Corail Telecom"}' where type = 'router';

insert into ad_campaigns (company_id, advertiser_id, title, media_url, duration_s, target_modes, cpm, priority) values
 ('00000000-0000-0000-0000-00000000a0c0', '00000000-0000-0000-0000-0000000c1003', 'Payez avec Corail Pay', '../demo-pub-corailpay.jpg', 10, '{bus,taxi}', 4000, 2),
 ('00000000-0000-0000-0000-00000000a0c0', '00000000-0000-0000-0000-0000000c1001', 'Hôtel Résidence Ouesso', '../demo-pub-ride.jpg', 8, '{taxi}', 3000, 1);

insert into disruptions (company_id, city_id, line_id, severity, title, message) values
 ('00000000-0000-0000-0000-00000000a0c0', '00000000-0000-0000-0000-00000000b001',
  (select id from lines where code = '11' and company_id = '00000000-0000-0000-0000-00000000a0c0'), 'warning',
  'Travaux RN2 vers Ketta', 'Ralentissements entre le carrefour de Pako et Mokéko : prévoir 10 minutes de plus.');

-- Taxis à Brazzaville et Pointe-Noire, en service près de Poto-Poto et de la gare
insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000d6', 'taxi.bzv@ride-congo.cg', '{"full_name":"Brice Mavoungou"}'),
 ('00000000-0000-0000-0000-0000000000d7', 'taxi.pnr@ride-congo.cg', '{"full_name":"Aïcha Loemba"}'),
 ('00000000-0000-0000-0000-0000000000d8', 'autocar@autocars-express.cg', '{"full_name":"Joël Massamba"}');
update profiles set role = 'driver', company_id = '00000000-0000-0000-0000-00000000a0c0'
 where id in ('00000000-0000-0000-0000-0000000000d6', '00000000-0000-0000-0000-0000000000d7');
update profiles set role = 'driver', company_id = '00000000-0000-0000-0000-00000000a0d2' where id = '00000000-0000-0000-0000-0000000000d8';
insert into drivers (id, company_id, modes) values
 ('00000000-0000-0000-0000-0000000000d6', '00000000-0000-0000-0000-00000000a0c0', '{taxi}'),
 ('00000000-0000-0000-0000-0000000000d7', '00000000-0000-0000-0000-00000000a0c0', '{taxi}'),
 ('00000000-0000-0000-0000-0000000000d8', '00000000-0000-0000-0000-00000000a0d2', '{autocar}');
insert into vehicles (company_id, city_id, mode, fleet_number, plate, model, capacity, status, last_lat, last_lng, last_seen_at) values
 ('00000000-0000-0000-0000-00000000a0c0', '00000000-0000-0000-0000-00000000b002', 'taxi', 'RT-101', 'BZ-101-RC', 'Berline électrique', 4, 'in_service', -4.2612, 15.2810, now()),
 ('00000000-0000-0000-0000-00000000a0c0', '00000000-0000-0000-0000-00000000b003', 'taxi', 'RT-201', 'PN-201-RC', 'Berline électrique', 4, 'in_service', -4.7795, 11.8640, now()),
 ('00000000-0000-0000-0000-00000000a0d2', '00000000-0000-0000-0000-00000000b002', 'autocar', 'AE-01', 'BZ-AE-01', 'Autocar 49 places', 79, 'available', null, null, null);
insert into assignments (company_id, driver_id, vehicle_id, starts_at, ends_at, status, started_at)
select c::uuid, d::uuid, (select id from vehicles where fleet_number = v), now() - interval '1 hour', now() + interval '10 hours', s::assignment_status,
       case when s = 'in_progress' then now() - interval '1 hour' end
from (values ('00000000-0000-0000-0000-00000000a0c0', '00000000-0000-0000-0000-0000000000d6', 'RT-101', 'in_progress'),
             ('00000000-0000-0000-0000-00000000a0c0', '00000000-0000-0000-0000-0000000000d7', 'RT-201', 'in_progress'),
             ('00000000-0000-0000-0000-00000000a0d2', '00000000-0000-0000-0000-0000000000d8', 'AE-01', 'planned')) x(c, d, v, s);

-- Abidjan · Corail Mobility CI : administrateur et chauffeur de taxi de démonstration
insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000a4', 'admin@corail-mobility.ci', '{"full_name":"Admin Corail Mobility CI"}'),
 ('00000000-0000-0000-0000-0000000000d9', 'taxi.abj@corail-mobility.ci', '{"full_name":"Koffi Yao"}');
update profiles set role = 'company_admin', company_id = '00000000-0000-0000-0000-00000000a0e1' where id = '00000000-0000-0000-0000-0000000000a4';
update profiles set role = 'driver', company_id = '00000000-0000-0000-0000-00000000a0e1' where id = '00000000-0000-0000-0000-0000000000d9';
insert into drivers (id, company_id, modes) values ('00000000-0000-0000-0000-0000000000d9', '00000000-0000-0000-0000-00000000a0e1', '{taxi}');
update vehicles set last_seen_at = now() where company_id = '00000000-0000-0000-0000-00000000a0e1';
insert into assignments (company_id, driver_id, vehicle_id, starts_at, ends_at, status, started_at)
select '00000000-0000-0000-0000-00000000a0e1', '00000000-0000-0000-0000-0000000000d9', id, now() - interval '1 hour', now() + interval '10 hours', 'in_progress', now() - interval '1 hour'
from vehicles where fleet_number = 'CT-401' and company_id = '00000000-0000-0000-0000-00000000a0e1';

-- Propriétaire de flotte, candidature chauffeur, assurances et accidents (démo)
insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000f1', 'proprietaire@exemple.cg', '{"full_name":"Patrice Ibara"}'),
 ('00000000-0000-0000-0000-0000000000e2', 'candidat@exemple.cg', '{"full_name":"Junior Mpassi"}');
update profiles set phone = '+242 06 444 44 44', city_id = '00000000-0000-0000-0000-00000000b002' where id = '00000000-0000-0000-0000-0000000000f1';
update profiles set phone = '+242 06 555 55 55', city_id = '00000000-0000-0000-0000-00000000b002' where id = '00000000-0000-0000-0000-0000000000e2';
insert into fleet_owners (id, business_name, phone, city_id) values
 ('00000000-0000-0000-0000-0000000000f1', 'Ibara Transports', '+242 06 444 44 44', '00000000-0000-0000-0000-00000000b002');
update vehicles set owner_id = '00000000-0000-0000-0000-0000000000f1', owner_share_pct = 20, year = 2022, color = 'Blanc',
       inspection_expiry = current_date + 20 where fleet_number in ('RT-101', 'RT-201');
insert into vehicles (company_id, city_id, mode, fleet_number, plate, model, year, color, energy, capacity, status, owner_id, approval, submitted_at)
values ('00000000-0000-0000-0000-00000000a0c0', '00000000-0000-0000-0000-00000000b002', 'taxi', 'P-003-BZ303R', 'BZ-303-RC', 'Toyota Corolla', 2020, 'Gris',
        'hybrid', 4, 'out_of_service', '00000000-0000-0000-0000-0000000000f1', 'pending', now() - interval '1 day');
insert into insurance_policies (company_id, vehicle_id, insurer, policy_no, kind, starts_on, ends_on)
select v.company_id, v.id, 'NSIA Assurances Congo', 'FL-' || v.fleet_number, 'rc', current_date - 115, current_date + 250
from vehicles v where v.fleet_number not in ('RT-101', 'RT-201') and v.approval = 'approved';
insert into insurance_policies (company_id, vehicle_id, owner_id, insurer, policy_no, kind, starts_on, ends_on) values
 ('00000000-0000-0000-0000-00000000a0c0', (select id from vehicles where fleet_number = 'RT-101'), '00000000-0000-0000-0000-0000000000f1', 'AGC Assurances', 'AGC-2026-0101', 'tous_risques', current_date - 353, current_date + 12),
 ('00000000-0000-0000-0000-00000000a0c0', (select id from vehicles where fleet_number = 'RT-201'), '00000000-0000-0000-0000-0000000000f1', 'AGC Assurances', 'AGC-2025-0201', 'rc', current_date - 368, current_date - 3);
insert into accidents (company_id, vehicle_id, driver_id, occurred_at, lat, lng, place, severity, at_fault, description, third_party, police_report_no, claim_status, claim_ref, status, reported_by, policy_id) values
 ('00000000-0000-0000-0000-00000000a0c0', (select id from vehicles where fleet_number = 'RT-201'), '00000000-0000-0000-0000-0000000000d7', now() - interval '25 days', -4.7790, 11.8650,
  'Pointe-Noire · rond-point Kassaï', 'material', 'driver', 'Accrochage en marche arrière avec un véhicule stationné, pare-chocs arrière abîmé.', 'Véhicule particulier PN-554-AB', 'PV-PN-2026-118',
  'in_review', 'SIN-AGC-4471', 'open', '00000000-0000-0000-0000-0000000000d7', (select id from insurance_policies where policy_no = 'AGC-2025-0201')),
 ('00000000-0000-0000-0000-00000000a0c0', (select id from vehicles where fleet_number = 'RT-101'), '00000000-0000-0000-0000-0000000000d6', now() - interval '3 days', -4.2690, 15.2830,
  'Brazzaville · avenue de la Paix', 'material', 'third_party', 'Un deux-roues a percuté la portière avant droite à l’arrêt.', 'Moto taxi sans immatriculation', null,
  'to_declare', null, 'open', '00000000-0000-0000-0000-0000000000d6', (select id from insurance_policies where policy_no = 'AGC-2026-0101'));
insert into driver_applications (user_id, company_id, city_id, modes, full_name, phone, birth_date, license_no, license_category, license_expiry, years_driving,
  vehicle_source, vehicle_plate, vehicle_model, vehicle_year, insurer, insurance_policy, insurance_expiry, docs, consent_background, consent_terms, status, submitted_at)
values ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-00000000a0c0', '00000000-0000-0000-0000-00000000b002', '{taxi}', 'Junior Mpassi', '+242 06 555 55 55',
  '1994-03-12', 'CG-B-88412', 'B', current_date + 900, 7, 'own', 'BZ-412-JM', 'Hyundai Accent', 2019, 'NSIA Assurances Congo', 'NSIA-AUTO-55120', current_date + 160,
  '{"license_front":"demo","id_card":"demo","selfie":"demo","registration":"demo","insurance":"demo"}', true, true, 'submitted', now() - interval '5 hours');
-- Historique de courses des taxis du propriétaire (recettes des 3 dernières semaines)
insert into ride_requests (city_id, passenger_id, mode, pickup_label, pickup_lat, pickup_lng, dropoff_label, dropoff_lat, dropoff_lng,
  quoted_amount, distance_km, status, driver_id, vehicle_id, company_id, requested_at, accepted_at, completed_at, driver_rating)
select v.city_id, '00000000-0000-0000-0000-0000000000e1', 'taxi', 'Course ' || g, -4.27, 15.28, 'Destination', -4.26, 15.27,
       (1000 + (g * 37 % 8) * 250), 4, 'completed', case when v.fleet_number = 'RT-101' then '00000000-0000-0000-0000-0000000000d6'::uuid else '00000000-0000-0000-0000-0000000000d7'::uuid end,
       v.id, v.company_id, now() - make_interval(hours => g * 7 + 1), now() - make_interval(hours => g * 7 + 1), now() - make_interval(hours => g * 7), 4 + (g % 2)
from vehicles v cross join generate_series(1, 70) g where v.fleet_number in ('RT-101', 'RT-201');
