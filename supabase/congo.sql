-- =====================================================================
-- Compte « Ride Mobility Congo » et réseau national de démonstration
-- (à exécuter après seed.sql ; rejouable)
--  · Brazzaville et Pointe-Noire ouvertes : taxi, bus, train et autocar
--  · Ride Mobility Congo = intégrateur et exploitant taxi/bus (indicatif RC-00)
--  · Opérateurs train et autocars : comptes de DÉMONSTRATION, noms fictifs,
--    à remplacer par les opérateurs conventionnés
--  · Horaires, durées et prix = HYPOTHÈSES de marché à valider :
--    train Brazzaville – Pointe-Noire ≈ 510 km, ≈ 14 h, 2e 12 000 / 1re 20 000 / couchette 32 000 XAF ;
--    autocar par la RN1 ≈ 520 km, 8 h 30 à 9 h, 9 000 à 15 000 XAF.
--  · Positions des gares, marchés et hôtel : approximatives, à confirmer sur OpenStreetMap.
-- =====================================================================

update cities set status = 'active', launch_modes = '{taxi,bus,train,autocar}',
       launch_note = 'Taxi, bus et grandes lignes (train, autocar) via Ride Mobility Congo'
where id in ('00000000-0000-0000-0000-00000000b002', '00000000-0000-0000-0000-00000000b003');

insert into stops (city_id, code, name, lat, lng, modes, is_hub, has_kiosk, kind) values
 ('00000000-0000-0000-0000-00000000b002', 'GCB', 'Gare centrale de Brazzaville', -4.2763, 15.2717, '{train,taxi,bus}', true, true, 'station'),
 ('00000000-0000-0000-0000-00000000b002', 'GRB', 'Gare routière de Brazzaville', -4.2546, 15.2802, '{autocar,taxi,bus}', true, true, 'bus_station'),
 ('00000000-0000-0000-0000-00000000b002', 'POT', 'Poto-Poto · marché', -4.2589, 15.2836, '{taxi,bus}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'PLA', 'Plateau · centre-ville', -4.2702, 15.2795, '{taxi,bus}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'MAY', 'Aéroport Maya-Maya', -4.2517, 15.2530, '{taxi}', true, true, 'airport'),
 ('00000000-0000-0000-0000-00000000b003', 'GPN', 'Gare de Pointe-Noire', -4.7783, 11.8653, '{train,taxi,bus}', true, true, 'station'),
 ('00000000-0000-0000-0000-00000000b003', 'GRP', 'Gare routière de Pointe-Noire', -4.7864, 11.8702, '{autocar,taxi,bus}', true, true, 'bus_station'),
 ('00000000-0000-0000-0000-00000000b003', 'ELA', 'Hôtel Elaïs', -4.7756, 11.8517, '{taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b003', 'GMA', 'Grand marché de Pointe-Noire', -4.7925, 11.8598, '{taxi,bus}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b003', 'APN', 'Aéroport Agostinho-Neto', -4.8161, 11.8866, '{taxi}', true, true, 'airport')
on conflict (city_id, code) do nothing;

insert into fare_policies (city_id, mode, fare_type, base_amount, per_km, per_minute, min_amount, transfer_window_min) values
 ('00000000-0000-0000-0000-00000000b002', 'bus',  'flat',     150, 0,   0,  0,    90),
 ('00000000-0000-0000-0000-00000000b002', 'taxi', 'distance', 500, 150, 25, 1000, 0),
 ('00000000-0000-0000-0000-00000000b003', 'bus',  'flat',     150, 0,   0,  0,    90),
 ('00000000-0000-0000-0000-00000000b003', 'taxi', 'distance', 500, 150, 25, 1000, 0)
on conflict do nothing;

