/**
 * Held POS bills live in localStorage, scoped by user and store, so a bill held in one store (or by one
 * user on a shared terminal) never appears in another. Without a store there is nothing to read or write.
 *
 * The former unscoped key ("pos_held_payments") is no longer read: its entries carry no store, so they
 * cannot be shown safely in any store context. It is left in place, not deleted.
 */
const PREFIX = "pos_held_payments";

export const heldPaymentsKey = (userId, storeId) => {
    if (storeId == null || storeId === "") return null;
    return `${PREFIX}:${userId ?? "anonymous"}:${storeId}`;
};

export const readHeldPayments = (userId, storeId) => {
    const key = heldPaymentsKey(userId, storeId);
    if (!key) return [];
    try {
        const list = JSON.parse(localStorage.getItem(key) || "[]");
        return Array.isArray(list) ? list : [];
    } catch {
        return [];
    }
};

export const writeHeldPayments = (userId, storeId, list) => {
    const key = heldPaymentsKey(userId, storeId);
    if (!key) return;
    localStorage.setItem(key, JSON.stringify(Array.isArray(list) ? list : []));
};
