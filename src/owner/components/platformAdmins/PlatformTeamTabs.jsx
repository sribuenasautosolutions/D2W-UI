import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../../auth/AuthContext";

/** People (Platform Owner only), Platform roles, and the permission catalogue. */
export default function PlatformTeamTabs() {
    const { user, hasPermission } = useAuth();
    const { pathname } = useLocation();
    const navigate = useNavigate();
    const isPlatformOwner = user?.platformOwner === true;
    const tabs = [
        isPlatformOwner && ["/owner/platform-team", "People"],
        ["/owner/platform-team/roles", "Platform roles"],
        (isPlatformOwner || hasPermission("PERMISSIONS.VIEW")) && ["/owner/platform-team/roles/permissions", "All permissions"],
    ].filter(Boolean);

    if (tabs.length < 2) return null;
    return (
        <div className="ui-tabs ui-tabs--page" role="tablist" aria-label="Platform team sections">
            {tabs.map(([path, label]) => (
                <button key={path} type="button" role="tab" aria-selected={pathname === path} onClick={() => navigate(path)}>
                    {label}
                </button>
            ))}
        </div>
    );
}
