-- =====================================================================
-- Brazzaville · navette fluviale N1 : port du Beach → île Mbamou → île Feignan
-- → Kintélé → port de Maloukou (terminus). Positions APPROXIMATIVES des
-- débarcadères, à relever ; distance = vol d’oiseau × 1,2 ; 25 km/h + 3 min
-- d’accostage par escale. Maloukou : rive congolaise, au nord de Kintélé.
-- =====================================================================
insert into stops (city_id, code, name, lat, lng, modes, is_hub, has_kiosk, kind) values
 ('00000000-0000-0000-0000-00000000b002', 'BEA', 'Port de Brazzaville · le Beach', -4.27, 15.293, '{navette}', true, false, 'port'),
 ('00000000-0000-0000-0000-00000000b002', 'MBA', 'Île Mbamou · débarcadère', -4.224, 15.35, '{navette}', false, false, 'port'),
 ('00000000-0000-0000-0000-00000000b002', 'FEI', 'Île Feignan · débarcadère', -4.188, 15.356, '{navette}', false, false, 'port'),
 ('00000000-0000-0000-0000-00000000b002', 'KNP', 'Kintélé · embarcadère', -4.156, 15.36, '{navette}', true, false, 'port'),
 ('00000000-0000-0000-0000-00000000b002', 'MLK', 'Port de Maloukou (terminus)', -4.07, 15.53, '{navette}', true, false, 'port')
