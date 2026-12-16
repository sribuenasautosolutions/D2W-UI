import { useCallback, useMemo } from "react";
import { useAuth } from "../../../auth/AuthContext";
import { resolveAuthContextFlags } from "../../../utils/navigationResolver";
import { listAllOrganizations, listMyMemberships } from "../../../services/organizationService";
import { resolveOrganizationAccess } from "./organizationAccess";
import useLoad from "./useLoad";

/**
 * The organizations the caller is authorized for, and what they may do in each.
 * Owner: GET /access-control/organizations. Platform Admin: their explicit scope.
 * Others: their own ACTIVE memberships (Primary Admin, or EMPLOYEES.VIEW).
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
        return {
            memberships,
            organizations: memberships
                .filter((m) => m.status === "ACTIVE" && (m.isPrimaryAdmin === true || seesOwnMemberships))
                .map((m) => ({ id: m.organizationId, name: m.organizationName })),
        };
    }, [isPlatformOwner, isPlatformAdmin, platformScope, seesOwnMemberships]);

    const list = useLoad(loadList, "Unable to load organizations");
    const organizations = useMemo(() => list.data?.organizations || [], [list.data]);
    const memberships = list.data?.memberships;

    const accessFor = useCallback(
        (id) => resolveOrganizationAccess({ organizationId: id, flags, platformScope, memberships, hasPermission }),
        [flags, platformScope, memberships, hasPermission]
    );

    return { list, organizations, accessFor, flags, hasPermission };
}
