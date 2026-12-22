-- Outils de maintenance du réseau de référence : insérer un arrêt dans un tracé, recalculer
-- distances et temps, et répercuter les tracés sur les lignes des compagnies.

-- Recalcule km et minutes d'un tracé à partir des positions (vitesse commerciale de la ligne,
-- déduite de l'ancien temps total ; 30 s d'arrêt par station)
create or replace function recompute_template(p_template uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_speed numeric; r record; v_km numeric := 0; v_prev record; v_first boolean := true; i int := 0;
begin
  select case when max(km) > 0 and max(minutes) > 0 then max(km) / ((max(minutes) - 0.5 * (count(*) - 1)) / 60.0) end
    into v_speed from line_template_stops where template_id = p_template;
  v_speed := coalesce(nullif(v_speed, 0), 16);
  for r in select ts.seq, s.lat, s.lng from line_template_stops ts join stops s on s.id = ts.stop_id
           where ts.template_id = p_template order by ts.seq loop
    if not v_first then v_km := v_km + km_between(v_prev.lat, v_prev.lng, r.lat, r.lng); end if;
    update line_template_stops set km = v_km, minutes = round(v_km / v_speed * 60 + i * 0.5)
     where template_id = p_template and seq = r.seq;
    v_prev := r; v_first := false; i := i + 1;
  end loop;
end $$;

-- Insère un arrêt après un autre dans un tracé (sans doublon), puis recalcule
create or replace function template_insert_stop(p_city uuid, p_line text, p_after text, p_stop text)
returns void language plpgsql security definer set search_path = public as $$
declare t uuid; a int; s uuid;
begin
  select id into t from line_templates where city_id = p_city and code = p_line;
  select id into s from stops where city_id = p_city and code = p_stop;
  if t is null or s is null then raise exception 'Ligne % ou arrêt % introuvable', p_line, p_stop; end if;
  if exists (select 1 from line_template_stops where template_id = t and stop_id = s) then return; end if;
  if p_after = '^' then a := -1;   -- '^' : nouveau terminus de départ
  else
    select ts.seq into a from line_template_stops ts join stops x on x.id = ts.stop_id
     where ts.template_id = t and x.code = p_after order by ts.seq limit 1;
    if a is null then raise exception 'Arrêt % absent de la ligne %', p_after, p_line; end if;
  end if;
  update line_template_stops set seq = seq + 1000 where template_id = t and seq > a;   -- libère la place
  update line_template_stops set seq = seq - 999 where template_id = t and seq >= 1000; -- décale de +1
  insert into line_template_stops (template_id, seq, stop_id) values (t, a + 1, s);
  perform recompute_template(t);
end $$;

-- Répercute les tracés de référence sur les lignes déjà créées des compagnies
create or replace function resync_lines_from_templates(p_city uuid) returns int
language plpgsql security definer set search_path = public as $$
declare n int := 0; l record;
begin
  for l in select id, template_id from lines where city_id = p_city and template_id is not null loop
    delete from line_stops where line_id = l.id;
    insert into line_stops (line_id, seq, stop_id, km, minutes)
      select l.id, seq, stop_id, km, minutes from line_template_stops where template_id = l.template_id;
    update lines li set name = t.name, color = t.color from line_templates t where li.id = l.id and t.id = l.template_id;
    n := n + 1;
  end loop;
  return n;
end $$;

revoke execute on function recompute_template(uuid) from public, anon, authenticated;
revoke execute on function template_insert_stop(uuid, text, text, text) from public, anon, authenticated;
revoke execute on function resync_lines_from_templates(uuid) from public, anon, authenticated;
