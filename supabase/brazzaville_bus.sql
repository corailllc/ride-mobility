-- =====================================================================
-- Brazzaville · réseau de bus de référence (8 lignes, maillé)
-- Deux pôles extrêmes : gare routière de Kintélé (nord) et gare routière
-- de Nganga-Lingolo, au péage de la RN1 (sud-ouest).
-- Positions des arrêts APPROXIMATIVES (à relever sur le terrain) ; distances =
-- vol d’oiseau × 1,3 ; temps = vitesse commerciale de la ligne. Les lignes sont
-- créées automatiquement pour toute compagnie de bus rattachée à Brazzaville.
-- =====================================================================
insert into stops (city_id, code, name, lat, lng, modes, is_hub, has_kiosk, kind) values
 ('00000000-0000-0000-0000-00000000b002', 'KIN', 'Gare routière de Kintélé', -4.148, 15.343, '{bus,taxi}', true, false, 'bus_station'),
 ('00000000-0000-0000-0000-00000000b002', 'KST', 'Kintélé · stade et centre de conférences', -4.159, 15.339, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'VIA', 'Viaduc Kintélé · tête sud', -4.19, 15.306, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'DJI', 'Djiri · mairie', -4.179, 15.314, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'MIK', 'Mikalou', -4.203, 15.298, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'TAL', 'Talangaï · marché', -4.218, 15.291, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'OUE', 'Ouenzé · marché', -4.237, 15.283, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'MOU', 'Moungali · rond-point', -4.256, 15.2715, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'MOK', 'Moukondo', -4.244, 15.253, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'STA', 'Stade Alphonse Massamba-Débat', -4.269, 15.265, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'UMN', 'Université Marien-Ngouabi', -4.274, 15.254, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'CHU', 'CHU de Brazzaville', -4.28, 15.26, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'BAC', 'Bacongo · marché Total', -4.287, 15.262, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'MAK', 'Makélékélé · marché', -4.299, 15.245, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'MFI', 'Mfilou · marché', -4.285, 15.225, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'MAD', 'Madibou · mairie', -4.328, 15.23, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'MAF', 'Mafouta', -4.323, 15.212, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'NGL', 'Gare routière de Nganga-Lingolo (péage)', -4.355, 15.18, '{bus,taxi}', true, false, 'bus_station')
