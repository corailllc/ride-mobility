-- Production uniquement : pièces justificatives privées (permis, pièce d'identité, carte grise,
-- assurance, photos d'accident) et envoi quotidien des alertes d'assurance et d'échéances.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('driver-docs', 'driver-docs', false, 8388608, array['image/png','image/jpeg','image/webp','image/heic','application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

do $$ begin
  -- chacun dépose ses pièces dans son propre dossier (identifiant du compte)
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'driver_docs_insert') then
    create policy driver_docs_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'driver-docs' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;
  -- lecture : le titulaire, et le personnel de la compagnie concernée (candidature, chauffeur, propriétaire de ses véhicules)
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'driver_docs_read') then
    create policy driver_docs_read on storage.objects for select to authenticated
      using (bucket_id = 'driver-docs' and (
        (storage.foldername(name))[1] = auth.uid()::text
        or public.is_super_admin()
        or exists (select 1 from public.driver_applications a where a.user_id::text = (storage.foldername(name))[1] and public.is_staff_of(a.company_id))
        or exists (select 1 from public.drivers d where d.id::text = (storage.foldername(name))[1] and public.is_staff_of(d.company_id))
        or exists (select 1 from public.vehicles v where v.owner_id::text = (storage.foldername(name))[1] and public.is_staff_of(v.company_id))));
  end if;
end $$;

select cron.schedule('ride-alertes-conformite', '15 6 * * *', $c$ select public.compliance_notify() $c$);
