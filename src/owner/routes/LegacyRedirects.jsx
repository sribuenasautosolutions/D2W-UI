import { Navigate, useLocation, useParams } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { resolveAuthContextFlags } from "../../utils/navigationResolver";

/** /owner/platform-admins/:id → /owner/platform-team/:id (query string kept). */
export function PlatformAdminDetailRedirect() {
    const { id } = useParams();
    const { search } = useLocation();
    return <Navigate to={`/owner/platform-team/${encodeURIComponent(id)}${search}`} replace />;
}

/** /owner/roles used to mix every level. Each caller goes to the roles they can open. */
export function RolesRedirect() {
    const { user, permissions, platformScope, activeStoreId, accessibleStores } = useAuth();
    const flags = resolveAuthContextFlags({ user, permissions, platformScope, activeStoreId, accessibleStores });
    if (flags.canManageSystemRoles) return <Navigate to="/owner/platform-team/roles" replace />;
    if (flags.canViewOrganizationWorkspace && !flags.canAccessOperationalStore) return <Navigate to="/owner/organizations" replace />;
    return <Navigate to="/store/roles" replace />;
}

/** /owner/organization-admin was replaced by the organization pages; anyone without them manages people in Users. */
export function OrganizationAdminRedirect() {
    const { user, permissions, platformScope } = useAuth();
    const flags = resolveAuthContextFlags({ user, permissions, platformScope });
    return <Navigate to={flags.canViewOrganizationWorkspace ? "/owner/organizations" : "/owner/users"} replace />;
}

/**
 * Sends the Platform Owner to `to`; everyone else sees `children`. Rendered inside the old
 * route's own guard, so nobody reaches anything they could not reach before.
 */
export function OwnerRedirect({ to, children }) {
    const { user } = useAuth();
    if (user?.platformOwner === true) return <Navigate to={to} replace />;
    return children;
}
