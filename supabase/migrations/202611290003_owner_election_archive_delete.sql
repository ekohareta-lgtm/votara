-- VOTARA: owner archive, restore and permanent deletion.
-- Archive preserves all election data and publication snapshots.
-- Permanent deletion is explicit and writes a durable audit event first.

ALTER TABLE public.elections
    DROP CONSTRAINT IF EXISTS elections_status_check;

ALTER TABLE public.elections
    ADD CONSTRAINT elections_status_check
    CHECK (status = ANY (ARRAY['draft'::text, 'scheduled'::text, 'registration_open'::text, 'voting_open'::text, 'collating'::text, 'published'::text, 'cancelled'::text, 'archived'::text]));

ALTER TABLE public.elections
    ADD COLUMN IF NOT EXISTS is_archived boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS archived_at timestamptz,
    ADD COLUMN IF NOT EXISTS archived_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS archived_previous_status text;

CREATE INDEX IF NOT EXISTS elections_active_created_idx
    ON public.elections (organisation_id, created_at DESC)
    WHERE is_archived = false;


-- Archived elections must never appear in the public election directory.
CREATE OR REPLACE FUNCTION public.get_public_elections()
RETURNS TABLE(
    id uuid,
    title text,
    description text,
    registration_closes_at timestamptz,
    voting_starts_at timestamptz,
    organisation_name text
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
        o.name AS organisation_name
    FROM public.elections e
    LEFT JOIN public.organisations o
        ON o.id = e.organisation_id
    WHERE e.is_public = true
      AND e.is_archived = false
    ORDER BY e.created_at DESC;
$function$;

-- Tenant administrators remain restricted to unused, active draft elections.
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

    SELECT * INTO v_election
    FROM public.elections
    WHERE id = p_election_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Election not found';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.organisation_members om
        WHERE om.organisation_id = v_election.organisation_id
          AND om.user_id = auth.uid()
          AND om.role = 'tenant_admin'
    ) THEN
        RAISE EXCEPTION 'Only a tenant administrator for this organisation can delete this draft';
    END IF;

    IF v_election.status <> 'draft' OR v_election.is_archived THEN
        RAISE EXCEPTION 'Tenant administrators can only delete active draft elections';
    END IF;

    IF EXISTS (SELECT 1 FROM public.election_voters WHERE election_id = p_election_id)
       OR EXISTS (SELECT 1 FROM public.ballots WHERE election_id = p_election_id)
       OR EXISTS (SELECT 1 FROM public.judge_scores WHERE election_id = p_election_id)
       OR EXISTS (SELECT 1 FROM public.election_result_publications WHERE election_id = p_election_id) THEN
        RAISE EXCEPTION 'This draft contains election records and cannot be deleted by a tenant administrator';
    END IF;

    INSERT INTO public.audit_logs (
        organisation_id, election_id, actor_user_id, action, target_type, target_id, details
    ) VALUES (
        v_election.organisation_id, p_election_id, auth.uid(),
        'draft_election_deleted', 'election', p_election_id,
        jsonb_build_object('election_title', v_election.title, 'previous_status', v_election.status)
    );

    DELETE FROM public.elections WHERE id = p_election_id;

    RETURN jsonb_build_object(
        'success', true,
        'election_id', p_election_id,
        'election_title', v_election.title
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.delete_draft_election(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_draft_election(uuid) TO authenticated;

-- Platform-owner-only lifecycle management. Supported actions: archive, restore, delete.
CREATE OR REPLACE FUNCTION public.owner_manage_election(
    p_election_id uuid,
    p_action text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_election public.elections%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL OR NOT private.is_platform_owner() THEN
        RAISE EXCEPTION 'Only the platform owner can manage or delete elections';
    END IF;

    IF p_action IS NULL OR p_action NOT IN ('archive', 'restore', 'delete') THEN
        RAISE EXCEPTION 'Unsupported election action';
    END IF;

    SELECT * INTO v_election
    FROM public.elections
    WHERE id = p_election_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Election not found';
    END IF;

    IF p_action = 'archive' THEN
        IF v_election.is_archived THEN
            RAISE EXCEPTION 'This election is already archived';
        END IF;

        UPDATE public.elections
        SET is_archived = true,
            archived_at = now(),
            archived_by = auth.uid(),
            archived_previous_status = status,
            status = 'archived',
            updated_at = now()
        WHERE id = p_election_id;

        INSERT INTO public.audit_logs (
            organisation_id, election_id, actor_user_id, action, target_type, target_id, details
        ) VALUES (
            v_election.organisation_id, p_election_id, auth.uid(),
            'election_archived', 'election', p_election_id,
            jsonb_build_object('election_title', v_election.title, 'previous_status', v_election.status)
        );

        RETURN jsonb_build_object('success', true, 'action', p_action, 'election_id', p_election_id);
    ELSIF p_action = 'restore' THEN
        IF NOT v_election.is_archived THEN
            RAISE EXCEPTION 'This election is not archived';
        END IF;

        UPDATE public.elections
        SET is_archived = false,
            archived_at = NULL,
            archived_by = NULL,
            status = COALESCE(archived_previous_status, status),
            archived_previous_status = NULL,
            updated_at = now()
        WHERE id = p_election_id;

        INSERT INTO public.audit_logs (
            organisation_id, election_id, actor_user_id, action, target_type, target_id, details
        ) VALUES (
            v_election.organisation_id, p_election_id, auth.uid(),
            'election_restored', 'election', p_election_id,
            jsonb_build_object('election_title', v_election.title, 'status', v_election.status)
        );

        RETURN jsonb_build_object('success', true, 'action', p_action, 'election_id', p_election_id);
    END IF;

    -- audit_logs.election_id is ON DELETE SET NULL, so this audit record survives.
    INSERT INTO public.audit_logs (
        organisation_id, election_id, actor_user_id, action, target_type, target_id, details
    ) VALUES (
        v_election.organisation_id, p_election_id, auth.uid(),
        'election_permanently_deleted', 'election', p_election_id,
        jsonb_build_object(
            'election_title', v_election.title,
            'previous_status', v_election.status,
            'was_archived', v_election.is_archived,
            'deleted_at', now()
        )
    );

    -- Remove the restrictive publication snapshots and dependent records in FK-safe order.
    DELETE FROM public.election_result_publications WHERE election_id = p_election_id;
    DELETE FROM public.ballot_selections WHERE election_id = p_election_id;
    DELETE FROM public.judge_scores WHERE election_id = p_election_id;
    DELETE FROM public.election_voters WHERE election_id = p_election_id;
    DELETE FROM public.ballots WHERE election_id = p_election_id;
    DELETE FROM public.election_result_settings WHERE election_id = p_election_id;
    DELETE FROM public.candidates WHERE election_id = p_election_id;
    DELETE FROM public.positions WHERE election_id = p_election_id;
    DELETE FROM public.elections WHERE id = p_election_id;

    RETURN jsonb_build_object(
        'success', true,
        'action', p_action,
        'election_id', p_election_id,
        'election_title', v_election.title
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.owner_manage_election(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_manage_election(uuid, text) TO authenticated;


-- Registration must remain closed for archived elections, including
-- accounts that confirm their email after an election has been archived.
CREATE OR REPLACE FUNCTION public.handle_new_voter_signup()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    election_uuid UUID;
    voter_name TEXT;
    voter_phone TEXT;
    voter_department TEXT;
    voter_matric TEXT;
BEGIN
    election_uuid :=
        NULLIF(NEW.raw_user_meta_data ->> 'election_id', '')::UUID;

    -- Platform owners and other non-voter accounts are not student registrations.
    IF election_uuid IS NULL THEN
        RETURN NEW;
    END IF;

    voter_name :=
        NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data ->> 'full_name'), '');
    voter_phone :=
        NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data ->> 'phone_number'), '');
    voter_department :=
        NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data ->> 'department'), '');
    voter_matric :=
        NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data ->> 'matric_number'), '');

    IF NEW.email IS NULL
       OR voter_name IS NULL
       OR voter_phone IS NULL
       OR voter_department IS NULL
       OR voter_matric IS NULL THEN
        RAISE EXCEPTION 'Required voter registration details are missing';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.elections e
        WHERE e.id = election_uuid
          AND e.is_archived = false
          AND e.status = 'registration_open'
          AND (
              e.registration_opens_at IS NULL
              OR e.registration_opens_at <= pg_catalog.now()
          )
          AND (
              e.registration_closes_at IS NULL
              OR e.registration_closes_at > pg_catalog.now()
          )
    ) THEN
        RAISE EXCEPTION 'Registration is not open for this election';
    END IF;

    INSERT INTO public.election_voters (
        election_id, auth_user_id, full_name, email, phone_number,
        department, matric_number, registration_status
    )
    VALUES (
        election_uuid, NEW.id, voter_name, NEW.email, voter_phone,
        voter_department, voter_matric, 'pending'
    );

    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.register_for_election(
    p_election_id uuid,
    p_full_name text,
    p_phone_number text,
    p_department text,
    p_matric_number text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_user_id UUID;
    v_email TEXT;
    v_confirmed_at TIMESTAMPTZ;
    v_existing_id UUID;
    v_new_id UUID;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'You must log in before registering for an election';
    END IF;

    SELECT u.email, u.email_confirmed_at
    INTO v_email, v_confirmed_at
    FROM auth.users AS u
    WHERE u.id = v_user_id;

    IF NOT FOUND OR v_confirmed_at IS NULL THEN
        RAISE EXCEPTION 'Please verify your email before registering';
    END IF;

    IF NULLIF(pg_catalog.btrim(p_full_name), '') IS NULL
       OR NULLIF(pg_catalog.btrim(p_phone_number), '') IS NULL
       OR NULLIF(pg_catalog.btrim(p_department), '') IS NULL
       OR NULLIF(pg_catalog.btrim(p_matric_number), '') IS NULL THEN
        RAISE EXCEPTION 'All voter registration details are required';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.elections AS e
        WHERE e.id = p_election_id
          AND e.is_archived = false
          AND e.status = 'registration_open'
          AND (
              e.registration_opens_at IS NULL
              OR e.registration_opens_at <= pg_catalog.now()
          )
          AND (
              e.registration_closes_at IS NULL
              OR e.registration_closes_at > pg_catalog.now()
          )
    ) THEN
        RAISE EXCEPTION 'Registration is not open for this election';
    END IF;

    SELECT ev.id
    INTO v_existing_id
    FROM public.election_voters AS ev
    WHERE ev.election_id = p_election_id
      AND ev.auth_user_id = v_user_id;

    IF FOUND THEN
        RAISE EXCEPTION 'You are already registered for this election';
    END IF;

    INSERT INTO public.election_voters (
        election_id, auth_user_id, full_name, email, phone_number,
        department, matric_number, email_verified_at, registration_status
    )
    VALUES (
        p_election_id, v_user_id, pg_catalog.btrim(p_full_name), v_email,
        pg_catalog.btrim(p_phone_number), pg_catalog.btrim(p_department),
        pg_catalog.btrim(p_matric_number), v_confirmed_at, 'active'
    )
    RETURNING id INTO v_new_id;

    RETURN v_new_id;

