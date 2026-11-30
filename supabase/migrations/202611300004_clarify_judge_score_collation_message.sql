DO $migration$
DECLARE
    v_definition text;
BEGIN
    v_definition := pg_get_functiondef('public.enter_judge_score(uuid,uuid,uuid,numeric)'::regprocedure);
    v_definition := replace(
        v_definition,
        $old$Judge scores can only be entered during voting or collation$old$,
        $new$Judge scores can only be entered during collation$new$
    );
    IF position($needle$Judge scores can only be entered during voting or collation$needle$ in v_definition) > 0 THEN
        RAISE EXCEPTION 'Could not update judge score validation message';
    END IF;
    EXECUTE v_definition;
END
$migration$;