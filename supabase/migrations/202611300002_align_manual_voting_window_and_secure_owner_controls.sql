-- Keep manual owner control authoritative even after the scheduled end timestamp.
-- The owner starts/ends voting; the scheduled end is informational only.
CREATE OR REPLACE FUNCTION public.get_student_ballot_options(target_election_id uuid)
RETURNS TABLE(position_id uuid, position_title text, position_description text, position_display_order integer, candidate_id uuid, candidate_name text, candidate_department text, candidate_manifesto text, candidate_photo_path text, candidate_display_order integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE current_user_id uuid;
BEGIN
    current_user_id := (SELECT auth.uid());
    IF current_user_id IS NULL THEN RAISE EXCEPTION 'You must be signed in'; END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.election_voters ev
        WHERE ev.election_id=target_election_id AND ev.auth_user_id=current_user_id
          AND ev.registration_status='active' AND ev.email_verified_at IS NOT NULL
          AND ev.has_voted=false
    ) THEN RAISE EXCEPTION 'You are not eligible to access this ballot'; END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.elections e
        WHERE e.id=target_election_id AND e.status='voting_open'
          AND e.voting_starts_at <= pg_catalog.now()
    ) THEN RAISE EXCEPTION 'Voting is not currently open'; END IF;
    RETURN QUERY
    SELECT p.id,p.title,p.description,p.display_order,c.id,c.full_name,c.department,c.manifesto,c.photo_path,c.display_order
    FROM public.positions p
    JOIN public.candidates c ON c.position_id=p.id AND c.election_id=p.election_id
    WHERE p.election_id=target_election_id AND c.status='approved'
    ORDER BY p.display_order,c.display_order,c.full_name;
END;
$function$;

CREATE OR REPLACE FUNCTION public.start_election_manually(p_election_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_election public.elections%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL OR NOT private.is_platform_owner() THEN
        RAISE EXCEPTION 'Only the platform owner can start voting';
    END IF;
    SELECT * INTO v_election FROM public.elections WHERE id=p_election_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Election not found'; END IF;
    IF v_election.status <> 'ready_to_start' THEN
        RAISE EXCEPTION 'Election must be ready to start. Current status: %',v_election.status;
    END IF;
    IF v_election.voting_starts_at IS NULL OR pg_catalog.now()<v_election.voting_starts_at THEN
        RAISE EXCEPTION 'Voting has not reached its configured start time';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.positions p WHERE p.election_id=p_election_id) THEN
        RAISE EXCEPTION 'The election needs at least one position';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.positions p
        WHERE p.election_id=p_election_id AND NOT EXISTS (
            SELECT 1 FROM public.candidates c
            WHERE c.position_id=p.id AND c.election_id=p_election_id AND c.status='approved'
        )
    ) THEN RAISE EXCEPTION 'Every position must have at least one approved candidate'; END IF;
    UPDATE public.elections SET status='voting_open',paused_from_status=NULL,updated_at=pg_catalog.now()
    WHERE id=p_election_id;
    PERFORM private.write_audit_log('election_status_changed','election',p_election_id,
        v_election.organisation_id,p_election_id,
        pg_catalog.jsonb_build_object('previous_status','ready_to_start','new_status','voting_open','transition_source','platform_owner'));
END;
$function$;

REVOKE ALL ON FUNCTION public.start_election_manually(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.pause_election_manually(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.resume_election_manually(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.end_election_manually(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_election_manually(uuid) TO authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.pause_election_manually(uuid) TO authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.resume_election_manually(uuid) TO authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.end_election_manually(uuid) TO authenticated,service_role;
