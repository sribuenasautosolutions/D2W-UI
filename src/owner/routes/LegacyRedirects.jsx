import { Navigate, useLocation, useParams } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";

/** /owner/platform-admins/:id → /owner/platform-team/:id (query string kept). */
export function PlatformAdminDetailRedirect() {
    const { id } = useParams();
    const { search } = useLocation();
    return <Navigate to={`/owner/platform-team/${encodeURIComponent(id)}${search}`} replace />;
}

/**
 * Sends the Platform Owner to `to`; everyone else keeps the old page. Rendered inside the old
 * route's own guard, so nobody reaches anything they could not reach before.
 */
export function OwnerRedirect({ to, children }) {
    const { user } = useAuth();
    if (user?.platformOwner === true) return <Navigate to={to} replace />;
    return children;
}
