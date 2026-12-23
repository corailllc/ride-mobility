-- Audit sécurité (22/12/2026)
-- 1. set_flight_status : seul le service de suivi des vols (clé serveur), la régulation,
--    les administrateurs ou le chauffeur de la course peuvent changer l'état d'un vol.
--    Avant : un appel anonyme (sans compte) passait le contrôle.
create or replace function set_flight_status(p_ride uuid, p_status text, p_eta timestamptz default null) returns ride_requests
language plpgsql security definer set search_path = public as $$
declare r ride_requests; v_notice text; v_service boolean := coalesce(auth.role(), '') = 'service_role';
begin
  if p_status not in ('scheduled', 'en_route', 'landed', 'delayed', 'cancelled', 'unknown') then raise exception 'Statut de vol inconnu'; end if;
  select * into r from ride_requests where id = p_ride;
  if r.id is null or r.flight_number is null then raise exception 'Course sans numéro de vol'; end if;
  if not v_service and (auth.uid() is null or not coalesce(is_super_admin() or r.driver_id is not distinct from auth.uid() and r.driver_id is not null
      or (r.company_id is not null and is_admin_of(r.company_id)), false)) then
    raise exception 'Accès refusé';
  end if;
  v_notice := case p_status
    when 'landed' then 'Vol ' || r.flight_number || ' atterri' || coalesce(' à ' || to_char(coalesce(p_eta, now()), 'HH24:MI'), '') || ' : le client sort d’ici 15 à 25 min, rendez-vous au point de prise en charge.'
    when 'delayed' then 'Vol ' || r.flight_number || ' retardé' || coalesce(', arrivée prévue ' || to_char(p_eta, 'HH24:MI'), '') || ' : départ décalé.'
    when 'cancelled' then 'Vol ' || r.flight_number || ' annulé : contactez le client avant de partir.'
    when 'en_route' then 'Vol ' || r.flight_number || ' en vol' || coalesce(', arrivée prévue ' || to_char(p_eta, 'HH24:MI'), '') || '.'
    else null end;
  update ride_requests set flight_status = p_status, flight_eta = coalesce(p_eta, flight_eta, case when p_status = 'landed' then now() end),
         flight_updated_at = now(), driver_notice = coalesce(v_notice, driver_notice)
  where id = p_ride returning * into r;
  return r;
end $$;
revoke execute on function set_flight_status(uuid, text, timestamptz) from public, anon;
grant execute on function set_flight_status(uuid, text, timestamptz) to authenticated, service_role;

-- 2. Fonctions réservées aux comptes connectés : pas d'appel anonyme
revoke execute on function request_ride(uuid, transport_mode, text, double precision, double precision, text, double precision, double precision, numeric, numeric, timestamptz, text) from public, anon;
grant execute on function request_ride(uuid, transport_mode, text, double precision, double precision, text, double precision, double precision, numeric, numeric, timestamptz, text) to authenticated;

-- 3. Chemin de recherche figé pour les fonctions de calcul
alter function money_round(numeric, text) set search_path = public;
alter function km_point_segment(double precision, double precision, double precision, double precision, double precision, double precision) set search_path = public;

-- 4. Rôle et compagnie d'un profil : un administrateur ne pouvait pas changer un rôle, mais
--    pouvait détacher un chauffeur de toute compagnie (comparaison avec NULL). Comparaison stricte.
create or replace function protect_profile_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.role is distinct from old.role or new.company_id is distinct from old.company_id)
     and auth.uid() is not null
     and not is_super_admin()
     and not coalesce(is_admin_of(old.company_id) and new.company_id is not distinct from old.company_id and new.company_id is not null
              and new.role in ('dispatcher', 'driver') and old.role in ('dispatcher', 'driver'), false)
  then
    raise exception 'Changement de rôle ou de compagnie non autorisé';
  end if;
  return new;
end $$;
