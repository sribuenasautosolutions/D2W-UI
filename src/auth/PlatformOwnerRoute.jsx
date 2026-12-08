import { Navigate } from "react-router-dom";
import { useAuth } from "./AuthContext";

function PlatformOwnerRoute({ children }) {
    const { user } = useAuth();

    // Not logged in
    if (!user) {
        return <Navigate to="/login" replace />;
    }

    // Must be Platform Owner
    if (!user.platformOwner) {
        return <Navigate to="/unauthorized" replace />;
    }

    return children;
}

export default PlatformOwnerRoute;