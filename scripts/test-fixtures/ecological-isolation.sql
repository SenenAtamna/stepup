-- Synthetic identifiers only. Runs exclusively on the local disposable cluster.
insert into auth.users select ('00000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid from generate_series(1,5) n;
update auth.users set email = case right(id::text, 1)
  when '1' then 'manager@example.test'
  when '2' then 'therapist@example.test'
  when '3' then 'teacher@example.test'
  when '4' then 'other-manager@example.test'
  else 'other-user@example.test'
end;
insert into profiles select id,'Fixture ' || right(id::text,1),case when right(id::text,1)='3' then 'גננת' else 'ריפוי בעיסוק' end from auth.users;
insert into organizations values ('10000000-0000-4000-8000-000000000001',false),('10000000-0000-4000-8000-000000000002',false);
insert into school_clinic_children values
('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Fixture child',6),
('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','Fixture child',6),
('20000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000002','Fixture child',6);
insert into organization_memberships select '10000000-0000-4000-8000-000000000001',id,'approved',
  case when right(id::text,1)='1' then 'manager' else 'therapist' end from auth.users;
insert into organization_memberships values
('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000004','approved','manager');
insert into school_clinic_child_assignments select '10000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000001',id,'פעילה','מטפלת נוספת' from profiles where right(id::text,1) in ('2','3');

do $$
declare
  org uuid := '10000000-0000-4000-8000-000000000001';
  child uuid := '20000000-0000-4000-8000-000000000001';
  manager uuid := '00000000-0000-4000-8000-000000000001';
  therapist uuid := '00000000-0000-4000-8000-000000000002';
  teacher uuid := '00000000-0000-4000-8000-000000000003';
  result jsonb; source jsonb; ids jsonb;
begin
  assert not has_table_privilege('authenticated','organization_ecological_contributions','SELECT');
  assert not has_function_privilege('authenticated','organization_ecological_work(uuid,uuid,uuid,text,text,text,jsonb)','EXECUTE');
  assert not has_function_privilege('anon','organization_ecological_work(uuid,uuid,uuid,text,text,text,jsonb)','EXECUTE');
  assert has_function_privilege('service_role','organization_ecological_work(uuid,uuid,uuid,text,text,text,jsonb)','EXECUTE');
  assert not exists (select 1 from pg_constraint where conrelid in
    ('organization_ecological_plans'::regclass,'organization_ecological_contributions'::regclass)
    and confrelid='auth.users'::regclass), 'Account deletion must not erase or block organization history';
  result := organization_ecological_work(manager,org,child,'2026','beginning');
  assert (result->>'manager')::boolean and not (result->>'canContribute')::boolean;
  result := organization_ecological_work(teacher,org,child,'2026','beginning');
  assert not (result->>'manager')::boolean and result->>'profession'='kindergarten_teacher';
  insert into school_clinic_child_assignments values(org,child,manager,'פעילה','מובילה');
  perform organization_ecological_work(manager,org,child,'2026','beginning','teacher',jsonb_build_object('userId',manager,'enabled',true));
  result := organization_ecological_work(manager,org,child,'2026','beginning');
  assert (result->>'manager')::boolean and (result->>'canContribute')::boolean and result->>'profession'='kindergarten_teacher';
  begin
    perform organization_ecological_work(teacher,org,child,'2026','beginning','plan','{}');
    raise exception 'Teacher bypass accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform organization_ecological_work(therapist,org,'20000000-0000-4000-8000-000000000002','2026','beginning');
    raise exception 'Unassigned child accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform organization_ecological_work(manager,org,'20000000-0000-4000-8000-000000000003','2026','beginning');
    raise exception 'Cross organization child accepted';
  exception when insufficient_privilege then null; end;
  perform organization_ecological_work(therapist,org,child,'2026','beginning','contribution',
    '{"expectedVersion":0,"profession":"occupational_therapist","content":{"answers":{"fixture":"observed"},"notes":{},"domainEvidence":{}}}');
  result := organization_ecological_work(teacher,org,child,'2026','beginning');
  assert jsonb_array_length(result->'contributions')=0, 'Teacher sees therapist source editor';
  result := organization_ecological_work(manager,org,child,'2027','beginning');
  assert jsonb_array_length(result->'contributions')=0, 'Year isolation failed';
  result := organization_ecological_work(manager,org,child,'2026','mid');
  assert jsonb_array_length(result->'contributions')=0, 'Period isolation failed';
  begin
    perform organization_ecological_work(therapist,org,child,'2026','beginning','contribution',
      '{"expectedVersion":0,"profession":"occupational_therapist","content":{}}');
    raise exception 'Stale contributor write accepted';
  exception when serialization_failure then null; end;
  result := organization_ecological_work(manager,org,child,'2026','beginning');
  source := result->'contributions'; ids := jsonb_build_array(source->0->>'id');
  perform organization_ecological_work(manager,org,child,'2026','beginning','plan',
    jsonb_build_object('expectedVersion',0,'configVersion',0,'sourceIds',ids,'status','final','content',jsonb_build_object('sources',source)));
  begin
    perform organization_ecological_work(manager,org,child,'2026','beginning','plan',
      jsonb_build_object('expectedVersion',0,'configVersion',0,'sourceIds',ids,'status','final','content',jsonb_build_object('sources',source)));
    raise exception 'Stale plan accepted';
  exception when serialization_failure then null; end;
  perform organization_ecological_work(therapist,org,child,'2026','beginning','contribution',
    '{"expectedVersion":1,"profession":"occupational_therapist","content":{"answers":{"fixture":"updated"}}}');
  result := organization_ecological_work(manager,org,child,'2026','beginning');
  assert result->'plans'->0->'content'->'sources' = source, 'Approved snapshot mutated';
  begin
    perform organization_ecological_work(manager,org,child,'2026','beginning','plan',
      jsonb_build_object('expectedVersion',1,'configVersion',0,'sourceIds',ids,'status','final','content',jsonb_build_object('sources',source)));
    raise exception 'Stale source accepted';
  exception when serialization_failure then null; end;
  update school_clinic_child_assignments set status='לא פעילה' where therapist_id=therapist;
  result := organization_ecological_work(manager,org,child,'2026','beginning');
  assert jsonb_array_length(result->'contributions')=0, 'Removed assignment source selectable';
  begin
    perform organization_ecological_work(therapist,org,child,'2026','beginning');
    raise exception 'Removed assignee has access';
  exception when insufficient_privilege then null; end;
  update organization_memberships set status='left' where user_id=teacher;
  begin
    perform organization_ecological_work(teacher,org,child,'2026','beginning');
    raise exception 'Departed member has access';
  exception when insufficient_privilege then null; end;
  insert into organization_capability_overrides values(org,'ecological_iep',false);
  begin
    perform organization_ecological_work(manager,org,child,'2026','beginning');
    raise exception 'Disabled capability ignored';
  exception when insufficient_privilege then null; end;
  assert (select count(*) from organization_ecological_audit)=4;
end $$;
