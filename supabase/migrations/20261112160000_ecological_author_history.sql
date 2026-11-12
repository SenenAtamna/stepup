-- Authorship is an immutable organization-owned historical attribution, not an
-- account-lifetime dependency. Removing an account must neither delete approved
-- plans nor block the existing account-deletion workflow. Live permission user_id
-- still cascades; organization and child ownership FKs still cascade.
alter table public.organization_ecological_contributions
  drop constraint organization_ecological_contributions_author_id_fkey;
alter table public.organization_ecological_plans
  drop constraint organization_ecological_plans_author_id_fkey;
alter table public.organization_ecological_templates
  drop constraint organization_ecological_templates_updated_by_fkey;
alter table public.organization_ecological_teacher_permissions
  drop constraint organization_ecological_teacher_permissions_granted_by_fkey;
notify pgrst, 'reload schema';
