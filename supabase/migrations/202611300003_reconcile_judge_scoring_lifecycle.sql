DO $migration$
DECLARE
    v_definition text;
BEGIN
    v_definition := pg_get_functiondef('public.configure_election_results(uuid,text,numeric,numeric)'::regprocedure);
    v_definition := replace(
        v_definition,
        $old$IF v_election_status NOT IN ('draft', 'scheduled', 'registration_open') THEN$old$,
        $new$IF v_election_status NOT IN ('draft', 'scheduled', 'registration_open', 'ready_to_start') THEN$new$
    );
    IF position($needle$'ready_to_start'$needle$ in v_definition) = 0 THEN
        RAISE EXCEPTION 'Could not reconcile configure_election_results status gate';
    END IF;
    EXECUTE v_definition;

    v_definition := pg_get_functiondef('public.configure_position_judging(uuid,uuid,boolean,text,numeric,numeric)'::regprocedure);
    v_definition := replace(
        v_definition,
        $old$IF v_election_status NOT IN ('draft', 'scheduled', 'registration_open') THEN$old$,
        $new$IF v_election_status NOT IN ('draft', 'scheduled', 'registration_open', 'ready_to_start') THEN$new$
    );
    IF position($needle$'ready_to_start'$needle$ in v_definition) = 0 THEN
        RAISE EXCEPTION 'Could not reconcile configure_position_judging status gate';
    END IF;
    EXECUTE v_definition;

    v_definition := pg_get_functiondef('public.enter_judge_score(uuid,uuid,uuid,numeric)'::regprocedure);
    v_definition := replace(
        v_definition,
        $old$IF v_election_status NOT IN ('voting_open', 'collating') THEN
        RAISE EXCEPTION 'Judge scores can only be entered during voting or collation';
    END IF;

    IF v_election_status = 'voting_open'
       AND (v_voting_ends_at IS NULL OR NOW() > v_voting_ends_at) THEN
        RAISE EXCEPTION 'The election scoring deadline has passed';
    END IF;$old$,
        $new$IF v_election_status <> 'collating' THEN
        RAISE EXCEPTION 'Judge scores can only be entered during collation';
    END IF;$new$
    );
    IF position($needle$v_election_status <> 'collating'$needle$ in v_definition) = 0 THEN
        RAISE EXCEPTION 'Could not reconcile enter_judge_score lifecycle gate';
    END IF;
    EXECUTE v_definition;
END
$migration$;