-- Organization profession is independent of management and private practice.
-- Reuse the existing designation storage so prior teacher observations survive.
create or replace function public.set_organization_teacher_profession(
  p_actor uuid, p_org uuid, p_member uuid, p_profession text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_before boolean;
begin
  if p_profession is not null and p_profession <> 'kindergarten_teacher' then
    raise exception 'invalid_organization_profession' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text || ':ecological', 0));
  -- Same ordered profile locks as membership leave/assignment operations.
  perform 1 from public.profiles where id in (p_actor,p_member) order by id for update;
  if not exists(select 1 from public.organization_memberships where organization_id=p_org
    and user_id=p_actor and status='approved' and organization_role='manager') then
    raise exception 'organization_manager_required' using errcode='42501';
  end if;
  if not exists(select 1 from public.organizations where id=p_org and not clinic_deletion_in_progress) then
    raise exception 'organization_unavailable' using errcode='42501';
  end if;
  if not exists(select 1 from public.organization_memberships where organization_id=p_org
    and user_id=p_member and status='approved') then
    raise exception 'organization_member_required' using errcode='42501';
  end if;
  select exists(select 1 from public.organization_ecological_teacher_permissions
    where organization_id=p_org and user_id=p_member) into v_before;
  if p_profession='kindergarten_teacher' then
    insert into public.organization_ecological_teacher_permissions(organization_id,user_id,granted_by)
      values(p_org,p_member,p_actor) on conflict(organization_id,user_id)
      do update set granted_by=excluded.granted_by;
  else
    delete from public.organization_ecological_teacher_permissions where organization_id=p_org and user_id=p_member;
  end if;
  insert into public.school_clinic_audit_log(organization_id,actor_id,action,entity_type,entity_id,before_data,after_data)
    values(p_org,p_actor,'update','organization_profession',p_member,
      jsonb_build_object('profession',case when v_before then 'kindergarten_teacher' else null end),
      jsonb_build_object('profession',p_profession));
  -- Never change profiles.profession, membership role, or existing contributions.
  -- Child assignments remain explicit, including for managers who are teachers.
  return jsonb_build_object('ok',true);
end $$;
revoke all on function public.set_organization_teacher_profession(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.set_organization_teacher_profession(uuid,uuid,uuid,text) to service_role;
notify pgrst, 'reload schema';
