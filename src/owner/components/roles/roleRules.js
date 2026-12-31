/*
 * Which permissions the role form offers. The server checks every change again.
 * managesSensitive: Platform Owner, or the Organization Owner of the store's organization.
 */
export function mayPutInRole(permission, { scope, managesSensitive = false, heldCodes = null }) {
    // Platform Owner may put sensitive STORE permissions in an ORGANIZATION or STORE role.
    // Sensitive ORGANIZATION permissions (e.g. STORE_PERMANENT_DELETE) remain blocked on org roles.
    if (permission.sensitive) {
        const allowed = managesSensitive && permission.scope === "STORE" && (scope === "STORE" || scope === "ORGANIZATION");
        if (!allowed) return false;
    }
    return !heldCodes || heldCodes.includes(permission.code);
}

/** The stores a shared role can still be added to. The server decides the rest and says why it skips one. */
export const storesWithoutTemplate = (stores, template) =>
    stores.filter((store) => !template.stores.some((copy) => String(copy.storeId) === String(store.id)));

/** What happens with this shared role when a store is created. The server decides; keep the two names as there. */
export function newStoreHint({ name, active }) {
    if (!active) return "Switched off, so new stores do not get it.";
    if (["manager", "employee"].includes(name.trim().toLowerCase())) {
        return `Every new store already starts with its own ${name} role, so this one is not added to it automatically.`;
    }
    return "New stores get this role automatically, with these permissions. Stores that already have it do not change.";
}
