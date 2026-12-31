import { useAuth } from "../../auth/AuthContext";
import PageHeader from "../../components/ui/PageHeader";
import { EmptyState } from "../../components/ui/StateViews";
import StoreRoles from "../components/roles/StoreRoles";

/**
 * Store roles of the store that is open now (/store/roles). Platform roles live under Platform team
 * and organization roles in each organization's own page.
 */
function RoleManagementPage() {
    const { user, permissions, platformScope, accessibleStores, activeStoreId } = useAuth();
    const isPlatformOwner = user?.platformOwner === true;
    const stores = platformScope?.authorized === true && !isPlatformOwner ? platformScope.stores || [] : accessibleStores || [];
    const store = stores.find((s) => Number(s.id) === Number(activeStoreId)) || null;
    const isPrimaryAdmin = (user?.organizationMemberships || []).some(
        (m) => m.status === "ACTIVE" && m.isPrimaryAdmin === true && String(m.organizationId) === String(store?.organizationId)
    );

    return (
        <div className="ui-page">
            <PageHeader title="Store roles" subtitle="A role is a named set of permissions you give to this store's staff" />
            {store ? (
                <StoreRoles store={store} ownsOrganization={isPrimaryAdmin} managesOrganizationRoles={isPlatformOwner || isPrimaryAdmin || permissions.includes("ORG_ROLES.MANAGE")} />
            ) : (
                <EmptyState title="Choose a store" message="Pick a store at the top of the page to see its roles." />
            )}
        </div>
    );
}

export default RoleManagementPage;
