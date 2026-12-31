import { useAuth } from "../../../auth/AuthContext";
import RolesPanel from "./RolesPanel";

/**
 * The roles of one store. `managesOrganizationRoles`: the person may edit store roles across the
 * store's organization (Platform Owner, Primary Admin, or ORG_ROLES.MANAGE there). Anyone else needs
 * ROLES.CREATE / ROLES.UPDATE in this store, and can only hand out permissions they hold themselves.
 * `ownsOrganization`: Organization Owner of this store's organization; may also use sensitive permissions.
 */
export default function StoreRoles({ store, managesOrganizationRoles, ownsOrganization = false, initialRoleId = null }) {
    const { user, permissions, activeStoreId } = useAuth();
    // The permission list belongs to the selected store, so it says nothing about any other store.
    const held = Number(activeStoreId) === Number(store.id) ? permissions : [];
    return (
        <RolesPanel
            key={store.id}
            scope="STORE"
            storeId={store.id}
            place={store.storeName}
            isPlatformOwner={user?.platformOwner === true}
            managesSensitive={user?.platformOwner === true || ownsOrganization}
            initialRoleId={initialRoleId}
            canCreate={managesOrganizationRoles || held.includes("ROLES.CREATE")}
            canUpdate={managesOrganizationRoles || held.includes("ROLES.UPDATE")}
            heldCodes={managesOrganizationRoles ? null : held}
            intro={`These roles work only in ${store.storeName}. Permissions the Platform Owner turned off for this store are not shown.`}
            emptyMessage="Create the first role for this store's staff."
        />
    );
}
