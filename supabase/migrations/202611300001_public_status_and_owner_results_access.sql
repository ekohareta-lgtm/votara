BEGIN;

DROP FUNCTION IF EXISTS public.get_public_elections();

CREATE FUNCTION public.get_public_elections()
RETURNS TABLE (
    id uuid,
    title text,
    description text,
    registration_closes_at timestamptz,
    voting_starts_at timestamptz,
    organisation_name text,
    status text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
    SELECT
        e.id,
        e.title,
        e.description,
        e.registration_closes_at,
        e.voting_starts_at,
        o.name AS organisation_name,
        e.status
    FROM public.elections e
    LEFT JOIN public.organisations o
        ON o.id = e.organisation_id
    WHERE e.is_public = true
      AND e.is_archived = false
    ORDER BY e.created_at DESC;
$function$;

GRANT EXECUTE ON FUNCTION public.get_public_elections() TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_published_election_results(p_election_id uuid)
RETURNS TABLE (
    position_id uuid,
    position_title text,
    candidate_id uuid,
    candidate_name text,
    student_votes bigint,
    calculation_method text,
    final_score numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_organisation_id uuid;
    v_status text;
    v_result_rows jsonb;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    SELECT e.organisation_id, e.status
    INTO v_organisation_id, v_status
    FROM public.elections e
    WHERE e.id = p_election_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Election not found';
    END IF;

    IF NOT (
        private.is_platform_owner()
        OR private.has_organisation_role(
            v_organisation_id,
            ARRAY['tenant_admin'::text]
        )
    ) THEN
        RAISE EXCEPTION 'Not authorised to view these results';
    END IF;

    IF v_status <> 'published' THEN
        RAISE EXCEPTION 'Results have not been published';
    END IF;

    SELECT p.result_rows
    INTO v_result_rows
    FROM public.election_result_publications p
    WHERE p.election_id = p_election_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Published result snapshot not found';
    END IF;

    RETURN QUERY
    SELECT
        (item.value->>'position_id')::uuid,
        item.value->>'position_title',
        (item.value->>'candidate_id')::uuid,
        item.value->>'candidate_name',
        (item.value->>'student_votes')::bigint,
        item.value->>'calculation_method',
        (item.value->>'final_score')::numeric
    FROM jsonb_array_elements(v_result_rows)
         WITH ORDINALITY AS item(value, ordinality)
    ORDER BY item.ordinality;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_published_election_results(uuid) TO authenticated, service_role;

COMMIT;