-- VOTARA: platform-owner removal of tenant-admin access.
-- This removes the organisation membership, not the underlying Supabase Auth account.
-- The final tenant administrator for an organisation is protected from accidental removal.

CREATE OR REPLACE FUNCTION public.remove_tenant_admin(
    p_membership_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_membership public.organisation_members%ROWTYPE;
    v_remaining_admins integer;
BEGIN
    IF auth.uid() IS NULL OR NOT private.is_platform_owner() THEN
        RAISE EXCEPTION 'Only the platform owner can remove tenant-admin access';
    END IF;

    SELECT *
    INTO v_membership
    FROM public.organisation_members
    WHERE id = p_membership_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Administrator assignment not found';
    END IF;

    IF v_membership.role <> 'tenant_admin' THEN
        RAISE EXCEPTION 'This action only removes tenant-admin assignments';
    END IF;

    -- Serialize admin removals within this organisation so two concurrent
    -- requests cannot both remove each other's membership and leave no admin.
    PERFORM 1
    FROM public.organisations
    WHERE id = v_membership.organisation_id
    FOR UPDATE;

    SELECT COUNT(*)::integer
    INTO v_remaining_admins
    FROM public.organisation_members
    WHERE organisation_id = v_membership.organisation_id
      AND role = 'tenant_admin'
      AND id <> p_membership_id;

    IF v_remaining_admins = 0 THEN
        RAISE EXCEPTION 'Cannot remove the last tenant administrator. Assign another tenant administrator first.';
    END IF;

    DELETE FROM public.organisation_members
    WHERE id = p_membership_id;

    PERFORM private.write_audit_log(
        'tenant_admin_access_removed',
        'organisation_member',
        v_membership.organisation_id,
        NULL,
        p_membership_id,
        jsonb_build_object(
            'removed_user_id', v_membership.user_id,
            'removed_role', v_membership.role
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'membership_id', p_membership_id,
        'removed_user_id', v_membership.user_id
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.remove_tenant_admin(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.remove_tenant_admin(uuid) TO authenticated;
