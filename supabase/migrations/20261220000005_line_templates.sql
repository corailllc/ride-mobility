-- =====================================================================
-- Tracés de référence par ville (préparés par Corail LLC)
-- Les lignes d'une ville sont prêtes avant qu'une compagnie existe :
-- dès qu'une compagnie est rattachée à la ville, ses lignes sont créées
-- automatiquement à partir de ces tracés.
-- =====================================================================

-- Modes ouverts au lancement dans chaque ville (ex. Ouesso : bus et taxi)
alter table cities add column launch_modes transport_mode[] not null default '{}';
alter table cities add column launch_note text;

create table line_templates (
  id                    uuid primary key default gen_random_uuid(),
  city_id               uuid not null references cities(id) on delete cascade,
  code                  text not null,
  name                  text not null,
  mode                  transport_mode not null,
  color                 text not null default '#3f9446',
  headway_peak_min      int not null default 10,
  headway_offpeak_min   int not null default 20,
  first_departure       time not null default '05:30',
  last_departure        time not null default '21:30',
  fleet_needed          int,
  source                text,
  status                record_status not null default 'active',
  unique (city_id, code)
);

create table line_template_stops (
  template_id  uuid not null references line_templates(id) on delete cascade,
  seq          int not null check (seq >= 0),
  stop_id      uuid not null references stops(id),
  km           numeric(7,2) not null default 0,
  minutes      int not null default 0,
  primary key (template_id, seq)
);

alter table lines add column template_id uuid references line_templates(id) on delete set null;

alter table line_templates enable row level security;
alter table line_template_stops enable row level security;
create policy tpl_read on line_templates for select using (true);
create policy tpl_write on line_templates for all using (is_super_admin()) with check (is_super_admin());
create policy tpls_read on line_template_stops for select using (true);
create policy tpls_write on line_template_stops for all using (is_super_admin()) with check (is_super_admin());

-- Crée pour une compagnie les lignes d'une ville à partir des tracés de référence.
-- Seules les lignes des modes que la compagnie exploite sont créées ; une ligne
-- déjà présente (même indice) n'est pas dupliquée. Renvoie le nombre de lignes créées.
create or replace function apply_line_templates(p_company uuid, p_city uuid) returns int
language plpgsql security definer set search_path = public as $$
declare t line_templates; v_line uuid; n int := 0; v_modes transport_mode[];
begin
  if auth.uid() is not null and not is_admin_of(p_company) then
    raise exception 'Accès refusé';
  end if;
  if not exists (select 1 from company_cities where company_id = p_company and city_id = p_city) then
    raise exception 'La compagnie n’exploite pas cette ville';
  end if;
  select modes into v_modes from companies where id = p_company;
  for t in select * from line_templates
           where city_id = p_city and status = 'active'
             and (cardinality(v_modes) = 0 or mode = any (v_modes))
           order by code
  loop
    if exists (select 1 from lines where company_id = p_company and city_id = p_city and code = t.code) then
      continue;
    end if;
    insert into lines (company_id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min,
                       first_departure, last_departure, status, template_id)
    values (p_company, p_city, t.code, t.name, t.mode, t.color, t.headway_peak_min, t.headway_offpeak_min,
            t.first_departure, t.last_departure, 'active', t.id)
    returning id into v_line;
    insert into line_stops (line_id, seq, stop_id, km, minutes)
    select v_line, seq, stop_id, km, minutes from line_template_stops where template_id = t.id;
    n := n + 1;
  end loop;
  if n > 0 then
    insert into audit_log (action, entity, entity_id, detail)
    values ('lines_from_templates', 'companies', p_company, jsonb_build_object('city_id', p_city, 'lines', n));
  end if;
  return n;
end $$;

-- Rattacher une compagnie à une ville lui donne aussitôt les lignes prêtes
create or replace function on_company_city_added() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform apply_line_templates(new.company_id, new.city_id);
  return new;
end $$;

create trigger company_cities_apply_templates
  after insert on company_cities for each row execute function on_company_city_added();

create or replace view v_cities with (security_invoker = true) as
select ci.id, ci.country_id, ci.name, ci.lat, ci.lng, ci.status, ci.created_by_company, ci.created_at,
       co.name as country_name, co.currency_code, cr.name as created_by_name,
       (select count(*) from stops s where s.city_id = ci.id) as stops_count,
       (select count(*) from lines l where l.city_id = ci.id) as lines_count,
       ci.launch_modes, ci.launch_note,
       (select count(*) from line_templates t where t.city_id = ci.id and t.status = 'active') as templates_count,
       (select count(*) from company_cities cc where cc.city_id = ci.id) as operators_count
from cities ci join countries co on co.id = ci.country_id
left join companies cr on cr.id = ci.created_by_company;

create view v_line_templates with (security_invoker = true) as
select t.*, ci.name as city_name,
       (select count(*) from line_template_stops s where s.template_id = t.id) as stops_count,
       (select max(km) from line_template_stops s where s.template_id = t.id) as length_km,
       (select max(minutes) from line_template_stops s where s.template_id = t.id) as duration_min
from line_templates t join cities ci on ci.id = t.city_id;

create view v_line_template_stops with (security_invoker = true) as
select ts.*, s.code as stop_code, s.name as stop_name, s.lat, s.lng, s.is_hub, t.color, t.code as line_code
from line_template_stops ts join stops s on s.id = ts.stop_id join line_templates t on t.id = ts.template_id;
