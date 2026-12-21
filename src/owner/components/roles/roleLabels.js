/* Screen wording for roles and permissions. The permission codes themselves are never changed. */

export const SCOPE_LABELS = { SYSTEM: "Platform", ORGANIZATION: "Organization", STORE: "Store" };

const MODULE_LABELS = {
    EMPLOYEES: "Staff",
    PURCHASE_ORDERS: "Purchases",
    LOCAL_PRODUCTS: "Store products",
    GOODS_RECEIPTS: "Goods receipts",
    STORE_PERMISSIONS: "Store permission limits",
    WHATSAPP: "WhatsApp",
    ADMIN: "Permanent deletion",
    ORG_STORES: "Stores",
    ORG_MEMBERS: "Members",
    ORG_STORE_ACCESS: "Store access",
    ORG_ROLES: "Store roles",
    ORG_REPORTS: "Reports",
    ORG_ACTIVITY: "Activity history",
};
// The catalogue description is the label; these are the ones that read badly or repeat each other.
const PERMISSION_LABELS = {
    INVOICE_PERMANENT_DELETE: "Permanently delete invoices",
    "EMPLOYEES.VIEW": "View staff",
    "CATALOGUE.VIEW": "View the product catalogue",
    "REPORTS.VIEW": "View reports",
    "PURCHASE_ORDERS.PAYMENT_VERIFY": "Verify purchase order payments",
    "SALESPERSONS.MANAGE": "Add salespersons",
};
// In the catalogue, but the server checks them nowhere, so granting them would change nothing.
const UNUSED_CODES = new Set(["STORE_PERMANENT_DELETE"]);

const MODULE_ORDER = [
    "DASHBOARD", "SALES", "INVENTORY", "PURCHASE_ORDERS", "LEADS", "CUSTOMERS", "EMPLOYEES", "ROLES",
    "ORG_STORES", "ORG_MEMBERS", "ORG_STORE_ACCESS", "ORG_ROLES", "ORG_REPORTS", "ORG_ACTIVITY",
];
const KIND_BY_ACTION = { VIEW: "VIEW", CREATE: "CREATE" };
const KINDS = [["VIEW", "View"], ["CREATE", "Create"], ["CHANGE", "Change"]];

// The roles the system sets up itself. Name and level identify them; the server sends no flag.
const STANDARD_ROLES = {
    SYSTEM: ["super administrator"],
    ORGANIZATION: ["organization admin"],
    STORE: ["manager", "employee"],
};
export const isStandardRole = (role) =>
    (STANDARD_ROLES[role?.scope] || []).includes(String(role?.name || "").trim().toLowerCase());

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
const kindOf = (p) => KIND_BY_ACTION[actionKey(p)] || "CHANGE";
const rank = (order, key) => (order.includes(key) ? order.indexOf(key) : order.length);

export const permissionLabel = (p) => PERMISSION_LABELS[p.code] || p.description?.trim() || words(p.code);

/** Permissions by module, everyday modules first; inside a module by View / Create / Change. */
export function groupByModule(permissions) {
    const groups = new Map();
    for (const permission of permissions) {
        const key = moduleKey(permission);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push({ ...permission, label: permissionLabel(permission) });
    }
    return [...groups.entries()]
        .sort(([a], [b]) => rank(MODULE_ORDER, a) - rank(MODULE_ORDER, b) || a.localeCompare(b))
        .map(([key, items]) => ({
            key,
            label: MODULE_LABELS[key] || words(key.replace(/_/g, " ").toLowerCase()).replace(/^./, (c) => c.toUpperCase()),
            items,
            kinds: KINDS.map(([kind, label]) => ({
                kind,
                label,
                items: items.filter((p) => kindOf(p) === kind).sort((a, b) => a.label.localeCompare(b.label)),
            })).filter((group) => group.items.length > 0),
        }));
}

/** Permissions a role of exactly this scope can hold. The server refuses any other scope. */
export const permissionsForScope = (permissions, scope) =>
    permissions.filter((p) => p && p.scope === scope && (p.active ?? p.isActive) !== false && !UNUSED_CODES.has(p.code));
