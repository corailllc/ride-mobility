-- =====================================================================
-- Données de départ : Congo, ville pilote Ouesso (2 lignes réelles)
-- Les tarifs sont des HYPOTHÈSES de marché à valider (XAF) :
--   bus 150 XAF le billet (franchise 90 min), navette fluviale 500 XAF,
--   taxi 500 XAF + 150 XAF/km + 25 XAF/min, minimum 1 000 XAF,
--   abonnement mensuel tous modes collectifs 10 000 XAF.
-- Coordonnées des arrêts : OpenStreetMap (© contributeurs OSM, ODbL),
-- sauf Ketta, à confirmer sur le terrain.
-- =====================================================================
insert into countries (id, iso_code, name, currency_code, timezone, phone_prefix) values
 ('00000000-0000-0000-0000-0000000000c9', 'CG', 'République du Congo', 'XAF', 'Africa/Brazzaville', '+242');

insert into companies (id, country_id, name, contact_email, modes) values
 ('00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-0000000000c9',
  'Ride Mobility Ouesso', 'contacts@corail-holding.com', '{bus,taxi,navette}');

insert into cities (id, country_id, name, lat, lng, status) values
 ('00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-0000000000c9', 'Ouesso', 1.6136, 16.0517, 'active'),
 ('00000000-0000-0000-0000-00000000b002', '00000000-0000-0000-0000-0000000000c9', 'Brazzaville', -4.2634, 15.2429, 'draft'),
 ('00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-0000000000c9', 'Pointe-Noire', -4.7692, 11.8664, 'draft');

insert into company_cities values ('00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-00000000b001');

insert into corail_pay_accounts (company_id, merchant_id, environment, enabled) values
 ('00000000-0000-0000-0000-00000000a001', 'RIDE-OUESSO-SANDBOX', 'sandbox', true);

insert into stops (city_id, code, name, lat, lng, modes, is_hub, has_kiosk) values
 ('00000000-0000-0000-0000-00000000b001', 'ATC', 'Port d’ATC', 1.61504, 16.06115, '{bus,navette}', true, true),
 ('00000000-0000-0000-0000-00000000b001', 'EMB', 'Embarcadère Ouesso', 1.61446, 16.06223, '{navette,taxi}', true, true),
 ('00000000-0000-0000-0000-00000000b001', 'MAR', 'Marché de Ouésso', 1.61573, 16.05726, '{bus,taxi}', true, true),
 ('00000000-0000-0000-0000-00000000b001', 'HOP', 'Hôpital de base', 1.61637, 16.05836, '{bus}', false, false),
 ('00000000-0000-0000-0000-00000000b001', 'PAR', 'Paroisse St Pierre Xavier', 1.61099, 16.05359, '{bus}', false, false),
 ('00000000-0000-0000-0000-00000000b001', 'GAR', 'Gare routière Stelimac', 1.60948, 16.04847, '{bus,taxi}', true, true),
 ('00000000-0000-0000-0000-00000000b001', 'LYC', 'Lycée technique et agricole', 1.60375, 16.04299, '{bus}', true, false),
 ('00000000-0000-0000-0000-00000000b001', 'AER', 'Aéroport de Ouésso', 1.6179, 16.0456, '{bus,taxi}', true, true),
 ('00000000-0000-0000-0000-00000000b001', 'HOT', 'Hôtel Résidence Ouesso', 1.61504, 16.04543, '{bus}', false, false),
 ('00000000-0000-0000-0000-00000000b001', 'CEG', 'CEG Kwame Nkrumah', 1.60795, 16.04715, '{bus}', false, false),
 ('00000000-0000-0000-0000-00000000b001', 'STA', 'Stade de Ouesso', 1.59474, 16.05005, '{bus}', false, false),
 ('00000000-0000-0000-0000-00000000b001', 'PAK', 'Carrefour route de Pako', 1.58357, 15.95878, '{bus}', false, false),
 ('00000000-0000-0000-0000-00000000b001', 'MOK', 'Mokéko · Eco-Oil', 1.56382, 15.94402, '{bus}', true, false),
 ('00000000-0000-0000-0000-00000000b001', 'KET', 'Ketta (terminus, position à confirmer)', 1.5404, 15.9338, '{bus}', false, false);

