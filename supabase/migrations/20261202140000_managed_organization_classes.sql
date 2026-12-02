-- Managed organization classes and groups.
-- Legacy class_name values remain untouched during backfill and stay available
-- to older clients as a compatibility mirror.

CREATE TABLE IF NOT EXISTS public.organization_classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 100),
  normalized_name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'class' CHECK (kind IN ('class', 'group')),
  school_year TEXT NULL CHECK (school_year IS NULL OR length(trim(school_year)) BETWEEN 1 AND 30),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS organization_classes_active_name_uidx
  ON public.organization_classes (organization_id, normalized_name)
  WHERE is_active = true;
CREATE INDEX IF NOT EXISTS organization_classes_org_active_name_idx
  ON public.organization_classes (organization_id, is_active, name);

ALTER TABLE public.organization_classes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.organization_classes FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.organization_classes TO service_role;

ALTER TABLE public.school_clinic_children
  ADD COLUMN IF NOT EXISTS class_id UUID NULL
  REFERENCES public.organization_classes(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS school_clinic_children_org_class_idx
  ON public.school_clinic_children (organization_id, class_id);

-- Keep the existing display labels byte-for-byte intact. Names that differ
-- only in whitespace or case are linked to one managed class per organization.
WITH named_classes AS (
  SELECT DISTINCT ON (organization_id, normalized_name)
    organization_id,
    name,
    normalized_name
  FROM (
    SELECT
      organization_id,
      btrim(class_name) AS name,
      lower(regexp_replace(btrim(class_name), '\s+', ' ', 'g')) AS normalized_name
    FROM public.school_clinic_children
    WHERE NULLIF(btrim(class_name), '') IS NOT NULL
  ) AS source
  ORDER BY organization_id, normalized_name, name
)
INSERT INTO public.organization_classes (organization_id, name, normalized_name, kind)
SELECT organization_id, name, normalized_name, 'class'
FROM named_classes
ON CONFLICT DO NOTHING;

UPDATE public.school_clinic_children AS child
SET class_id = organization_class.id
FROM public.organization_classes AS organization_class
WHERE child.class_id IS NULL
  AND NULLIF(btrim(child.class_name), '') IS NOT NULL
  AND organization_class.organization_id = child.organization_id
  AND organization_class.is_active = true
  AND organization_class.kind = 'class'
  AND organization_class.school_year IS NULL
  AND organization_class.normalized_name =
    lower(regexp_replace(btrim(child.class_name), '\s+', ' ', 'g'));

CREATE OR REPLACE FUNCTION public.sync_organization_class_name_to_children()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.name IS DISTINCT FROM OLD.name
     OR NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN
    UPDATE public.school_clinic_children
    SET class_name = NEW.name,
        updated_at = now()
    WHERE organization_id = OLD.organization_id
      AND class_id = OLD.id;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_organization_class_name_to_children() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS organization_classes_sync_child_names ON public.organization_classes;
CREATE TRIGGER organization_classes_sync_child_names
  AFTER UPDATE OF name, organization_id ON public.organization_classes
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_organization_class_name_to_children();

CREATE OR REPLACE FUNCTION public.save_organization_class(
  p_organization_id UUID,
  p_actor_id UUID,
  p_class_id UUID,
  p_name TEXT,
  p_kind TEXT,
  p_school_year TEXT,
  p_is_active BOOLEAN
) RETURNS public.organization_classes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  saved public.organization_classes%ROWTYPE;
  previous public.organization_classes%ROWTYPE;
  normalized TEXT;
  cleaned_name TEXT;
  cleaned_school_year TEXT;
  action_name TEXT;
BEGIN
  PERFORM 1
  FROM public.organizations
  WHERE id = p_organization_id
    AND NOT clinic_deletion_in_progress
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'organization_unavailable' USING ERRCODE = 'P0002';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.organization_memberships
    WHERE organization_id = p_organization_id
      AND user_id = p_actor_id
      AND status = 'approved'
      AND organization_role = 'manager'
  ) THEN
    RAISE EXCEPTION 'organization_manager_required' USING ERRCODE = '42501';
  END IF;

  cleaned_name := btrim(coalesce(p_name, ''));
  cleaned_school_year := NULLIF(btrim(coalesce(p_school_year, '')), '');
  normalized := lower(regexp_replace(cleaned_name, '\s+', ' ', 'g'));
  IF length(cleaned_name) NOT BETWEEN 1 AND 100
     OR p_kind NOT IN ('class', 'group')
     OR (cleaned_school_year IS NOT NULL AND length(cleaned_school_year) > 30)
     OR p_is_active IS NULL THEN
    RAISE EXCEPTION 'organization_class_invalid' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.organization_classes
    WHERE organization_id = p_organization_id
      AND normalized_name = normalized
      AND is_active = true
      AND id IS DISTINCT FROM p_class_id
  ) AND p_is_active = true THEN
    RAISE EXCEPTION 'organization_class_duplicate'
      USING ERRCODE = '23505',
            CONSTRAINT = 'organization_classes_active_name_uidx';
  END IF;

  IF p_class_id IS NULL THEN
    INSERT INTO public.organization_classes
      (organization_id, name, normalized_name, kind, school_year, is_active)
    VALUES
      (p_organization_id, cleaned_name, normalized, p_kind, cleaned_school_year, p_is_active)
    RETURNING * INTO saved;
    action_name := 'create';
  ELSE
    SELECT * INTO previous
    FROM public.organization_classes
    WHERE id = p_class_id
      AND organization_id = p_organization_id
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'organization_class_not_found' USING ERRCODE = 'P0002';
    END IF;

    UPDATE public.organization_classes
    SET name = cleaned_name,
        normalized_name = normalized,
        kind = p_kind,
        school_year = cleaned_school_year,
        is_active = p_is_active,
        updated_at = now()
    WHERE id = p_class_id
      AND organization_id = p_organization_id
    RETURNING * INTO saved;
    action_name := 'update';
  END IF;

  INSERT INTO public.school_clinic_audit_log
    (organization_id, actor_id, action, entity_type, entity_id, before_data, after_data)
  VALUES (
    p_organization_id,
    p_actor_id,
    action_name,
    'organization_class',
    saved.id,
    CASE WHEN action_name = 'create' THEN NULL ELSE
      jsonb_build_object(
        'name', previous.name,
        'kind', previous.kind,
        'school_year', previous.school_year,
        'is_active', previous.is_active
      )
    END,
    jsonb_build_object(
      'name', saved.name,
      'kind', saved.kind,
      'school_year', saved.school_year,
      'is_active', saved.is_active
    )
  );

  RETURN saved;
END;
$$;

REVOKE ALL ON FUNCTION public.save_organization_class(UUID, UUID, UUID, TEXT, TEXT, TEXT, BOOLEAN)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_organization_class(UUID, UUID, UUID, TEXT, TEXT, TEXT, BOOLEAN)
  TO service_role;

NOTIFY pgrst, 'reload schema';
