CREATE OR REPLACE FUNCTION public.get_published_election_results(p_election_id uuid)
RETURNS TABLE(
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
    v_is_platform_owner boolean;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    v_is_platform_owner := private.is_platform_owner();

    SELECT e.organisation_id, e.status
    INTO v_organisation_id, v_status
    FROM public.elections e
    WHERE e.id = p_election_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Election not found';
    END IF;

    IF NOT (
        v_is_platform_owner
        OR private.has_organisation_role(v_organisation_id, ARRAY['tenant_admin'::text])
    ) THEN
        RAISE EXCEPTION 'Not authorised to view these results';
    END IF;

    IF v_status <> 'published' THEN
        RAISE EXCEPTION 'Results have not been published';
    END IF;

    SELECT p.result_rows INTO v_result_rows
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
        CASE
            WHEN v_is_platform_owner THEN item.value->>'calculation_method'
            ELSE NULL
        END,
        (item.value->>'final_score')::numeric
    FROM jsonb_array_elements(v_result_rows)
         WITH ORDINALITY AS item(value, ordinality)
    ORDER BY item.ordinality;
END;
$function$;