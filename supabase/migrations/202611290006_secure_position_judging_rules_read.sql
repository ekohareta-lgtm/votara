-- Read position judging rules through a scoped SECURITY DEFINER function.
-- Avoid granting authenticated users direct access to the underlying table.

CREATE OR REPLACE FUNCTION public.get_position_judging_rules(
    p_election_id uuid
)
RETURNS TABLE (
    position_id uuid,
    judging_enabled boolean,
    scoring_mode text,
    max_points_per_candidate numeric,
    position_points_pool numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_organisation_id UUID;
BEGIN
    IF (SELECT auth.uid()) IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    SELECT e.organisation_id
    INTO v_organisation_id
    FROM public.elections e
    WHERE e.id = p_election_id
      AND e.is_archived = FALSE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Election not found or archived';
    END IF;

    IF NOT (
        private.is_platform_owner()
        OR private.has_organisation_role(
            v_organisation_id,
            ARRAY['tenant_admin']::TEXT[]
        )
    ) THEN
        RAISE EXCEPTION 'Not authorised to view judging rules for this election';
    END IF;

    RETURN QUERY
    SELECT
        p.id,
        COALESCE(r.judging_enabled, FALSE),
        r.scoring_mode,
        r.max_points_per_candidate,
        r.position_points_pool
    FROM public.positions p
    LEFT JOIN public.position_judging_rules r
      ON r.position_id = p.id
    WHERE p.election_id = p_election_id
    ORDER BY p.display_order ASC;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_position_judging_rules(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_position_judging_rules(uuid) TO authenticated;
