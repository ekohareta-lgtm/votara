-- VOTARA: safe deletion of unused draft elections by platform owners and tenant admins.
CREATE OR REPLACE FUNCTION public.delete_draft_election(p_election_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_election public.elections%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'You must be signed in to delete an election';
    END IF;

    SELECT *
    INTO v_election
    FROM public.elections
    WHERE id = p_election_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Election not found';
    END IF;

    IF NOT private.is_platform_owner()
       AND NOT EXISTS (
            SELECT 1
            FROM public.organisation_members om
            WHERE om.organisation_id = v_election.organisation_id
              AND om.user_id = auth.uid()
              AND om.role = 'tenant_admin'
       ) THEN
        RAISE EXCEPTION 'You do not have permission to delete this election';
    END IF;

    IF v_election.status <> 'draft' THEN
        RAISE EXCEPTION 'Only draft elections can be deleted. Elections that have opened or progressed are protected.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.election_voters ev
        WHERE ev.election_id = p_election_id
    ) THEN
        RAISE EXCEPTION 'This draft has voter registrations. Remove or resolve those records before deleting the election.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.ballots b
        WHERE b.election_id = p_election_id
    ) THEN
        RAISE EXCEPTION 'This election has ballot records and cannot be deleted.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.positions p
        JOIN public.candidates c ON c.position_id = p.id
        JOIN public.judge_scores js ON js.candidate_id = c.id
        WHERE p.election_id = p_election_id
    ) THEN
        RAISE EXCEPTION 'This election has judge-score entries and cannot be deleted.';
    END IF;

    PERFORM private.write_audit_log(
        'draft_election_deleted',
        'election',
        v_election.organisation_id,
        NULL,
        p_election_id,
        jsonb_build_object(
            'election_title', v_election.title,
            'previous_status', v_election.status
        )
    );

    DELETE FROM public.elections
    WHERE id = p_election_id;

    RETURN jsonb_build_object(
        'success', true,
        'election_id', p_election_id,
        'election_title', v_election.title
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.delete_draft_election(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_draft_election(uuid) TO authenticated;
