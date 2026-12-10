/* Screen wording for roles and permissions. The permission codes themselves are never changed. */

export const SCOPE_LABELS = { SYSTEM: "Platform", ORGANIZATION: "Organization", STORE: "Store" };

const MODULE_LABELS = { PURCHASE_ORDERS: "Purchases" };
const MODULE_ORDER = ["DASHBOARD", "SALES", "INVENTORY", "PURCHASE_ORDERS", "LEADS", "CUSTOMERS", "EMPLOYEES", "ROLES"];
const ACTION_ORDER = ["VIEW", "CREATE", "UPDATE", "APPROVE", "MANAGE"];

export const words = (value = "") => {
    const text = String(value);
    if (!/[_.]/.test(text) && text !== text.toUpperCase()) return text;
    return text
        .toLowerCase()
        .split(/[_.\s]+/)
        .filter(Boolean)
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" ");
};

const moduleKey = (p) => String(p.module || p.code.split(".")[0] || "OTHER").toUpperCase();
const actionKey = (p) => String(p.action || p.code.split(".").pop()).toUpperCase();
const rank = (order, key) => (order.includes(key) ? order.indexOf(key) : order.length);

/** Groups permissions by module, everyday modules and actions first. */
export function groupByModule(permissions) {
    const groups = new Map();
    for (const permission of permissions) {
        const key = moduleKey(permission);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push({ ...permission, label: words(actionKey(permission)) });
    }
    return [...groups.entries()]
        .sort(([a], [b]) => rank(MODULE_ORDER, a) - rank(MODULE_ORDER, b) || a.localeCompare(b))
        .map(([key, items]) => ({
            key,
            label: MODULE_LABELS[key] || words(key),
            items: items.sort(
                (a, b) => rank(ACTION_ORDER, actionKey(a)) - rank(ACTION_ORDER, actionKey(b)) || a.label.localeCompare(b.label)
            ),
        }));
}

/** Catalogue permissions a role of this scope can be measured against. */
export const permissionsForScope = (permissions, scope) =>
    scope === "SYSTEM" ? permissions : permissions.filter((p) => p.scope !== "SYSTEM");
