-- Compare the gateway digest explicitly in both storage policies.
-- The referenced access row still runs its own RLS under the calling role.
begin;

alter policy lab_backup_gateway on public.kim_flora_lab_backups
using (
  encode(sha256(convert_to(coalesce(
    current_setting('request.headers', true)::jsonb ->> 'x-lab-gateway', ''
  ), 'UTF8')), 'hex') =
    (select gateway_digest from public.kim_flora_lab_access where id = 1)
)
with check (
  encode(sha256(convert_to(coalesce(
    current_setting('request.headers', true)::jsonb ->> 'x-lab-gateway', ''
  ), 'UTF8')), 'hex') =
    (select gateway_digest from public.kim_flora_lab_access where id = 1)
);

alter policy lab_content_gateway on public.kim_flora_lab_content
using (
  encode(sha256(convert_to(coalesce(
    current_setting('request.headers', true)::jsonb ->> 'x-lab-gateway', ''
  ), 'UTF8')), 'hex') =
    (select gateway_digest from public.kim_flora_lab_access where id = 1)
)
with check (
  encode(sha256(convert_to(coalesce(
    current_setting('request.headers', true)::jsonb ->> 'x-lab-gateway', ''
  ), 'UTF8')), 'hex') =
    (select gateway_digest from public.kim_flora_lab_access where id = 1)
);

commit;