-- Compagnies
insert into companies (id, country_id, name, contact_email, modes, call_prefix) values
 ('00000000-0000-0000-0000-00000000a0c0', '00000000-0000-0000-0000-0000000000c9', 'Ride Mobility Congo',
  'contacts@corail-holding.com', '{bus,taxi,navette}', 'RC'),
 ('00000000-0000-0000-0000-00000000a0d1', '00000000-0000-0000-0000-0000000000c9', 'Rail Congo-Océan (démo · opérateur à conventionner)',
  null, '{train}', 'RT'),
 ('00000000-0000-0000-0000-00000000a0d2', '00000000-0000-0000-0000-0000000000c9', 'Autocars Express (démo)', null, '{autocar}', 'AE'),
 ('00000000-0000-0000-0000-00000000a0d3', '00000000-0000-0000-0000-0000000000c9', 'Trans-Congo Autocars (démo)', null, '{autocar}', 'TC')
on conflict (country_id, name) do nothing;

insert into company_cities (company_id, city_id)
select c, ci from (values
  ('00000000-0000-0000-0000-00000000a0c0'::uuid, '00000000-0000-0000-0000-00000000b001'::uuid),
  ('00000000-0000-0000-0000-00000000a0c0', '00000000-0000-0000-0000-00000000b002'),
  ('00000000-0000-0000-0000-00000000a0c0', '00000000-0000-0000-0000-00000000b003'),
  ('00000000-0000-0000-0000-00000000a0d1', '00000000-0000-0000-0000-00000000b002'),
  ('00000000-0000-0000-0000-00000000a0d1', '00000000-0000-0000-0000-00000000b003'),
  ('00000000-0000-0000-0000-00000000a0d2', '00000000-0000-0000-0000-00000000b002'),
  ('00000000-0000-0000-0000-00000000a0d2', '00000000-0000-0000-0000-00000000b003'),
  ('00000000-0000-0000-0000-00000000a0d3', '00000000-0000-0000-0000-00000000b002'),
  ('00000000-0000-0000-0000-00000000a0d3', '00000000-0000-0000-0000-00000000b003')) v(c, ci)
on conflict do nothing;

insert into corail_pay_accounts (company_id, merchant_id, environment, enabled) values
 ('00000000-0000-0000-0000-00000000a0c0', 'CG 977 62 9385', 'sandbox', true),
 ('00000000-0000-0000-0000-00000000a0d1', 'RAIL-DEMO-SANDBOX', 'sandbox', true),
 ('00000000-0000-0000-0000-00000000a0d2', 'AUTOCARS-EXPRESS-SANDBOX', 'sandbox', true),
 ('00000000-0000-0000-0000-00000000a0d3', 'TRANS-CONGO-SANDBOX', 'sandbox', true)
on conflict do nothing;

-- Grandes lignes (aller et retour)
insert into intercity_routes (id, company_id, mode, name, origin_stop, dest_stop, distance_km, duration_min, checkin_min, seat_layout)
select v.id::uuid, v.co::uuid, v.mode::transport_mode, v.name, o.id, d.id, v.km, v.mn, v.ci, v.lay
from (values
  ('00000000-0000-0000-0000-0000000e0001', '00000000-0000-0000-0000-00000000a0d1', 'train',   'Train Brazzaville → Pointe-Noire', 'GCB', 'GPN', 510, 840, 45, '2+2'),
  ('00000000-0000-0000-0000-0000000e0002', '00000000-0000-0000-0000-00000000a0d1', 'train',   'Train Pointe-Noire → Brazzaville', 'GPN', 'GCB', 510, 840, 45, '2+2'),
  ('00000000-0000-0000-0000-0000000e0003', '00000000-0000-0000-0000-00000000a0d2', 'autocar', 'Express Brazzaville → Pointe-Noire', 'GRB', 'GRP', 520, 510, 30, '2+2'),
  ('00000000-0000-0000-0000-0000000e0004', '00000000-0000-0000-0000-00000000a0d2', 'autocar', 'Express Pointe-Noire → Brazzaville', 'GRP', 'GRB', 520, 510, 30, '2+2'),
  ('00000000-0000-0000-0000-0000000e0005', '00000000-0000-0000-0000-00000000a0d3', 'autocar', 'Trans-Congo Brazzaville → Pointe-Noire', 'GRB', 'GRP', 520, 540, 30, '2+3'),
  ('00000000-0000-0000-0000-0000000e0006', '00000000-0000-0000-0000-00000000a0d3', 'autocar', 'Trans-Congo Pointe-Noire → Brazzaville', 'GRP', 'GRB', 520, 540, 30, '2+3')
) v(id, co, mode, name, o, d, km, mn, ci, lay)
join stops o on o.code = v.o join stops d on d.code = v.d
on conflict (id) do nothing;

