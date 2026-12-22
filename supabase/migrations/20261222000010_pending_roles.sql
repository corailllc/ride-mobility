-- Rôles réservés à une adresse e-mail : appliqués automatiquement à la création du compte
create table if not exists pending_roles (
  email      text primary key,
  role       app_role not null,
  company_id uuid references companies(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table pending_roles enable row level security;
create policy pending_roles_super on pending_roles for all using (is_super_admin()) with check (is_super_admin());

create or replace function apply_pending_role() returns trigger
language plpgsql security definer set search_path = public as $$
declare pr pending_roles;
begin
  select * into pr from pending_roles where lower(email) = lower(new.email);
  if pr.email is not null then
    update profiles set role = pr.role, company_id = coalesce(pr.company_id, company_id) where id = new.id;
    delete from pending_roles where email = pr.email;
  end if;
  return new;
end $$;
revoke execute on function apply_pending_role() from public, anon, authenticated;
drop trigger if exists profiles_pending_role on profiles;
create trigger profiles_pending_role after insert on profiles for each row execute function apply_pending_role();
