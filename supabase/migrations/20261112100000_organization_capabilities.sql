-- Optional capabilities only. Existing modules are never entered in this registry.
create table public.organization_capability_registry (
  key text primary key check (key ~ '^[a-z][a-z0-9_]{0,79}$'),
  default_enabled boolean not null default false
);
create table public.organization_capability_overrides (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  capability_key text not null references public.organization_capability_registry(key),
  enabled boolean not null,
  primary key (organization_id, capability_key)
);
-- Keep the audit even after organization deletion; no clinical content.
create table public.organization_capability_audit (
  id bigint generated always as identity primary key,
  organization_id uuid not null,
  administrator_id uuid not null,
  capability_key text not null,
  old_enabled boolean not null,
  new_enabled boolean not null,
  changed_at timestamptz not null default now()
);
alter table public.organization_capability_registry enable row level security;
alter table public.organization_capability_overrides enable row level security;
alter table public.organization_capability_audit enable row level security;
revoke all on public.organization_capability_registry, public.organization_capability_overrides, public.organization_capability_audit from anon, authenticated;
grant select on public.organization_capability_registry, public.organization_capability_overrides, public.organization_capability_audit to authenticated;
create policy capability_registry_read on public.organization_capability_registry for select to authenticated using (true);
create policy capability_override_read on public.organization_capability_overrides for select to authenticated using (
  exists (select 1 from public.profiles where id = auth.uid() and is_admin = true)
  or exists (select 1 from public.organization_memberships m where m.user_id = auth.uid()
    and m.organization_id = organization_capability_overrides.organization_id and m.status = 'approved')
);
create policy capability_audit_read on public.organization_capability_audit for select to authenticated using (
  exists (select 1 from public.profiles where id = auth.uid() and is_admin = true)
);
create function public.set_organization_capabilities(p_organization_id uuid, p_overrides jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  actor uuid := auth.uid();
  entry record;
  previous boolean;
  requested boolean;
begin
  if actor is null or not exists (select 1 from public.profiles where id = actor and is_admin = true) then
    raise exception 'system_admin_required' using errcode = '42501';
  end if;
  -- Serialize concurrent edits and deletion, capturing the real old state.
  perform 1 from public.organizations where id = p_organization_id for update;
  if not found then raise exception 'organization_not_found' using errcode = 'P0002'; end if;
  if p_overrides is null or jsonb_typeof(p_overrides) <> 'object' then
    raise exception 'invalid_capability_overrides' using errcode = '22023';
  end if;
  for entry in select key, value from jsonb_each(p_overrides) loop
    if jsonb_typeof(entry.value) <> 'boolean'
      or not exists (select 1 from public.organization_capability_registry where key = entry.key) then
      raise exception 'unknown_or_invalid_capability' using errcode = '22023';
    end if;
    requested := entry.value::boolean;
    select coalesce(o.enabled, r.default_enabled) into previous
      from public.organization_capability_registry r
      left join public.organization_capability_overrides o
        on o.capability_key = r.key and o.organization_id = p_organization_id
      where r.key = entry.key;
    insert into public.organization_capability_overrides values (p_organization_id, entry.key, requested)
      on conflict (organization_id, capability_key) do update set enabled = excluded.enabled;
    if previous is distinct from requested then
      insert into public.organization_capability_audit
        (organization_id, administrator_id, capability_key, old_enabled, new_enabled)
        values (p_organization_id, actor, entry.key, previous, requested);
    end if;
  end loop;
end $$;
revoke all on function public.set_organization_capabilities(uuid, jsonb) from public, anon;
grant execute on function public.set_organization_capabilities(uuid, jsonb) to authenticated;
grant select on public.organization_capability_registry, public.organization_capability_overrides to service_role;
notify pgrst, 'reload schema';
