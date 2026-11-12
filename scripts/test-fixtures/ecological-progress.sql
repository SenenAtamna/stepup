-- Existing isolation fixture leaves assignments revoked and capability disabled.
begin;
delete from organization_capability_overrides;
update school_clinic_child_assignments set status='פעילה';
update organization_memberships set status='approved';
do $$
declare
  org uuid := '10000000-0000-4000-8000-000000000001';
  child uuid := '20000000-0000-4000-8000-000000000001';
  manager uuid := '00000000-0000-4000-8000-000000000001';
  therapist uuid := '00000000-0000-4000-8000-000000000002';
  teacher uuid := '00000000-0000-4000-8000-000000000003';
  plan uuid; draft uuid; payload jsonb; snapshot jsonb; result jsonb;
begin
  insert into organization_ecological_plans(organization_id,child_id,school_year,period,author_id,author_name,version,status,content)
    values(org,child,'2026','beginning',manager,'Manager',2,'final',
      '{"goals":[{"candidateId":"goal","objectives":[{"candidateId":"objective"}]}]}') returning id into plan;
  insert into organization_ecological_plans(organization_id,child_id,school_year,period,author_id,author_name,version,status,content)
    values(org,child,'2026','beginning',manager,'Manager',3,'draft',
      '{"goals":[{"candidateId":"goal"}]}') returning id into draft;
  select to_jsonb(p) into snapshot from organization_ecological_plans p where id=plan;
  payload := jsonb_build_object('entryId',gen_random_uuid(),'planId',plan,'goalIndex',0,
    'objectiveIndex',0,'observedOn','2026-01-01','note','Recorded observation');
  perform organization_ecological_work(therapist,org,child,'2026','beginning','progress',payload);
  perform organization_ecological_work(therapist,org,child,'2026','beginning','progress',payload);
  assert (select count(*) from organization_ecological_progress)=1, 'Retry duplicated entry';
  assert (select author_id=therapist and plan_version=2 and candidate_id='objective' from organization_ecological_progress);
  assert (select to_jsonb(p)=snapshot from organization_ecological_plans p where id=plan), 'Plan changed';
  result := organization_ecological_work(teacher,org,child,'2026','beginning');
  assert jsonb_array_length(result->'progress')=1;
  result := organization_ecological_work(manager,org,child,'2027','beginning');
  assert result->'progress'='[]';
  result := organization_ecological_work(manager,org,child,'2026','mid');
  assert result->'progress'='[]';
  result := organization_ecological_work(manager,org,'20000000-0000-4000-8000-000000000002','2026','beginning');
  assert result->'progress'='[]';
  begin
    perform organization_ecological_work(manager,org,child,'2026','beginning','progress',payload);
    raise exception 'Different author reused ID';
  exception when serialization_failure then null; end;
  begin
    perform organization_ecological_work(therapist,org,child,'2026','beginning','progress',payload || jsonb_build_object('planId',draft));
    raise exception 'Draft accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform organization_ecological_work(therapist,org,child,'2026','beginning','progress',payload || '{"objectiveIndex":9}');
    raise exception 'Unknown target accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform organization_ecological_work(therapist,org,child,'2026','beginning','progress',payload || '{"goalIndex":-1}');
    raise exception 'Negative index accepted';
  exception when invalid_parameter_value then null; end;
  update school_clinic_child_assignments set status='לא פעילה' where therapist_id=therapist;
  begin
    perform organization_ecological_work(therapist,org,child,'2026','beginning','progress',payload);
    raise exception 'Removed assignment wrote progress';
  exception when insufficient_privilege then null; end;
  assert not has_table_privilege('authenticated','organization_ecological_progress','SELECT');
  assert not has_table_privilege('authenticated','organization_ecological_progress','INSERT');
  assert not has_function_privilege('authenticated','organization_ecological_work_base(uuid,uuid,uuid,text,text,text,jsonb)','EXECUTE');
  delete from organization_ecological_plans where id=plan;
  assert (select count(*) from organization_ecological_progress)=0, 'Plan deletion left clinical notes';
end $$;
rollback;
