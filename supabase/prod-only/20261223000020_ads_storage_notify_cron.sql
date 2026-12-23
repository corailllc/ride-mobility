-- Production uniquement : stockage public des créations publicitaires et envoi des notifications chaque minute
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ad-media', 'ad-media', true, 26214400, array['image/png','image/jpeg','image/webp','image/gif','video/mp4','video/webm'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists ad_media_write on storage.objects;
create policy ad_media_write on storage.objects for insert to authenticated
  with check (bucket_id = 'ad-media' and exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('super_admin', 'company_admin', 'dispatcher')));
