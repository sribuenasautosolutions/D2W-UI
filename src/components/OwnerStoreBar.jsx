import { useLocation } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { isPlatformPath, useOwnerOrganizations, useOwnerStoreSwitch } from "../utils/ownerWorkspace";

/** Platform Owner inside a store: which store this is, and the way out. Shown on every screen size. */
export default function OwnerStoreBar() {
    const { user, activeStoreId, accessibleStores } = useAuth();
    const { pathname } = useLocation();
    const organizations = useOwnerOrganizations();
    const { backToPlatform } = useOwnerStoreSwitch();

    if (user?.platformOwner !== true || activeStoreId == null || isPlatformPath(pathname)) return null;

    const store = (accessibleStores || []).find((s) => Number(s.id) === Number(activeStoreId));
    const organization = organizations.find((o) => String(o.id) === String(store?.organizationId));

    return (
        <div className="store-bar" role="region" aria-label="Open store">
            <button type="button" className="store-bar__back" onClick={() => backToPlatform(store?.organizationId)}>
                <ArrowLeft size={16} aria-hidden="true" /> Back to Platform
            </button>
            <span className="store-bar__name">
                {[store?.storeName, organization?.name].filter(Boolean).join(" · ")}
            </span>
        </div>
    );
}
