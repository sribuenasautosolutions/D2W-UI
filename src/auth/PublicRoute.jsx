import { Navigate } from "react-router-dom";
import { useAuth } from "./AuthContext";
import { resolveWorkspaceHome } from "../utils/navigationResolver";

function PublicRoute({ children }) {
    const {
        user,
        permissions,
        activeStoreId,
        platformScope,
        accessibleStores,
        permissionsLoading,
        scopeLoading,
        storesLoading,
    } = useAuth();

    if (user) {
        if (permissionsLoading || scopeLoading || storesLoading) {
            return <div role="status" style={{ padding: "24px", textAlign: "center" }}>Loading workspace…</div>;
        }

        const target = resolveWorkspaceHome({
            user,
            permissions,
            activeStoreId,
            platformScope,
            accessibleStores,
        });

        return <Navigate to={target} replace />;
    }

    return children;
}

export default PublicRoute;