on conflict (city_id, code) do update set name = excluded.name, lat = excluded.lat, lng = excluded.lng, is_hub = excluded.is_hub;
update stops set modes = (select array_agg(distinct m) from unnest(modes || '{bus}'::transport_mode[]) m) where city_id = '00000000-0000-0000-0000-00000000b002' and code in ('GCB','GRB','POT','PLA','MAY');
update cities set launch_modes = (select array_agg(distinct m) from unnest(launch_modes || '{bus}'::transport_mode[]) m) where id = '00000000-0000-0000-0000-00000000b002';
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c0201', '00000000-0000-0000-0000-00000000b002', '1', 'Kintélé – Nganga-Lingolo (ligne structurante, par le viaduc)', 'bus', '#3f9446', 6, 12, '05:00', '22:00', 42, 'Réseau Brazzaville · 41,5 km · ≈119 min · positions à confirmer')
on conflict (city_id, code) do update set name = excluded.name, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, fleet_needed = excluded.fleet_needed, source = excluded.source;
delete from line_template_stops where template_id = (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b002' and code = '1');
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select t.id, v.seq, s.id, v.km, v.mn from (values
  (0, 'KIN', 0.00, 0),
  (1, 'KST', 1.69, 5),
  (2, 'VIA', 8.23, 23),
  (3, 'TAL', 12.82, 36),
  (4, 'OUE', 15.79, 45),
  (5, 'MOU', 19.00, 54),
  (6, 'POT', 20.80, 60),
  (7, 'PLA', 22.53, 65),
  (8, 'BAC', 26.04, 75),
  (9, 'MAK', 29.04, 84),
  (10, 'MAF', 34.93, 100),
  (11, 'NGL', 41.46, 119)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b002'
join line_templates t on t.city_id = '00000000-0000-0000-0000-00000000b002' and t.code = '1';
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c0202', '00000000-0000-0000-0000-00000000b002', '2', 'Kintélé – Gare centrale (par Djiri, RN2)', 'bus', '#274a72', 10, 20, '05:00', '22:00', 17, 'Réseau Brazzaville · 22,0 km · ≈76 min · positions à confirmer')
on conflict (city_id, code) do update set name = excluded.name, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, fleet_needed = excluded.fleet_needed, source = excluded.source;
delete from line_template_stops where template_id = (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b002' and code = '2');
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select t.id, v.seq, s.id, v.km, v.mn from (values
  (0, 'KIN', 0.00, 0),
  (1, 'DJI', 6.13, 21),
  (2, 'MIK', 10.29, 35),
  (3, 'TAL', 12.69, 44),
  (4, 'GRB', 18.20, 63),
  (5, 'POT', 18.99, 66),
  (6, 'GCB', 22.04, 76)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b002'
join line_templates t on t.city_id = '00000000-0000-0000-0000-00000000b002' and t.code = '2';
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c0203', '00000000-0000-0000-0000-00000000b002', '3', 'Nganga-Lingolo – Talangaï (rocade ouest, par l’aéroport)', 'bus', '#c2571a', 10, 20, '05:00', '22:00', 19, 'Réseau Brazzaville · 28,6 km · ≈89 min · positions à confirmer')
on conflict (city_id, code) do update set name = excluded.name, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, fleet_needed = excluded.fleet_needed, source = excluded.source;
delete from line_template_stops where template_id = (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b002' and code = '3');
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select t.id, v.seq, s.id, v.km, v.mn from (values
  (0, 'NGL', 0.00, 0),
  (1, 'MAF', 6.53, 20),
  (2, 'MFI', 12.34, 38),
  (3, 'UMN', 16.81, 52),
  (4, 'MAY', 20.04, 62),
  (5, 'MOK', 21.15, 66),
  (6, 'OUE', 25.59, 80),
  (7, 'TAL', 28.57, 89)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b002'
join line_templates t on t.city_id = '00000000-0000-0000-0000-00000000b002' and t.code = '3';
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c0204', '00000000-0000-0000-0000-00000000b002', '4', 'Mfilou – Gare routière (transversale)', 'bus', '#7a4fa3', 10, 20, '05:00', '22:00', 10, 'Réseau Brazzaville · 10,8 km · ≈43 min · positions à confirmer')
on conflict (city_id, code) do update set name = excluded.name, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, fleet_needed = excluded.fleet_needed, source = excluded.source;
delete from line_template_stops where template_id = (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b002' and code = '4');
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select t.id, v.seq, s.id, v.km, v.mn from (values
  (0, 'MFI', 0.00, 0),
  (1, 'UMN', 4.47, 17),
  (2, 'STA', 6.22, 24),
  (3, 'PLA', 8.31, 33),
  (4, 'POT', 10.05, 40),
  (5, 'GRB', 10.84, 43)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b002'
join line_templates t on t.city_id = '00000000-0000-0000-0000-00000000b002' and t.code = '4';
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c0205', '00000000-0000-0000-0000-00000000b002', '5', 'Madibou – Gare centrale', 'bus', '#c99a1c', 12, 24, '05:00', '22:00', 10, 'Réseau Brazzaville · 14,4 km · ≈53 min · positions à confirmer')
on conflict (city_id, code) do update set name = excluded.name, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, fleet_needed = excluded.fleet_needed, source = excluded.source;
delete from line_template_stops where template_id = (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b002' and code = '5');
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select t.id, v.seq, s.id, v.km, v.mn from (values
  (0, 'MAD', 0.00, 0),
  (1, 'MAF', 2.69, 10),
  (2, 'MAK', 8.58, 31),
  (3, 'BAC', 11.58, 42),
  (4, 'CHU', 12.64, 47),
  (5, 'GCB', 14.40, 53)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b002'
join line_templates t on t.city_id = '00000000-0000-0000-0000-00000000b002' and t.code = '5';
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c0206', '00000000-0000-0000-0000-00000000b002', '6', 'Circulaire du centre', 'bus', '#d43d6a', 12, 20, '05:00', '22:00', 12, 'Réseau Brazzaville · 15,6 km · ≈67 min · positions à confirmer')
on conflict (city_id, code) do update set name = excluded.name, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, fleet_needed = excluded.fleet_needed, source = excluded.source;
delete from line_template_stops where template_id = (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b002' and code = '6');
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select t.id, v.seq, s.id, v.km, v.mn from (values
  (0, 'GCB', 0.00, 0),
  (1, 'PLA', 1.43, 6),
  (2, 'POT', 3.17, 14),
  (3, 'GRB', 3.96, 17),
  (4, 'MOU', 5.23, 23),
  (5, 'MAY', 7.97, 34),
  (6, 'UMN', 11.19, 48),
  (7, 'CHU', 12.42, 53),
  (8, 'BAC', 13.47, 58),
  (9, 'GCB', 15.56, 67)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b002'
join line_templates t on t.city_id = '00000000-0000-0000-0000-00000000b002' and t.code = '6';
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c0207', '00000000-0000-0000-0000-00000000b002', '7', 'Aéroport Maya-Maya – Gare centrale (express)', 'bus', '#2f9fc1', 15, 30, '05:00', '22:00', 4, 'Réseau Brazzaville · 7,7 km · ≈23 min · positions à confirmer')
on conflict (city_id, code) do update set name = excluded.name, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, fleet_needed = excluded.fleet_needed, source = excluded.source;
delete from line_template_stops where template_id = (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b002' and code = '7');
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select t.id, v.seq, s.id, v.km, v.mn from (values
  (0, 'MAY', 0.00, 0),
  (1, 'MOU', 2.74, 8),
  (2, 'POT', 4.53, 13),
  (3, 'PLA', 6.27, 19),
  (4, 'GCB', 7.70, 23)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b002'
join line_templates t on t.city_id = '00000000-0000-0000-0000-00000000b002' and t.code = '7';
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c0208', '00000000-0000-0000-0000-00000000b002', '8', 'Djiri – Plateau (par Ouenzé)', 'bus', '#5f7a2c', 10, 20, '05:00', '22:00', 15, 'Réseau Brazzaville · 16,9 km · ≈67 min · positions à confirmer')
on conflict (city_id, code) do update set name = excluded.name, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, fleet_needed = excluded.fleet_needed, source = excluded.source;
delete from line_template_stops where template_id = (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b002' and code = '8');
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select t.id, v.seq, s.id, v.km, v.mn from (values
  (0, 'DJI', 0.00, 0),
  (1, 'MIK', 4.17, 16),
  (2, 'TAL', 6.56, 26),
  (3, 'OUE', 9.54, 37),
  (4, 'MOU', 12.74, 50),
  (5, 'STA', 14.84, 58),
  (6, 'PLA', 16.94, 67)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b002'
join line_templates t on t.city_id = '00000000-0000-0000-0000-00000000b002' and t.code = '8';
insert into transfers (from_stop_id, to_stop_id, walk_minutes, note)
select a.id, b.id, w, n from (values
  ('GRB','POT',6,'Gare routière ↔ Poto-Poto'),
  ('POT','GRB',6,'Gare routière ↔ Poto-Poto'),
  ('PLA','GCB',9,'Plateau ↔ Gare centrale'),
  ('GCB','PLA',9,'Plateau ↔ Gare centrale'),
  ('KIN','KST',8,'Gare routière ↔ stade de Kintélé'),
  ('KST','KIN',8,'Gare routière ↔ stade de Kintélé')) v(f, t, w, n)
join stops a on a.code = v.f and a.city_id = '00000000-0000-0000-0000-00000000b002' join stops b on b.code = v.t and b.city_id = '00000000-0000-0000-0000-00000000b002'
on conflict (from_stop_id, to_stop_id) do nothing;
-- Compagnies de bus déjà présentes à Brazzaville : leurs lignes sont créées tout de suite
select apply_line_templates(cc.company_id, cc.city_id) from company_cities cc join companies co on co.id = cc.company_id
where cc.city_id = '00000000-0000-0000-0000-00000000b002' and (cardinality(co.modes) = 0 or 'bus' = any (co.modes));