insert into trip_classes (route_id, code, name, price, seats, baggage_included_kg, sort)
select r::uuid, c, n, p, s, b, o from (values
  ('00000000-0000-0000-0000-0000000e0001', '2', '2e classe', 12000, 300, 20, 1),
  ('00000000-0000-0000-0000-0000000e0001', '1', '1re classe', 20000, 80, 30, 2),
  ('00000000-0000-0000-0000-0000000e0001', 'C', 'Couchette', 32000, 40, 30, 3),
  ('00000000-0000-0000-0000-0000000e0002', '2', '2e classe', 12000, 300, 20, 1),
  ('00000000-0000-0000-0000-0000000e0002', '1', '1re classe', 20000, 80, 30, 2),
  ('00000000-0000-0000-0000-0000000e0002', 'C', 'Couchette', 32000, 40, 30, 3),
  ('00000000-0000-0000-0000-0000000e0003', 'S', 'Standard', 10000, 49, 20, 1),
  ('00000000-0000-0000-0000-0000000e0003', 'V', 'VIP', 15000, 30, 30, 2),
  ('00000000-0000-0000-0000-0000000e0004', 'S', 'Standard', 10000, 49, 20, 1),
  ('00000000-0000-0000-0000-0000000e0004', 'V', 'VIP', 15000, 30, 30, 2),
  ('00000000-0000-0000-0000-0000000e0005', 'S', 'Standard', 9000, 60, 20, 1),
  ('00000000-0000-0000-0000-0000000e0006', 'S', 'Standard', 9000, 60, 20, 1)
) v(r, c, n, p, s, b, o)
on conflict (route_id, code) do nothing;

insert into baggage_options (company_id, name, extra_kg, price)
select co::uuid, n, kg, p from (values
  ('00000000-0000-0000-0000-00000000a0d1', 'Bagage supplémentaire 10 kg', 10, 2000),
  ('00000000-0000-0000-0000-00000000a0d1', 'Bagage supplémentaire 20 kg', 20, 3500),
  ('00000000-0000-0000-0000-00000000a0d2', 'Bagage supplémentaire 10 kg', 10, 2500),
  ('00000000-0000-0000-0000-00000000a0d3', 'Bagage supplémentaire 10 kg', 10, 2000)) v(co, n, kg, p)
where not exists (select 1 from baggage_options b where b.company_id = v.co::uuid and b.name = v.n);

-- Départs des 30 prochains jours (train mardi, jeudi, samedi ; autocars tous les jours)
select generate_trips('00000000-0000-0000-0000-0000000e0001', current_date, 30, '{07:00}', '{2,4,6}');
select generate_trips('00000000-0000-0000-0000-0000000e0002', current_date, 30, '{07:00}', '{3,5,7}');
select generate_trips('00000000-0000-0000-0000-0000000e0003', current_date, 30, '{06:00,08:00,14:00}');
select generate_trips('00000000-0000-0000-0000-0000000e0004', current_date, 30, '{06:00,08:00,14:00}');
select generate_trips('00000000-0000-0000-0000-0000000e0005', current_date, 30, '{07:00,20:00}');
select generate_trips('00000000-0000-0000-0000-0000000e0006', current_date, 30, '{07:00,20:00}');

-- Compte marchand Corail Pay réel de Ride Mobility Congo (clé de test côté serveur)
update corail_pay_accounts set merchant_id = 'CG 977 62 9385', environment = 'sandbox', enabled = true
 where company_id = '00000000-0000-0000-0000-00000000a0c0';
