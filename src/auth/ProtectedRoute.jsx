import { Navigate } from "react-router-dom";
import { useAuth } from "./AuthContext";
import { resolveAuthContextFlags } from "../utils/navigationResolver";
import { PageSkeleton } from "../components/ui/StateViews";

function ProtectedRoute({ children, requiredPermissions, requiredAllPermissions, allowOrgAdminAppointment = false, allowPrimaryAdmin = false, allowPlatformOwner = false, allowPlatformUserDirectory = false, requireFlag }) {

    const { user, permissions, platformScope, permissionsLoading, scopeLoading, storesLoading, hasAnyPermission, hasPermission } = useAuth();

    // Not logged in
    if (!user) {
        return <Navigate to="/login" replace />;
    }

    // P1: Platform Owner is NOT exempt from route permissions. Administrative authority does not
    // imply operational permissions; the backend-provided permission list (which includes the
    // Platform Owner's administrative permissions and any explicitly assigned store permissions
    // for the selected store) is the single source of truth here, exactly as on the backend.

    if (permissionsLoading || scopeLoading || storesLoading) {
        return <PageSkeleton />;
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
    // Narrow, opt-in exception (Organization Admin and Product Approval routes): an active
    // Organization Primary Admin enters through its organization-admin authority (backend re-checks).
    const primaryAdminAllowed =
        allowPrimaryAdmin === true && routeFlags.isActivePrimaryAdmin === true;

    if (hasPermissionRestriction) {
        // Opt-in (Product Approval and Users): the Platform Owner's authority needs no listed permission.
        const platformOwnerAllowed = allowPlatformOwner === true && routeFlags.isPlatformOwner === true;
        // Opt-in (Users): a scoped Platform Admin with STORES.VIEW or STORE_ACCESS.MANAGE.
        const userDirectoryAllowed =
            allowPlatformUserDirectory === true && routeFlags.canViewPlatformUserDirectory === true;

        if (!permissionAllowed && !appointmentAllowed && !primaryAdminAllowed && !platformOwnerAllowed
            && !userDirectoryAllowed) {
            return <Navigate to="/unauthorized" replace />;
        }
    }

    // Store RBAC F1: routes whose page needs several permissions together (for example POS
    // checkout: SALES.CREATE and SALES.PAYMENT) list them here; every one is required. No
    // appointment / primary-admin exception applies. The backend still authorizes every call.
    if (Array.isArray(requiredAllPermissions) && requiredAllPermissions.length > 0
        && !requiredAllPermissions.every((code) => hasPermission(code))) {
        return <Navigate to="/unauthorized" replace />;
    }

    // Routes gated by a scope rule (not a single permission) name the resolver flag that must be true.
    if (requireFlag && routeFlags[requireFlag] !== true) {
        return <Navigate to="/unauthorized" replace />;
    }

    // If no permission restriction, allow authenticated users through
    // (public routes and unprotected areas handle their own logic)

    return children;
}

export default ProtectedRoute;