on conflict (city_id, code) do update set name = excluded.name, lat = excluded.lat, lng = excluded.lng, modes = excluded.modes, is_hub = excluded.is_hub, kind = excluded.kind;
update cities set launch_modes = (select array_agg(distinct m) from unnest(launch_modes || '{navette}'::transport_mode[]) m) where id = '00000000-0000-0000-0000-00000000b002';
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c0221', '00000000-0000-0000-0000-00000000b002', 'N1', 'Navette fluviale Beach – Maloukou (par Mbamou, Feignan, Kintélé)', 'navette', '#1f6fb2', 30, 60, '06:00', '18:30', 9, 'Navette fluviale · 44,3 km · ≈118 min · débarcadères à confirmer')
on conflict (city_id, code) do update set name = excluded.name, mode = excluded.mode, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, first_departure = excluded.first_departure, last_departure = excluded.last_departure, fleet_needed = excluded.fleet_needed, source = excluded.source;
delete from line_template_stops where template_id = (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b002' and code = 'N1');
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select t.id, v.seq, s.id, v.km, v.mn from (values
  (0, 'BEA', 0.00, 0),
  (1, 'MBA', 9.76, 26),
  (2, 'FEI', 14.63, 41),
  (3, 'KNP', 18.93, 54),
  (4, 'MLK', 44.30, 118)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b002'
join line_templates t on t.city_id = '00000000-0000-0000-0000-00000000b002' and t.code = 'N1';
insert into transfers (from_stop_id, to_stop_id, walk_minutes, note)
select a.id, b.id, w, n from (values
  ('BEA','PLA',10,'Port du Beach ↔ Plateau (bus 1, 4, 6, 7, 8)'),
  ('PLA','BEA',10,'Port du Beach ↔ Plateau (bus 1, 4, 6, 7, 8)'),
  ('KNP','KIN',10,'Embarcadère ↔ gare routière de Kintélé (bus 1, 2)'),
  ('KIN','KNP',10,'Embarcadère ↔ gare routière de Kintélé (bus 1, 2)')) v(f, t, w, n)
join stops a on a.code = v.f and a.city_id = '00000000-0000-0000-0000-00000000b002' join stops b on b.code = v.t and b.city_id = '00000000-0000-0000-0000-00000000b002'
on conflict (from_stop_id, to_stop_id) do nothing;
select apply_line_templates(cc.company_id, cc.city_id) from company_cities cc join companies co on co.id = cc.company_id
where cc.city_id = '00000000-0000-0000-0000-00000000b002' and (cardinality(co.modes) = 0 or 'navette' = any (co.modes));
-- Tarif de référence de la navette (hypothèse à valider) : 1 000 FCFA le trajet, sans correspondance gratuite
insert into fare_policies (city_id, mode, fare_type, base_amount, per_km, per_minute, min_amount, transfer_window_min)
select '00000000-0000-0000-0000-00000000b002', 'navette', 'flat', 1000, 0, 0, 0, 0
where not exists (select 1 from fare_policies where city_id = '00000000-0000-0000-0000-00000000b002' and mode = 'navette' and company_id is null);

-- Maloukou (« Maluku ») est sur la rive congolaise, au nord de Kintélé (zone économique spéciale)
update stops set name = 'Port de Maloukou (terminus)', modes = '{navette,bus}', lat = -4.07, lng = 15.53 where city_id = '00000000-0000-0000-0000-00000000b002' and code = 'MLK';
update line_templates set name = 'Navette fluviale Beach – Maloukou (par Mbamou, Feignan, Kintélé)' where city_id = '00000000-0000-0000-0000-00000000b002' and code = 'N1';
update lines set name = 'Navette fluviale Beach – Maloukou (par Mbamou, Feignan, Kintélé)' where city_id = '00000000-0000-0000-0000-00000000b002' and code = 'N1' and template_id is not null;

-- Ligne 20 : port de Maloukou → Mandjélé → RN2 → marché de Kintélé (positions APPROXIMATIVES)
insert into stops (city_id, code, name, lat, lng, modes, is_hub, has_kiosk, kind) values
 ('00000000-0000-0000-0000-00000000b002', 'MDJ', 'Mandjélé', -4.105, 15.43, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'KMA', 'Marché de Kintélé', -4.146, 15.346, '{bus,taxi}', true, false, 'poi')
on conflict (city_id, code) do update set name = excluded.name, lat = excluded.lat, lng = excluded.lng, modes = excluded.modes, is_hub = excluded.is_hub;
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c0220', '00000000-0000-0000-0000-00000000b002', '20', 'Port de Maloukou – Marché de Kintélé (par Mandjélé, RN2)', 'bus', '#8a5a2b', 20, 40, '05:30', '20:30', 7, 'Réseau Brazzaville nord · 28,8 km · ≈60 min · positions à confirmer')
on conflict (city_id, code) do update set name = excluded.name, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, fleet_needed = excluded.fleet_needed, source = excluded.source;
delete from line_template_stops where template_id = (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b002' and code = '20');
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select t.id, v.seq, s.id, v.km, v.mn from (values
  (0, 'MLK', 0.00, 0), (1, 'MDJ', 15.28, 32), (2, 'KMA', 28.76, 60)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b002'
join line_templates t on t.city_id = '00000000-0000-0000-0000-00000000b002' and t.code = '20';
insert into transfers (from_stop_id, to_stop_id, walk_minutes, note)
select a.id, b.id, w, n from (values
  ('KMA','KIN',5,'Marché ↔ gare routière de Kintélé (bus 1, 2)'),
  ('KIN','KMA',5,'Marché ↔ gare routière de Kintélé (bus 1, 2)')) v(f, t, w, n)
join stops a on a.code = v.f and a.city_id = '00000000-0000-0000-0000-00000000b002' join stops b on b.code = v.t and b.city_id = '00000000-0000-0000-0000-00000000b002'
on conflict (from_stop_id, to_stop_id) do nothing;
select apply_line_templates(cc.company_id, cc.city_id) as lignes_creees from company_cities cc join companies co on co.id = cc.company_id
where cc.city_id = '00000000-0000-0000-0000-00000000b002' and (cardinality(co.modes) = 0 or 'bus' = any (co.modes));

-- Ligne 21 : CHU → rue Mbochi → Ouenzé → croisement avenue de la Tsiémé → Texaco (et retour). Positions APPROXIMATIVES.
insert into stops (city_id, code, name, lat, lng, modes, is_hub, has_kiosk, kind) values
 ('00000000-0000-0000-0000-00000000b002', 'MBO', 'Rue Mbochi', -4.257, 15.279, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'TSI', 'Croisement avenue de la Tsiémé', -4.229, 15.288, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'TXC', 'Texaco (la Tsiémé)', -4.222, 15.293, '{bus,taxi}', true, false, 'poi')
on conflict (city_id, code) do update set name = excluded.name, lat = excluded.lat, lng = excluded.lng, is_hub = excluded.is_hub;
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c0222', '00000000-0000-0000-0000-00000000b002', '21', 'CHU – Texaco (par rue Mbochi, Ouenzé, avenue de la Tsiémé)', 'bus', '#0f8a83', 10, 20, '05:00', '22:00', 9, 'Réseau Brazzaville · 9,9 km · ≈39 min · positions à confirmer')
on conflict (city_id, code) do update set name = excluded.name, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, fleet_needed = excluded.fleet_needed, source = excluded.source;
delete from line_template_stops where template_id = (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b002' and code = '21');
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select t.id, v.seq, s.id, v.km, v.mn from (values (0, 'CHU', 0.00, 0), (1, 'MBO', 4.31, 17), (2, 'OUE', 7.26, 28), (3, 'TSI', 8.62, 34), (4, 'TXC', 9.86, 39)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b002'
join line_templates t on t.city_id = '00000000-0000-0000-0000-00000000b002' and t.code = '21';
select apply_line_templates(cc.company_id, cc.city_id) as lignes_creees from company_cities cc join companies co on co.id = cc.company_id
where cc.city_id = '00000000-0000-0000-0000-00000000b002' and (cardinality(co.modes) = 0 or 'bus' = any (co.modes));
