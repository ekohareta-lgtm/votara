DO $migration$
DECLARE
    v_definition text;
BEGIN
    -- A voting session cannot start until its result calculation is explicitly configured.
    v_definition := pg_get_functiondef('public.start_election_manually(uuid)'::regprocedure);
    v_definition := replace(
        v_definition,
        $old$    IF NOT EXISTS (SELECT 1 FROM public.positions p WHERE p.election_id=p_election_id) THEN$old$,
        $new$    IF NOT EXISTS (
        SELECT 1 FROM public.election_result_settings s
        WHERE s.election_id = p_election_id
          AND s.calculation_method IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'Configure the election result calculation method before starting voting';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.election_result_settings s
        WHERE s.election_id = p_election_id
          AND s.calculation_method <> 'student_only'
    ) AND NOT EXISTS (
        SELECT 1 FROM public.position_judging_rules r
        JOIN public.positions p ON p.id = r.position_id
        WHERE p.election_id = p_election_id
          AND r.judging_enabled = TRUE
    ) THEN
        RAISE EXCEPTION 'Enable judging for at least one position before starting voting';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.positions p WHERE p.election_id=p_election_id) THEN$new$
    );
    IF position($needle$Configure the election result calculation method before starting voting$needle$ in v_definition) = 0 THEN
        RAISE EXCEPTION 'Could not add pre-start result configuration validation';
    END IF;
    EXECUTE v_definition;

    -- Permit recovery of a collating election if it entered that state before setup was saved.
    -- Recovery is locked once an official publication snapshot exists.
    v_definition := pg_get_functiondef('public.configure_election_results(uuid,text,numeric,numeric)'::regprocedure);
    v_definition := replace(
        v_definition,
        $old$IF v_election_status NOT IN ('draft', 'scheduled', 'registration_open', 'ready_to_start') THEN
        RAISE EXCEPTION 'Result settings cannot be changed after voting opens';
    END IF;$old$,
        $new$IF v_election_status NOT IN ('draft', 'scheduled', 'registration_open', 'ready_to_start')
       AND NOT (
           v_election_status = 'collating'
           AND NOT EXISTS (
               SELECT 1 FROM public.election_result_publications p
               WHERE p.election_id = p_election_id
           )
       ) THEN
        RAISE EXCEPTION 'Result settings can only be changed before voting or during unpublished collation';
    END IF;$new$
    );
    IF position($needle$during unpublished collation$needle$ in v_definition) = 0 THEN
        RAISE EXCEPTION 'Could not add result-settings recovery window';
    END IF;
    EXECUTE v_definition;

    v_definition := pg_get_functiondef('public.configure_position_judging(uuid,uuid,boolean,text,numeric,numeric)'::regprocedure);
    v_definition := replace(
        v_definition,
        $old$IF v_election_status NOT IN ('draft', 'scheduled', 'registration_open', 'ready_to_start') THEN
        RAISE EXCEPTION 'Judging rules cannot be changed after voting opens';
    END IF;$old$,
        $new$IF v_election_status NOT IN ('draft', 'scheduled', 'registration_open', 'ready_to_start')
       AND NOT (
           v_election_status = 'collating'
           AND NOT EXISTS (
               SELECT 1 FROM public.election_result_publications p
               WHERE p.election_id = p_election_id
           )
       ) THEN
        RAISE EXCEPTION 'Judging rules can only be changed before voting or during unpublished collation';
    END IF;$new$
    );
    IF position($needle$during unpublished collation$needle$ in v_definition) = 0 THEN
        RAISE EXCEPTION 'Could not add judging-rule recovery window';
    END IF;
    EXECUTE v_definition;
END
$migration$;
