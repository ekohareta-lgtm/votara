-- Automatically advance elections through their scheduled lifecycle.
-- The existing pg_cron job previously only closed elections. This replaces
-- that command with a single idempotent lifecycle processor.

CREATE OR REPLACE FUNCTION private.process_election_lifecycle()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_election RECORD;
    v_now timestamptz := pg_catalog.now();
    v_new_status text;
    v_transition_count integer := 0;
BEGIN
    FOR v_election IN
        SELECT
            e.id,
            e.organisation_id,
            e.status,
            e.registration_opens_at,
            e.registration_closes_at,
            e.voting_starts_at,
            e.voting_ends_at
        FROM public.elections AS e
        WHERE e.is_archived = false
          AND (
              (
                  e.status = 'scheduled'
                  AND e.registration_opens_at IS NOT NULL
                  AND e.registration_closes_at IS NOT NULL
                  AND e.registration_opens_at <= v_now
                  AND e.registration_closes_at > v_now
              )
              OR
              (
                  e.status = 'registration_open'
                  AND e.registration_closes_at IS NOT NULL
                  AND e.voting_starts_at IS NOT NULL
                  AND e.voting_ends_at IS NOT NULL
                  AND e.registration_closes_at <= v_now
                  AND e.voting_starts_at <= v_now
                  AND e.voting_ends_at > v_now
              )
              OR
              (
                  e.status = 'voting_open'
                  AND e.voting_ends_at IS NOT NULL
                  AND e.voting_ends_at <= v_now
              )
          )
        ORDER BY e.registration_opens_at NULLS LAST, e.id
        FOR UPDATE SKIP LOCKED
    LOOP
        v_new_status := NULL;

        IF v_election.status = 'scheduled' THEN
            v_new_status := 'registration_open';

        ELSIF v_election.status = 'registration_open' THEN
            -- Do not open voting until every position has at least one
            -- approved candidate. The next cron run retries if setup is incomplete.
            IF EXISTS (
                SELECT 1
                FROM public.positions AS p
                WHERE p.election_id = v_election.id
            )
            AND NOT EXISTS (
                SELECT 1
                FROM public.positions AS p
                WHERE p.election_id = v_election.id
                  AND NOT EXISTS (
                      SELECT 1
                      FROM public.candidates AS c
                      WHERE c.position_id = p.id
                        AND c.election_id = v_election.id
                        AND c.status = 'approved'
                  )
            ) THEN
                v_new_status := 'voting_open';
            END IF;

        ELSIF v_election.status = 'voting_open' THEN
            v_new_status := 'collating';
        END IF;

        IF v_new_status IS NOT NULL THEN
            UPDATE public.elections
            SET status = v_new_status,
                updated_at = v_now
            WHERE id = v_election.id
              AND status = v_election.status;

            IF FOUND THEN
                PERFORM private.write_audit_log(
                    'election_status_changed',
                    'election',
                    v_election.id,
                    v_election.organisation_id,
                    v_election.id,
                    pg_catalog.jsonb_build_object(
                        'previous_status', v_election.status,
                        'new_status', v_new_status,
                        'transition_source', 'scheduled_lifecycle'
                    )
                );
                v_transition_count := v_transition_count + 1;
            END IF;
        END IF;
    END LOOP;

    RETURN v_transition_count;
END;
$function$;

-- This is an internal scheduler function, not a public API endpoint.
REVOKE ALL ON FUNCTION private.process_election_lifecycle() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.process_election_lifecycle() FROM anon;
REVOKE ALL ON FUNCTION private.process_election_lifecycle() FROM authenticated;

DO $block$
DECLARE
    v_job_id bigint;
BEGIN
    SELECT j.jobid
    INTO v_job_id
    FROM cron.job AS j
    WHERE j.command ILIKE '%close_expired_elections%'
    ORDER BY j.jobid
    LIMIT 1;

    IF v_job_id IS NOT NULL THEN
        PERFORM cron.alter_job(
            job_id := v_job_id,
            schedule := '* * * * *',
            command := 'SELECT private.process_election_lifecycle();',
            active := true
        );
    ELSIF NOT EXISTS (
        SELECT 1
        FROM cron.job AS j
        WHERE j.command ILIKE '%process_election_lifecycle%'
    ) THEN
        PERFORM cron.schedule(
            'votara-election-lifecycle',
            '* * * * *',
            'SELECT private.process_election_lifecycle();'
        );
    END IF;
END;
$block$;
