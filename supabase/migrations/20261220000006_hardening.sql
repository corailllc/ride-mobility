-- =====================================================================
-- Durcissement (recommandations du conseiller sécurité Supabase)
-- =====================================================================

-- 1. L'e-mail est copié dans profiles : la vue v_profiles ne lit plus
--    auth.users et applique la RLS de l'appelant.
alter table profiles add column if not exists email text;
update profiles p set email = u.email from auth.users u where u.id = p.id and p.email is null;

create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, role, full_name, phone, email)
  values (new.id, 'passenger',
          new.raw_user_meta_data ->> 'full_name',
          coalesce(new.phone, new.raw_user_meta_data ->> 'phone'),
          new.email)
  on conflict (id) do nothing;
  return new;
end $$;

drop view if exists v_profiles;
create view v_profiles with (security_invoker = true) as
select p.*, c.name as company_name
from profiles p left join companies c on c.id = p.company_id;

-- 2. Aucune fonction n'est appelable sans être connecté.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prosecdef
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
  end loop;
end $$;

-- 3. Les fonctions de déclencheur ne sont pas des points d'API.
revoke execute on function handle_new_user() from authenticated;
revoke execute on function handle_new_profile() from authenticated;
revoke execute on function protect_profile_role() from authenticated;
revoke execute on function link_city_creator() from authenticated;
revoke execute on function on_company_city_added() from authenticated;

-- 4. Les fonctions appelées par les apps restent ouvertes aux utilisateurs connectés
--    (chacune vérifie elle-même le rôle et la propriété des données).
grant execute on function my_role(), my_company(), is_super_admin(), is_staff_of(uuid), is_admin_of(uuid),
  operates_city(uuid), fare_policy_for(uuid, uuid, transport_mode),
  quote_fare(uuid, uuid, transport_mode, numeric, numeric),
  create_payment_intent(payment_purpose, uuid, uuid, uuid, uuid),
  validate_go_pass(text, uuid, uuid), start_assignment(uuid), end_assignment(uuid),
  report_position(uuid, double precision, double precision, int),
  request_ride(uuid, transport_mode, text, double precision, double precision, text, double precision, double precision),
  accept_ride(uuid, uuid), advance_ride(uuid, ride_status), cancel_my_ride(uuid),
  company_kpis(uuid, date), find_routes(uuid, uuid), apply_line_templates(uuid, uuid)
to authenticated;
