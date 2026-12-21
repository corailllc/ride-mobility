-- =====================================================================
-- Brazzaville · navette fluviale N1 : port du Beach → île Mbamou → île Feignan
-- → Kintélé → port de Maluku (terminus). Positions APPROXIMATIVES des
-- débarcadères, à relever ; distance = vol d’oiseau × 1,2 ; 25 km/h + 3 min
-- d’accostage par escale. Maluku : escale hors du Congo-Brazzaville,
-- formalités de frontière à prévoir.
-- =====================================================================
insert into stops (city_id, code, name, lat, lng, modes, is_hub, has_kiosk, kind) values
 ('00000000-0000-0000-0000-00000000b002', 'BEA', 'Port de Brazzaville · le Beach', -4.27, 15.293, '{navette}', true, false, 'port'),
 ('00000000-0000-0000-0000-00000000b002', 'MBA', 'Île Mbamou · débarcadère', -4.224, 15.35, '{navette}', false, false, 'port'),
 ('00000000-0000-0000-0000-00000000b002', 'FEI', 'Île Feignan · débarcadère', -4.188, 15.356, '{navette}', false, false, 'port'),
 ('00000000-0000-0000-0000-00000000b002', 'KNP', 'Kintélé · embarcadère', -4.156, 15.36, '{navette}', true, false, 'port'),
 ('00000000-0000-0000-0000-00000000b002', 'MLK', 'Port de Maluku (terminus)', -4.07, 15.53, '{navette}', true, false, 'port')
on conflict (city_id, code) do update set name = excluded.name, lat = excluded.lat, lng = excluded.lng, modes = excluded.modes, is_hub = excluded.is_hub, kind = excluded.kind;
update cities set launch_modes = (select array_agg(distinct m) from unnest(launch_modes || '{navette}'::transport_mode[]) m) where id = '00000000-0000-0000-0000-00000000b002';
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c0221', '00000000-0000-0000-0000-00000000b002', 'N1', 'Navette fluviale Beach – Maluku (par Mbamou, Feignan, Kintélé)', 'navette', '#1f6fb2', 30, 60, '06:00', '18:30', 9, 'Navette fluviale · 44,3 km · ≈118 min · débarcadères à confirmer')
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
