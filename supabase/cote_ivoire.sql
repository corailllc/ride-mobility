-- =====================================================================
-- Côte d'Ivoire : compte « Ride Mobility CI » relié au marchand Corail Pay
-- de démonstration (demo.corail-pay.com) : compte CI 991 08 7156,
-- services VTC-ABJ (taxi VTC) et MOTO-ABJ (moto-taxi), véhicule AB-3318-CI.
-- Tarifs, TVA et positions = HYPOTHÈSES à valider.
-- =====================================================================
insert into countries (id, iso_code, name, currency_code, timezone, phone_prefix, vat_rate) values
 ('00000000-0000-0000-0000-0000000000ce', 'CI', 'Côte d’Ivoire', 'XOF', 'Africa/Abidjan', '+225', 18)
on conflict (iso_code) do nothing;

insert into cities (id, country_id, name, lat, lng, status, launch_modes, launch_note) values
 ('00000000-0000-0000-0000-00000000b0a1', '00000000-0000-0000-0000-0000000000ce', 'Abidjan', 5.3364, -4.0267, 'active', '{taxi,scooter}',
  'Lancement VTC (VTC-ABJ) et moto-taxi (MOTO-ABJ), paiement Corail Pay')
on conflict (country_id, name) do nothing;

insert into stops (city_id, code, name, lat, lng, modes, is_hub, kind) values
 ('00000000-0000-0000-0000-00000000b0a1', 'ABJ-PLT', 'Plateau · centre des affaires', 5.3197, -4.0167, '{taxi,scooter}', true, 'poi'),
 ('00000000-0000-0000-0000-00000000b0a1', 'ABJ-COC', 'Cocody · Riviera', 5.3476, -3.9870, '{taxi,scooter}', true, 'poi'),
 ('00000000-0000-0000-0000-00000000b0a1', 'ABJ-TRE', 'Treichville · gare', 5.2950, -4.0080, '{taxi,scooter,bus}', true, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'ABJ-AER', 'Aéroport Félix-Houphouët-Boigny', 5.2614, -3.9263, '{taxi}', true, 'airport')
on conflict (city_id, code) do nothing;

insert into fare_policies (city_id, mode, fare_type, base_amount, per_km, per_minute, min_amount, transfer_window_min) values
 ('00000000-0000-0000-0000-00000000b0a1', 'taxi',    'distance', 500, 200, 30, 1500, 0),
 ('00000000-0000-0000-0000-00000000b0a1', 'scooter', 'distance', 200, 100, 10, 500, 0)
on conflict do nothing;

insert into companies (id, country_id, name, contact_email, modes, call_prefix) values
 ('00000000-0000-0000-0000-00000000a0e1', '00000000-0000-0000-0000-0000000000ce', 'Ride Mobility CI',
  'ride-ci@demo.corail-pay.com', '{taxi,scooter}', 'CI')
on conflict (country_id, name) do nothing;
insert into company_cities values ('00000000-0000-0000-0000-00000000a0e1', '00000000-0000-0000-0000-00000000b0a1') on conflict do nothing;
insert into corail_pay_accounts (company_id, merchant_id, environment, enabled) values
 ('00000000-0000-0000-0000-00000000a0e1', 'CI 991 08 7156', 'sandbox', true)
on conflict (company_id) do update set merchant_id = excluded.merchant_id, enabled = true;

insert into vehicles (company_id, city_id, mode, fleet_number, plate, model, capacity)
select '00000000-0000-0000-0000-00000000a0e1', '00000000-0000-0000-0000-00000000b0a1', 'taxi', 'VTC-001', 'AB-3318-CI', 'VTC (service VTC-ABJ)', 4
where not exists (select 1 from vehicles where plate = 'AB-3318-CI');
