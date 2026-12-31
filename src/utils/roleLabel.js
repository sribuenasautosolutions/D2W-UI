/**
 * The role shown under the signed-in person's name: the one that applies in the selected store.
 * A label only: never used for authorization or routing.
 */
export function roleLabelOf({ user, flags = {}, activeStoreId, accessibleStores = [], storesLoading = false }) {
    if (flags.isPlatformOwner) return "Platform Owner";
    if (flags.isPlatformAdmin) return "Platform Admin";

    const store = activeStoreId != null && accessibleStores.find((s) => String(s.id) === String(activeStoreId));
    if (Array.isArray(store?.roleNames)) {
        const ownsIt = (user?.organizationMemberships || []).some(
            (m) => m.status === "ACTIVE" && m.isPrimaryAdmin && String(m.organizationId) === String(store.organizationId)
        );
        if (ownsIt) return "Organization Owner";
        return store.roleNames.join(", ") || "No role in this store";
    }
    // The stores are on their way: show nothing rather than another store's role.
    if (activeStoreId != null && storesLoading) return "";
    return flags.isActivePrimaryAdmin ? "Organization Owner" : user?.role || "User";
}
