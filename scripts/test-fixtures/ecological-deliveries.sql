DO $$
DECLARE
  org UUID := '10000000-0000-4000-8000-000000000001';
  child UUID := '20000000-0000-4000-8000-000000000001';
  manager UUID := '00000000-0000-4000-8000-000000000001';
  second_manager UUID := '00000000-0000-4000-8000-000000000004';
  plan_id UUID;
  consumed INTEGER;
  first_delivery UUID := '50000000-0000-4000-8000-000000000001';
  revoked_access_delivery UUID := '50000000-0000-4000-8000-000000000002';
  first_hash TEXT := repeat('a', 64);
  second_hash TEXT := repeat('b', 64);
BEGIN
  ASSERT NOT has_table_privilege('authenticated', 'organization_ecological_document_deliveries', 'SELECT');
  ASSERT NOT has_function_privilege('authenticated',
    'consume_organization_ecological_document_delivery(uuid,text,uuid,text)', 'EXECUTE');
  ASSERT has_function_privilege('service_role',
    'consume_organization_ecological_document_delivery(uuid,text,uuid,text)', 'EXECUTE');

  SELECT id INTO STRICT plan_id
    FROM organization_ecological_plans
   WHERE organization_id = org AND child_id = child AND status = 'final'
   LIMIT 1;

  INSERT INTO organization_ecological_document_deliveries
    (id, organization_id, child_id, plan_id, therapist_id, recipient_email,
     status, token_hash, token_expires_at)
  VALUES
    (first_delivery, org, child, plan_id, manager, 'manager@example.test',
     'sent', first_hash, now() + interval '1 day');

  SELECT count(*) INTO consumed
    FROM consume_organization_ecological_document_delivery(
      first_delivery, first_hash, manager, 'wrong@example.test'
    );
  ASSERT consumed = 0, 'A different email redeemed the document';

  SELECT count(*) INTO consumed
    FROM consume_organization_ecological_document_delivery(
      first_delivery, first_hash, manager, 'manager@example.test'
    );
  ASSERT consumed = 1, 'The authorized manager could not redeem the document';
  ASSERT (SELECT status = 'redeemed' AND redeemed_at IS NOT NULL
    FROM organization_ecological_document_deliveries WHERE id = first_delivery);

  SELECT count(*) INTO consumed
    FROM consume_organization_ecological_document_delivery(
      first_delivery, first_hash, manager, 'manager@example.test'
    );
  ASSERT consumed = 0, 'The single-use token was reused';

  UPDATE organization_memberships
     SET organization_role = 'manager'
   WHERE organization_id = org AND user_id = second_manager;
  INSERT INTO organization_ecological_document_deliveries
    (id, organization_id, child_id, plan_id, therapist_id, recipient_email,
     status, token_hash, token_expires_at)
  VALUES
    (revoked_access_delivery, org, child, plan_id, second_manager, 'other-manager@example.test',
     'sent', second_hash, now() + interval '1 day');
  DELETE FROM organization_memberships
   WHERE organization_id = org AND user_id = second_manager;

  SELECT count(*) INTO consumed
    FROM consume_organization_ecological_document_delivery(
      revoked_access_delivery, second_hash, second_manager, 'other-manager@example.test'
    );
  ASSERT consumed = 0, 'A manager whose organization access was removed redeemed the document';
  ASSERT (SELECT status = 'sent' AND redeemed_at IS NULL
    FROM organization_ecological_document_deliveries WHERE id = revoked_access_delivery);
END $$;