insert into transfers (from_stop_id, to_stop_id, walk_minutes, note)
select a.id, b.id, w, n from (values
  ('ATC', 'EMB', 2, 'Bus L10 ↔ navette fluviale'),
  ('EMB', 'ATC', 2, 'Navette fluviale ↔ bus L10'),
  ('GAR', 'CEG', 4, 'L10 ↔ L11 au centre-ville'),
  ('CEG', 'GAR', 4, 'L11 ↔ L10 au centre-ville')) v(f, t, w, n)
join stops a on a.code = v.f join stops b on b.code = v.t;

insert into fare_policies (city_id, mode, fare_type, base_amount, per_km, per_minute, min_amount, transfer_window_min) values
 ('00000000-0000-0000-0000-00000000b001', 'bus',     'flat',     150, 0,   0,  0,    90),
 ('00000000-0000-0000-0000-00000000b001', 'navette', 'flat',     500, 0,   0,  0,    90),
 ('00000000-0000-0000-0000-00000000b001', 'taxi',    'distance', 500, 150, 25, 1000, 0);

insert into pass_products (city_id, company_id, name, duration_days, price, modes) values
 ('00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000a001', 'Pass mensuel Ouesso', 30, 10000, '{bus,navette}'),
 ('00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000a001', 'Pass semaine Ouesso', 7, 3000, '{bus,navette}');

insert into lines (id, company_id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, status) values
 ('00000000-0000-0000-0000-00000000c010', '00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-00000000b001',
  '10', 'Port d’ATC – Mokéko', 'bus', '#3f9446', 10, 20, 'active'),
 ('00000000-0000-0000-0000-00000000c011', '00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-00000000b001',
  '11', 'Aéroport – Ketta', 'bus', '#274a72', 15, 30, 'active');

insert into line_stops (line_id, seq, stop_id, km, minutes)
select '00000000-0000-0000-0000-00000000c010', v.seq, s.id, v.km, v.mn from (values
  (0, 'ATC', 0, 0),
  (1, 'MAR', 0.7, 2),
  (2, 'HOP', 0.9, 3),
  (3, 'PAR', 1.8, 6),
  (4, 'GAR', 2.6, 9),
  (5, 'LYC', 3.7, 12),
  (6, 'PAK', 13.8, 28),
  (7, 'MOK', 16.7, 37)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b001';

insert into line_stops (line_id, seq, stop_id, km, minutes)
select '00000000-0000-0000-0000-00000000c011', v.seq, s.id, v.km, v.mn from (values
  (0, 'AER', 0, 0),
  (1, 'HOT', 0.3, 1),
  (2, 'CEG', 1.2, 4),
  (3, 'STA', 3.1, 9),
  (4, 'LYC', 5.0, 14),
  (5, 'PAK', 15.1, 30),
  (6, 'MOK', 18.05, 38),
  (7, 'KET', 28.5, 60)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b001';

insert into vehicles (company_id, city_id, mode, fleet_number, model, energy, capacity, battery_pct)
select '00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-00000000b001', 'bus',
       'RB-' || lpad(n::text, 3, '0'), 'Yutong E12 (à confirmer par appel d’offres)', 'electric', 80, 100
from generate_series(1, 19) n;

insert into vehicles (company_id, city_id, mode, fleet_number, model, energy, capacity) values
 ('00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-00000000b001', 'taxi', 'RT-001', 'Berline électrique', 'electric', 4),
 ('00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-00000000b001', 'taxi', 'RT-002', 'Berline électrique', 'electric', 4),
 ('00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-00000000b001', 'navette', 'RN-001', 'Catamaran électrique', 'electric', 40);
