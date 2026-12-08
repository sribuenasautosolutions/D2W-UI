import { Navigate } from "react-router-dom";
import { useAuth } from "./AuthContext";
import { resolveAuthContextFlags } from "../utils/navigationResolver";

function ProtectedRoute({ children, requiredPermissions, allowOrgAdminAppointment = false, allowPrimaryAdmin = false }) {

    const { user, permissions, platformScope, permissionsLoading, scopeLoading, storesLoading, hasAnyPermission } = useAuth();

    // Not logged in
    if (!user) {
        return <Navigate to="/login" replace />;
    }

    // P1: Platform Owner is NOT exempt from route permissions. Administrative authority does not
    // imply operational permissions; the backend-provided permission list (which includes the
    // Platform Owner's administrative permissions and any explicitly assigned store permissions
    // for the selected store) is the single source of truth here, exactly as on the backend.

    if (permissionsLoading || scopeLoading || storesLoading) {
        return <div role="status" style={{ padding: "24px", textAlign: "center" }}>Loading permissions…</div>;
    }

    const hasPermissionRestriction =
        Array.isArray(requiredPermissions) && requiredPermissions.length > 0;

    const permissionAllowed =
        hasPermissionRestriction && hasAnyPermission(requiredPermissions);

    // Configurable RBAC: Permission restriction is primary and mandatory.
    // If permission restriction is present, the user must hold at least one required permission.
    // Narrow, opt-in exception used only by the Organization Admin route: an ACTIVE Platform Admin
    // with appointment delegation and an active organization scope may open the appointment view.
    // The backend still authorizes every read and the appointment itself.
    const routeFlags = resolveAuthContextFlags({ user, permissions, platformScope });
    const appointmentAllowed =
        allowOrgAdminAppointment === true && routeFlags.canAppointOrgAdmins === true;
    // Narrow, opt-in exception used only by the Organization Admin route: an active Organization
    // Primary Admin enters through its organization-admin authority (backend re-checks every call).
    const primaryAdminAllowed =
        allowPrimaryAdmin === true && routeFlags.isActivePrimaryAdmin === true;

    if (hasPermissionRestriction) {
        if (!permissionAllowed && !appointmentAllowed && !primaryAdminAllowed) {
            return <Navigate to="/unauthorized" replace />;
        }
    }

    // If no permission restriction, allow authenticated users through
    // (public routes and unprotected areas handle their own logic)

    return children;
}

export default ProtectedRoute;
