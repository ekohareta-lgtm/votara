-- Lock email confirmation for the FAMEDSSA Elections 2026 registration cohort
-- after its registration window closes. This is intentionally scoped to this
-- election only; other VOTARA elections keep their existing verification flow.

CREATE OR REPLACE FUNCTION public.prevent_late_voter_email_confirmation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
    IF OLD.email_confirmed_at IS NULL
       AND NEW.email_confirmed_at IS NOT NULL
       AND EXISTS (
           SELECT 1
           FROM public.election_voters AS ev
           JOIN public.elections AS e
             ON e.id = ev.election_id
           WHERE ev.auth_user_id = NEW.id
             AND ev.election_id = '4418e4d6-0126-4d21-a1f3-ccc8b8568b87'::uuid
             AND ev.registration_status = 'pending'
             AND (
                 e.status <> 'registration_open'
                 OR (
                     e.registration_closes_at IS NOT NULL
                     AND e.registration_closes_at <= pg_catalog.now()
                 )
             )
       ) THEN
        RAISE EXCEPTION
            'Email verification is closed for FAMEDSSA Elections 2026 because voter registration has ended.'
            USING ERRCODE = 'P0001';
    END IF;

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS on_auth_user_email_confirmation_cutoff ON auth.users;

CREATE TRIGGER on_auth_user_email_confirmation_cutoff
BEFORE UPDATE OF email_confirmed_at ON auth.users
FOR EACH ROW
WHEN (
    OLD.email_confirmed_at IS NULL
    AND NEW.email_confirmed_at IS NOT NULL
)
EXECUTE FUNCTION public.prevent_late_voter_email_confirmation();
