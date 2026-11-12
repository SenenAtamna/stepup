-- Append-only tracking, separate from immutable plan snapshots.
create table public.organization_ecological_progress (
  id uuid primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  child_id uuid not null references public.school_clinic_children(id) on delete cascade,
  plan_id uuid not null references public.organization_ecological_plans(id) on delete cascade,
  plan_version integer not null,
  goal_index integer not null check(goal_index >= 0),
  objective_index integer check(objective_index >= 0),
  candidate_id text not null,
  observed_on date not null,
  note text not null check(length(trim(note)) between 1 and 4000),
  -- Historical attribution survives account deletion, like the plan author.
  author_id uuid not null,
  author_name text not null,
  created_at timestamptz not null default now()
);
create index on public.organization_ecological_progress(plan_id, observed_on desc, created_at desc);
alter table public.organization_ecological_progress enable row level security;
revoke all on public.organization_ecological_progress from public, anon, authenticated;
grant select, insert, delete on public.organization_ecological_progress to service_role;

-- Reuse the existing authorization and locking protocol within this transaction.
alter function public.organization_ecological_work(uuid,uuid,uuid,text,text,text,jsonb)
  rename to organization_ecological_work_base;
create function public.organization_ecological_work(
  p_actor uuid, p_org uuid, p_child uuid, p_year text, p_period text,
  p_action text default 'read', p_payload jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_state jsonb; v_plan public.organization_ecological_plans%rowtype;
  v_goal jsonb; v_index integer; v_objective integer; v_id uuid; v_inserted uuid;
  v_date date; v_note text; v_author text; v_entries jsonb;
begin
  if p_action not in ('read','progress') then
    return public.organization_ecological_work_base(p_actor,p_org,p_child,p_year,p_period,p_action,p_payload);
  end if;
  v_state := public.organization_ecological_work_base(p_actor,p_org,p_child,p_year,p_period,'read','{}');
  if p_action='progress' then
    select * into v_plan from public.organization_ecological_plans
      where id=(p_payload->>'planId')::uuid and organization_id=p_org and child_id=p_child
        and school_year=p_year and period=p_period and status='final';
    if not found then raise exception 'eco_invalid_plan' using errcode='22023'; end if;
    v_index := (p_payload->>'goalIndex')::integer;
    v_objective := (p_payload->>'objectiveIndex')::integer;
    if v_index is null or v_index < 0 or v_objective < 0 then
      raise exception 'eco_invalid_goal' using errcode='22023';
    end if;
    v_goal := v_plan.content->'goals'->v_index;
    if v_objective is not null then v_goal := v_goal->'objectives'->v_objective; end if;
    if v_goal->>'candidateId' is null then raise exception 'eco_invalid_goal' using errcode='22023'; end if;
    v_id := (p_payload->>'entryId')::uuid;
    v_note := trim(p_payload->>'note');
    v_date := (p_payload->>'observedOn')::date;
    if v_id is null or v_date is null or v_date > current_date
      or v_note is null or length(v_note) not between 1 and 4000 then
      raise exception 'eco_invalid_progress' using errcode='22023';
    end if;
    select coalesce(full_name,'חבר/ת צוות') into v_author from public.profiles where id=p_actor;
    insert into public.organization_ecological_progress
      (id,organization_id,child_id,plan_id,plan_version,goal_index,objective_index,candidate_id,
       observed_on,note,author_id,author_name)
      values(v_id,p_org,p_child,v_plan.id,v_plan.version,v_index,v_objective,v_goal->>'candidateId',
        v_date,v_note,p_actor,v_author)
      on conflict(id) do nothing returning id into v_inserted;
    if v_inserted is null then
      if not exists(select 1 from public.organization_ecological_progress where id=v_id
        and organization_id=p_org and child_id=p_child and plan_id=v_plan.id and author_id=p_actor
        and goal_index=v_index and objective_index is not distinct from v_objective
        and observed_on=v_date and note=v_note) then
        raise exception 'eco_conflicting_retry' using errcode='40001';
      end if;
    else
      insert into public.organization_ecological_audit(organization_id,child_id,actor_id,action,record_id)
        values(p_org,p_child,p_actor,'progress',v_id);
    end if;
    return jsonb_build_object('ok',true);
  end if;
  select coalesce(jsonb_agg(to_jsonb(e) order by e.observed_on desc,e.created_at desc),'[]'::jsonb)
    into v_entries from public.organization_ecological_progress e
    join public.organization_ecological_plans p on p.id=e.plan_id
    where e.organization_id=p_org and e.child_id=p_child and p.school_year=p_year and p.period=p_period
      and p.status='final';
  return v_state || jsonb_build_object('progress',v_entries);
end $$;
revoke all on function public.organization_ecological_work(uuid,uuid,uuid,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.organization_ecological_work(uuid,uuid,uuid,text,text,text,jsonb) to service_role;
notify pgrst, 'reload schema';
