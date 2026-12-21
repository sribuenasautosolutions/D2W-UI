import { useCallback, useMemo } from "react";
import { useAuth } from "../../../auth/AuthContext";
import { resolveAuthContextFlags } from "../../../utils/navigationResolver";
import { listAllOrganizations, listMyMemberships, listMyOrganizationPermissions } from "../../../services/organizationService";
import { resolveOrganizationAccess } from "./organizationAccess";
import useLoad from "./useLoad";

/**
 * The organizations the caller is authorized for, and what they may do in each.
 * Owner: GET /access-control/organizations. Platform Admin: their explicit scope.
 * Others: their own ACTIVE memberships (Primary Admin, any ORG_* permission there, or EMPLOYEES.VIEW).
 * An organization id that is not in this directory must not be opened.
 */
export default function useOrganizationDirectory() {
    const { user, permissions, platformScope, hasPermission } = useAuth();
    const flags = useMemo(() => resolveAuthContextFlags({ user, permissions, platformScope }), [user, permissions, platformScope]);
    const { isPlatformOwner, isPlatformAdmin } = flags;
    const seesOwnMemberships = hasPermission("EMPLOYEES.VIEW");

    const loadList = useCallback(async () => {
        if (isPlatformOwner) return { organizations: await listAllOrganizations(), memberships: [] };
        if (isPlatformAdmin) return { organizations: platformScope?.organizations || [], memberships: [] };
        const memberships = await listMyMemberships();
        const active = memberships.filter((m) => m.status === "ACTIVE");
        const codes = await Promise.all(active.map((m) => listMyOrganizationPermissions(m.organizationId)));
        const permissionsOf = Object.fromEntries(active.map((m, i) => [String(m.organizationId), codes[i]]));
        return {
            memberships,
            permissionsOf,
            organizations: active
                .filter((m) => m.isPrimaryAdmin === true || seesOwnMemberships || permissionsOf[String(m.organizationId)].length > 0)
                .map((m) => ({ id: m.organizationId, name: m.organizationName })),
        };
    }, [isPlatformOwner, isPlatformAdmin, platformScope, seesOwnMemberships]);

    const list = useLoad(loadList, "Unable to load organizations");
    const organizations = useMemo(() => list.data?.organizations || [], [list.data]);
    const memberships = list.data?.memberships;
    const permissionsOf = list.data?.permissionsOf;

    const accessFor = useCallback(
        (id) =>
            resolveOrganizationAccess({
                organizationId: id,
                flags,
                platformScope,
                memberships,
                organizationPermissions: permissionsOf?.[String(id)],
                hasPermission,
            }),
        [flags, platformScope, memberships, permissionsOf, hasPermission]
    );

    return { list, organizations, accessFor, flags, hasPermission };
}
