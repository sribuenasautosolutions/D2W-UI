/* Screen wording for roles and permissions. The permission codes themselves are never changed. */

export const SCOPE_LABELS = { SYSTEM: "Platform", ORGANIZATION: "Organization", STORE: "Store" };

const MODULE_LABELS = {
    CATALOGUE: "Product catalogue",
    DASHBOARD: "Dashboard",
    EMPLOYEES: "Staff",
    PURCHASE_ORDERS: "Purchases",
    LOCAL_PRODUCTS: "Store products",
    GOODS_RECEIPTS: "Goods receipts",
    PERMISSIONS: "Access settings",
    ROLES: "Roles",
    SALES: "Sales",
    INVENTORY: "Inventory",
    LEADS: "Leads",
    CUSTOMERS: "Customers",
    REPORTS: "Reports",
    STORES: "Stores",
    STORE_ACCESS: "Store access",
    STORE_PERMISSIONS: "Store limits",
    VEHICLES: "Vehicles & fitment",
    WHATSAPP: "WhatsApp",
    ADMIN: "Permanent deletion",
    ORG_STORES: "Stores",
    ORG_MEMBERS: "Members",
    ORG_STORE_ACCESS: "Store access",
    ORG_ROLES: "Store roles",
    ORG_REPORTS: "Reports",
    ORG_ACTIVITY: "Activity history",
};
// Plain-English labels for permissions so non-technical users can understand them easily.
const PERMISSION_LABELS = {
    INVOICE_PERMANENT_DELETE: "Permanently delete invoices",
    "EMPLOYEES.VIEW": "View staff",
    "EMPLOYEES.CREATE": "Add staff",
    "EMPLOYEES.UPDATE": "Edit staff",
    "CATALOGUE.VIEW": "View product catalogue",
    "CATALOGUE.CREATE": "Add catalogue products",
    "CATALOGUE.UPDATE": "Edit catalogue products",
    "LOCAL_PRODUCTS.APPROVE": "Approve store products",
    "PERMISSIONS.VIEW": "View access options",
    "PERMISSIONS.MANAGE": "Turn access options on or off",
    "STORE_ACCESS.MANAGE": "Give or remove store access",
    "STORE_PERMISSIONS.DELEGATE": "Set what stores are allowed to do",
    "STORES.VIEW": "View stores",
    "STORES.CREATE": "Create stores",
    "STORES.UPDATE": "Edit store settings & status",
    "VEHICLES.VIEW": "View vehicles & fitment",
    "VEHICLES.MANAGE": "Add or edit vehicle fitment",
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
    STORE: ["manager", "employee", "store manager", "store cashier", "store salesperson", "procurement specialist"],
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

const ACTION_LABELS = {
    VIEW: "view",
    CREATE: "create",
    UPDATE: "edit",
    EDIT: "edit",
    MANAGE: "manage",
    APPROVE: "approve",
    DELETE: "delete",
    PERMANENT_DELETE: "delete",
    ASSIGN: "assign",
    DELEGATE: "manage",
    REVOKE: "revoke",
    PAYMENT_VERIFY: "verify payment",
};

export const permissionLabel = (p) => {
    const action = actionKey(p);
    if (ACTION_LABELS[action]) return ACTION_LABELS[action];
    return action.toLowerCase().replace(/_/g, " ");
};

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

/** Permissions a role of this scope can hold. ORGANIZATION roles may hold both ORG and STORE permissions. */
export const permissionsForScope = (permissions, scope) =>
    permissions.filter((p) => {
        if (!p || (p.active ?? p.isActive) === false || UNUSED_CODES.has(p.code)) return false;
        if (scope === "ORGANIZATION") return p.scope === "ORGANIZATION" || p.scope === "STORE";
        return p.scope === scope;
    });
