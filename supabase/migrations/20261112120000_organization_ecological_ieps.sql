-- Additive, independent of legacy school_clinic_ieps and private plans.
insert into public.organization_capability_registry(key, default_enabled)
values ('ecological_iep', true) on conflict (key) do nothing;

create table public.organization_ecological_teacher_permissions (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  granted_by uuid not null references auth.users(id),
  primary key (organization_id, user_id)
);
create table public.organization_ecological_templates (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  version integer not null check(version > 0),
  environments jsonb not null,
  updated_by uuid not null references auth.users(id)
);
create table public.organization_ecological_contributions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  child_id uuid not null references public.school_clinic_children(id) on delete cascade,
  school_year text not null check(length(school_year) between 1 and 30),
  period text not null check(period in ('beginning','mid','end')),
  author_id uuid not null references auth.users(id),
  author_name text not null,
  profession text not null,
  version integer not null check(version > 0),
  created_at timestamptz not null default now(),
  content jsonb not null check(jsonb_typeof(content) = 'object'),
  unique(organization_id, child_id, school_year, period, author_id, profession, version)
);
create table public.organization_ecological_plans (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  child_id uuid not null references public.school_clinic_children(id) on delete cascade,
  school_year text not null check(length(school_year) between 1 and 30),
  period text not null check(period in ('beginning','mid','end')),
  author_id uuid not null references auth.users(id),
  author_name text not null,
  version integer not null check(version > 0),
  status text not null check(status in ('draft','final')),
  created_at timestamptz not null default now(),
  content jsonb not null check(jsonb_typeof(content) = 'object'),
  unique(organization_id, child_id, school_year, period, version)
);
-- Audit has no clinical content, and survives organization deletion without an FK.
create table public.organization_ecological_audit (
  id bigint generated always as identity primary key,
  organization_id uuid not null, child_id uuid not null, actor_id uuid not null,
  action text not null, record_id uuid, created_at timestamptz not null default now()
);
alter table public.organization_ecological_teacher_permissions enable row level security;
alter table public.organization_ecological_templates enable row level security;
alter table public.organization_ecological_contributions enable row level security;
alter table public.organization_ecological_plans enable row level security;
alter table public.organization_ecological_audit enable row level security;
revoke all on public.organization_ecological_teacher_permissions, public.organization_ecological_templates,
  public.organization_ecological_contributions, public.organization_ecological_plans,
  public.organization_ecological_audit from public, anon, authenticated;
grant all on public.organization_ecological_teacher_permissions, public.organization_ecological_templates,
  public.organization_ecological_contributions, public.organization_ecological_plans,
  public.organization_ecological_audit to service_role;
grant usage, select on sequence public.organization_ecological_audit_id_seq to service_role;

create function public.ecological_profession(p_label text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select case
    when p_label in ('kindergarten_teacher', 'גננת', 'גנן') then 'kindergarten_teacher'
    when p_label ~ 'קלינ|שפה ותקשורת' or p_label='speech_language_pathologist' then 'speech_language_pathologist'
    when p_label ~ 'ריפוי בעיסוק|מרפא' or p_label='occupational_therapist' then 'occupational_therapist'
    when p_label ~ 'פיזיותרפ' or p_label='physical_therapist' then 'physical_therapist'
    when p_label ~ 'חינוך מיוחד|הוראה מותאמת' or p_label='class_teacher' then 'class_teacher'
    when p_label ~ 'ניתוח התנהגות|ABA' or p_label='behavior_analyst' then 'behavior_analyst'
    when p_label ~ 'טיפול רגשי|מטפל.*רגשי' or p_label='emotional_therapist' then 'emotional_therapist'
    else null end
$$;
revoke all on function public.ecological_profession(text) from public, anon, authenticated;
grant execute on function public.ecological_profession(text) to service_role;

-- Only the API service role may call this function. It derives p_actor from a
-- verified bearer, never a body field. DB checks repeat all scope/role decisions.
create function public.organization_ecological_work(
  p_actor uuid, p_org uuid, p_child uuid, p_year text, p_period text,
  p_action text default 'read', p_payload jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_manager boolean; v_assigned boolean; v_profession text; v_profile public.profiles%rowtype;
  v_contributions jsonb; v_sources jsonb; v_plans jsonb; v_team jsonb;
  v_config public.organization_ecological_templates%rowtype;
  v_version integer; v_id uuid; v_child public.school_clinic_children%rowtype;
  v_selected integer; v_expected integer; v_target uuid;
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
  if exists(select 1 from public.organization_ecological_teacher_permissions
      where organization_id=p_org and user_id=p_actor) then v_profession := 'kindergarten_teacher'; end if;
  if p_action not in ('read','contribution','plan','configuration','teacher') then
    raise exception 'eco_invalid_action' using errcode='22023';
  end if;
  if p_action not in ('read','contribution') and not v_manager then
    raise exception 'eco_manager_required' using errcode='42501';
  end if;

  select * into v_config from public.organization_ecological_templates where organization_id=p_org for update;
  if p_action='teacher' then
    v_target := (p_payload->>'userId')::uuid;
    if not exists(select 1 from public.organization_memberships m
      join public.school_clinic_child_assignments a on a.therapist_id=m.user_id and a.organization_id=m.organization_id
      where m.organization_id=p_org and m.user_id=v_target and m.status='approved'
      and a.child_id=p_child and a.status='פעילה' and a.role in ('מובילה','מטפלת נוספת')) then
      raise exception 'eco_forbidden' using errcode='42501';
    end if;
    if (p_payload->>'enabled')::boolean then
      insert into public.organization_ecological_teacher_permissions values(p_org,v_target,p_actor)
        on conflict(organization_id,user_id) do nothing;
    else
      delete from public.organization_ecological_teacher_permissions where organization_id=p_org and user_id=v_target;
    end if;
  elsif p_action='configuration' then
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

  -- Only current versions of currently authorized contributors are selectable.
  select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb) into v_contributions from (
    select distinct on (c.author_id,c.profession) c.*
    from public.organization_ecological_contributions c
    join public.organization_memberships m on m.user_id=c.author_id and m.organization_id=c.organization_id and m.status='approved'
    join public.profiles pr on pr.id=c.author_id
    where c.organization_id=p_org and c.child_id=p_child and c.school_year=p_year and c.period=p_period
      and (v_manager or c.author_id=p_actor)
      and c.profession = case when exists(select 1 from public.organization_ecological_teacher_permissions t
        where t.organization_id=p_org and t.user_id=c.author_id) then 'kindergarten_teacher'
        else public.ecological_profession(pr.profession) end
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
    exists(select 1 from public.organization_ecological_teacher_permissions t where t.organization_id=p_org and t.user_id=pr.id)
      or public.ecological_profession(pr.profession)='kindergarten_teacher')),'[]'::jsonb)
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
revoke all on function public.organization_ecological_work(uuid,uuid,uuid,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.organization_ecological_work(uuid,uuid,uuid,text,text,text,jsonb) to service_role;
notify pgrst, 'reload schema';
