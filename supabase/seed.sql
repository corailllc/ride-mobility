-- =====================================================================
-- Données de référence (production) : Congo et ville pilote Ouesso
-- Aucune compagnie n'est créée ici : les lignes 10 et 11 sont des tracés
-- de référence, créés automatiquement pour la compagnie dès qu'elle est
-- rattachée à Ouesso (super console › Compagnies › Villes exploitées).
-- Lancement à Ouesso : bus et taxi. Navette fluviale et tram : plus tard.
-- Tarifs = HYPOTHÈSES de marché à valider (XAF) :
--   bus 150 XAF le billet (franchise 90 min) ;
--   taxi 500 XAF + 150 XAF/km + 25 XAF/min, minimum 1 000 XAF ;
--   pass semaine 3 000 XAF, pass mensuel 10 000 XAF (bus).
-- Arrêts et tracés : OpenStreetMap (© contributeurs OSM, ODbL) ;
-- position de Ketta à confirmer sur le terrain.
-- =====================================================================
insert into countries (id, iso_code, name, currency_code, timezone, phone_prefix) values
 ('00000000-0000-0000-0000-0000000000c9', 'CG', 'République du Congo', 'XAF', 'Africa/Brazzaville', '+242')
on conflict (iso_code) do nothing;

insert into cities (id, country_id, name, lat, lng, status, launch_modes, launch_note) values
 ('00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-0000000000c9', 'Ouesso', 1.6136, 16.0517, 'active', '{bus,taxi}',
  'Ville pilote : lancement prioritaire du bus (lignes 10 et 11) et du taxi'),
 ('00000000-0000-0000-0000-00000000b002', '00000000-0000-0000-0000-0000000000c9', 'Brazzaville', -4.2634, 15.2429, 'draft', '{}',
  'Étude des lignes en cours (standards RATP / IDFM)'),
 ('00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-0000000000c9', 'Pointe-Noire', -4.7692, 11.8664, 'draft', '{}',
  'Étude des lignes en cours')
on conflict (country_id, name) do nothing;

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
 ('00000000-0000-0000-0000-00000000b001', 'KET', 'Ketta (terminus, position à confirmer)', 1.5404, 15.9338, '{bus}', false, false)
on conflict (city_id, code) do nothing;

insert into transfers (from_stop_id, to_stop_id, walk_minutes, note)
select a.id, b.id, w, n from (values
  ('ATC', 'EMB', 2, 'Bus L10 ↔ embarcadère (navette fluviale, phase 2)'),
  ('EMB', 'ATC', 2, 'Embarcadère ↔ bus L10'),
  ('GAR', 'CEG', 4, 'L10 ↔ L11 au centre-ville'),
  ('CEG', 'GAR', 4, 'L11 ↔ L10 au centre-ville')) v(f, t, w, n)
join stops a on a.code = v.f and a.city_id = '00000000-0000-0000-0000-00000000b001' join stops b on b.code = v.t and b.city_id = '00000000-0000-0000-0000-00000000b001'
on conflict do nothing;

insert into fare_policies (city_id, mode, fare_type, base_amount, per_km, per_minute, min_amount, transfer_window_min) values
 ('00000000-0000-0000-0000-00000000b001', 'bus',  'flat',     150, 0,   0,  0,    90),
 ('00000000-0000-0000-0000-00000000b001', 'taxi', 'distance', 500, 150, 25, 1000, 0)
on conflict do nothing;

insert into pass_products (city_id, name, duration_days, price, modes)
select '00000000-0000-0000-0000-00000000b001', v.n, v.d, v.p, '{bus}'
from (values ('Pass semaine Ouesso', 7, 3000), ('Pass mensuel Ouesso', 30, 10000)) v(n, d, p)
where not exists (select 1 from pass_products x where x.city_id = '00000000-0000-0000-0000-00000000b001' and x.name = v.n);

insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, fleet_needed, source) values
 ('00000000-0000-0000-0000-00000000c010', '00000000-0000-0000-0000-00000000b001', '10', 'Port d’ATC – Mokéko', 'bus', '#3f9446', 10, 20, 9,
  'Tracé OSM sur la RN2 · 16,7 km · ≈37 min'),
 ('00000000-0000-0000-0000-00000000c011', '00000000-0000-0000-0000-00000000b001', '11', 'Aéroport – Ketta', 'bus', '#274a72', 15, 30, 10,
  'Tracé OSM sur la RN2 · 28,5 km · ≈60 min')
on conflict (city_id, code) do nothing;

insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select '00000000-0000-0000-0000-00000000c010', v.seq, s.id, v.km, v.mn from (values
  (0, 'ATC', 0, 0),
  (1, 'MAR', 0.7, 2),
  (2, 'HOP', 0.9, 3),
  (3, 'PAR', 1.8, 6),
  (4, 'GAR', 2.6, 9),
  (5, 'LYC', 3.7, 12),
  (6, 'PAK', 13.8, 28),
  (7, 'MOK', 16.7, 37)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b001'
on conflict do nothing;

insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select '00000000-0000-0000-0000-00000000c011', v.seq, s.id, v.km, v.mn from (values
  (0, 'AER', 0, 0),
  (1, 'HOT', 0.3, 1),
  (2, 'CEG', 1.2, 4),
  (3, 'STA', 3.1, 9),
  (4, 'LYC', 5.0, 14),
  (5, 'PAK', 15.1, 30),
  (6, 'MOK', 18.05, 38),
  (7, 'KET', 28.5, 60)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b001'
on conflict do nothing;
