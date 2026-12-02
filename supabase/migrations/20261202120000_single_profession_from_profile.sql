-- A user's primary profile profession is the only profession used in
-- organization ecological workflows. Keep legacy permission rows untouched
-- so historical data remains available for audit and rollback.
create or replace function public.organization_ecological_work_base(
  p_actor uuid, p_org uuid, p_child uuid, p_year text, p_period text,
  p_action text default 'read', p_payload jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_manager boolean; v_assigned boolean; v_profession text; v_profile public.profiles%rowtype;
  v_contributions jsonb; v_sources jsonb; v_plans jsonb; v_team jsonb;
  v_config public.organization_ecological_templates%rowtype;
  v_version integer; v_id uuid; v_child public.school_clinic_children%rowtype;
  v_selected integer; v_expected integer;
begin
  if p_year is null or length(trim(p_year)) not between 1 and 30
     or p_period is null or p_period not in ('beginning','mid','end') then
    raise exception 'eco_invalid_scope' using errcode='22023';
  end if;
  -- Serialize child operations; actor locks cooperate with organization leave.
  perform pg_advisory_xact_lock(hashtextextended(p_org::text || ':ecological', 0));
  perform pg_advisory_xact_lock(hashtextextended(p_org::text || ':' || p_child::text, 0));
  perform 1 from public.profiles where id in (
    select therapist_id from public.school_clinic_child_assignments
    where organization_id=p_org and child_id=p_child
    union select p_actor
  ) order by id for update;
  select * into v_profile from public.profiles where id=p_actor;
  if not found then raise exception 'eco_forbidden' using errcode='42501'; end if;
  select exists(select 1 from public.organization_memberships where
    organization_id=p_org and user_id=p_actor and status='approved' and organization_role='manager')
    into v_manager;
  -- Unlike legacy administration, a system admin is not silently an org manager.
  if not exists(select 1 from public.organization_memberships
    where organization_id=p_org and user_id=p_actor and status='approved') then
    raise exception 'eco_forbidden' using errcode='42501';
  end if;
  if not exists(select 1 from public.organizations where id=p_org and not clinic_deletion_in_progress) then
    raise exception 'eco_unavailable' using errcode='42501';
  end if;
  if not coalesce((select coalesce(o.enabled,r.default_enabled)
      from public.organization_capability_registry r
      left join public.organization_capability_overrides o
        on o.capability_key=r.key and o.organization_id=p_org
      where r.key='ecological_iep'),false) then
    raise exception 'eco_disabled' using errcode='42501';
  end if;
  select * into v_child from public.school_clinic_children
    where id=p_child and organization_id=p_org for update;
  if not found then raise exception 'eco_forbidden' using errcode='42501'; end if;
  select exists(select 1 from public.school_clinic_child_assignments
    where organization_id=p_org and child_id=p_child and therapist_id=p_actor
      and status='פעילה' and role in ('מובילה','מטפלת נוספת')) into v_assigned;
  if not v_manager and not v_assigned then raise exception 'eco_forbidden' using errcode='42501'; end if;
  v_profession := public.ecological_profession(v_profile.profession);
  if p_action not in ('read','contribution','plan','configuration') then
    raise exception 'eco_invalid_action' using errcode='22023';
  end if;
  if p_action not in ('read','contribution') and not v_manager then
    raise exception 'eco_manager_required' using errcode='42501';
  end if;

  select * into v_config from public.organization_ecological_templates where organization_id=p_org for update;
  if p_action='configuration' then
    if coalesce(v_config.version,0) is distinct from (p_payload->>'expectedVersion')::integer then
      raise exception 'eco_stale' using errcode='40001';
    end if;
    insert into public.organization_ecological_templates values
      (p_org,coalesce(v_config.version,0)+1,p_payload->'environments',p_actor)
      on conflict(organization_id) do update set version=excluded.version,
        environments=excluded.environments,updated_by=excluded.updated_by;
  elsif p_action='contribution' then
    if not v_assigned or v_profession is null then raise exception 'eco_contributor_required' using errcode='42501'; end if;
    if v_profession is distinct from p_payload->>'profession' then raise exception 'eco_stale' using errcode='40001'; end if;
    select coalesce(max(version),0) into v_version from public.organization_ecological_contributions
      where organization_id=p_org and child_id=p_child and school_year=p_year and period=p_period
        and author_id=p_actor and profession=v_profession;
    if v_version is distinct from (p_payload->>'expectedVersion')::integer then raise exception 'eco_stale' using errcode='40001'; end if;
    insert into public.organization_ecological_contributions
      (organization_id,child_id,school_year,period,author_id,author_name,profession,version,content)
      values(p_org,p_child,p_year,p_period,p_actor,coalesce(v_profile.full_name,'חבר/ת צוות'),
        v_profession,v_version+1,p_payload->'content') returning id into v_id;
  end if;

  -- Keep the newest contribution version for each author/profession. Do not
  -- filter old snapshots by today's profile profession: profile changes must
  -- not hide previously recorded ecological contributions.
  select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb) into v_contributions from (
    select distinct on (c.author_id,c.profession) c.*
    from public.organization_ecological_contributions c
    join public.organization_memberships m on m.user_id=c.author_id and m.organization_id=c.organization_id and m.status='approved'
    join public.profiles pr on pr.id=c.author_id
    where c.organization_id=p_org and c.child_id=p_child and c.school_year=p_year and c.period=p_period
      and (v_manager or c.author_id=p_actor)
      and exists(select 1 from public.school_clinic_child_assignments a where a.organization_id=p_org
        and a.child_id=p_child and a.therapist_id=c.author_id and a.status='פעילה' and a.role in ('מובילה','מטפלת נוספת'))
    order by c.author_id,c.profession,c.version desc
  ) c;
  if p_action='plan' then
    select coalesce(max(version),0) into v_version from public.organization_ecological_plans
      where organization_id=p_org and child_id=p_child and school_year=p_year and period=p_period;
    if v_version is distinct from (p_payload->>'expectedVersion')::integer
      or coalesce(v_config.version,0) is distinct from (p_payload->>'configVersion')::integer then
      raise exception 'eco_stale' using errcode='40001';
    end if;
    select count(distinct value) into v_selected from jsonb_array_elements_text(p_payload->'sourceIds');
    if v_selected=0 or v_selected <> jsonb_array_length(p_payload->'sourceIds') then
      raise exception 'eco_sources_required' using errcode='22023';
    end if;
    select coalesce(jsonb_agg(value order by value->>'id'),'[]'::jsonb) into v_sources
      from jsonb_array_elements(v_contributions) where p_payload->'sourceIds' ? (value->>'id');
    if jsonb_array_length(v_sources) <> v_selected then raise exception 'eco_stale_sources' using errcode='40001'; end if;
    -- API-built provenance must equal current DB versions exactly, not client text.
    if v_sources is distinct from (select jsonb_agg(value order by value->>'id')
      from jsonb_array_elements(p_payload->'content'->'sources')) then
      raise exception 'eco_stale_sources' using errcode='40001';
    end if;
    insert into public.organization_ecological_plans
      (organization_id,child_id,school_year,period,author_id,author_name,version,status,content)
      values(p_org,p_child,p_year,p_period,p_actor,coalesce(v_profile.full_name,'מנהלת'),
        v_version+1,p_payload->>'status',p_payload->'content') returning id into v_id;
  end if;
  if p_action<>'read' then
    insert into public.organization_ecological_audit(organization_id,child_id,actor_id,action,record_id)
      values(p_org,p_child,p_actor,p_action,v_id);
    return jsonb_build_object('ok',true);
  end if;
  select coalesce(jsonb_agg(to_jsonb(p) order by p.version desc),'[]'::jsonb) into v_plans
    from public.organization_ecological_plans p where organization_id=p_org and child_id=p_child
      and school_year=p_year and period=p_period and (v_manager or status='final');
  select coalesce(jsonb_agg(jsonb_build_object('id',pr.id,'name',coalesce(pr.full_name,'חבר/ת צוות'),
    'profession',coalesce(pr.profession,''),'teacher',
    public.ecological_profession(pr.profession)='kindergarten_teacher')),'[]'::jsonb)
    into v_team from public.profiles pr where v_manager and exists(
      select 1 from public.school_clinic_child_assignments a join public.organization_memberships m
      on m.organization_id=a.organization_id and m.user_id=a.therapist_id and m.status='approved'
      where a.organization_id=p_org and a.child_id=p_child and a.therapist_id=pr.id
        and a.status='פעילה' and a.role in ('מובילה','מטפלת נוספת'));
  return jsonb_build_object('manager',v_manager,'canContribute',v_assigned and v_profession is not null,
    'profession',v_profession,'currentUserId',p_actor,'organizationId',p_org,
    'child',jsonb_build_object('name',v_child.name,'age',v_child.age),
    'contributions',v_contributions,'plans',v_plans,'team',v_team,
    'environments',v_config.environments,'configVersion',coalesce(v_config.version,0));
end $$;

-- Keep the legacy RPC endpoint inert while retaining its function grant and
-- all legacy table rows for audit/history; only the canonical read path above
-- determines profession.
create or replace function public.set_organization_teacher_profession(
  p_actor uuid, p_org uuid, p_member uuid, p_profession text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  raise exception 'organization_profession_override_retired' using errcode='22023';
end $$;
revoke all on function public.set_organization_teacher_profession(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.set_organization_teacher_profession(uuid,uuid,uuid,text) to service_role;

notify pgrst, 'reload schema';