EXCEPTION
    WHEN unique_violation THEN
        SELECT ev.id
        INTO v_existing_id
        FROM public.election_voters AS ev
        WHERE ev.election_id = p_election_id
          AND ev.auth_user_id = auth.uid();

        IF FOUND THEN
            RAISE EXCEPTION 'You are already registered for this election';
        END IF;

        RAISE EXCEPTION
            'This matric number is already registered for this election';
END;
$function$;

-- Email confirmation only activates a pending voter while the election
-- remains unarchived and registration is still open.
CREATE OR REPLACE FUNCTION public.activate_voter_after_email_confirmation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
    IF NEW.email_confirmed_at IS NOT NULL
       AND OLD.email_confirmed_at IS NULL THEN

        UPDATE public.election_voters ev
        SET
            email_verified_at = NEW.email_confirmed_at,
            registration_status = 'active'
        FROM public.elections e
        WHERE ev.auth_user_id = NEW.id
          AND ev.election_id = e.id
          AND ev.registration_status = 'pending'
          AND e.is_archived = false
          AND e.status = 'registration_open'
          AND (
              e.registration_opens_at IS NULL
              OR e.registration_opens_at <= pg_catalog.now()
          )
          AND (
              e.registration_closes_at IS NULL
              OR e.registration_closes_at > pg_catalog.now()
          );

    END IF;

    RETURN NEW;
END;
$function$;
