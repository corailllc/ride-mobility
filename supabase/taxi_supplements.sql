-- =====================================================================
-- Taxi : péages et suppléments de référence (HYPOTHÈSES à valider, modifiables
-- dans la super console > Tarifs des villes et > Péages).
--  · Brazzaville : péage de la RN1 après Nganga-Lingolo (sortie vers Kinkala) 1 000 FCFA ;
--    supplément aéroport Maya-Maya 500 FCFA ; nuit (22 h – 6 h) +20 %.
--  · Pointe-Noire : supplément aéroport Agostinho-Neto 500 FCFA ; nuit +20 %.
--  · Abidjan : péage du pont Henri-Konan-Bédié (Riviera ↔ Marcory) 500 FCFA (XOF) ;
--    supplément aéroport FHB 1 000 FCFA ; nuit +20 %.
-- =====================================================================
insert into toll_points (city_id, name, lat, lng, radius_km, amount, note) values
 ('00000000-0000-0000-0000-00000000b002', 'Péage RN1 · Nganga-Lingolo (vers Kinkala)', -4.364, 15.168, 0.8, 1000, 'Hypothèse à vérifier'),
 ('00000000-0000-0000-0000-00000000b0a1', 'Pont Henri-Konan-Bédié (péage)', 5.3130, -3.9820, 0.7, 500, 'Hypothèse à vérifier')
on conflict (city_id, name) do update set lat = excluded.lat, lng = excluded.lng, amount = excluded.amount, radius_km = excluded.radius_km;
update fare_policies set airport_fee = 500, night_pct = 20 where mode = 'taxi' and company_id is null
  and city_id in ('00000000-0000-0000-0000-00000000b002', '00000000-0000-0000-0000-00000000b003');
update fare_policies set airport_fee = 1000, night_pct = 20 where mode = 'taxi' and company_id is null
  and city_id = '00000000-0000-0000-0000-00000000b0a1';
