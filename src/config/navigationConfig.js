import {
    Barcode,
    Boxes,
    Building2,
    CarFront,
    CirclePlus,
    ClipboardCheck,
    ClipboardList,
    FileChartColumn,
    History,
    House,
    PackageSearch,
    ReceiptText,
    ShieldCheck,
    ShoppingCart,
    SlidersHorizontal,
    Truck,
    UserRound,
    UsersRound,
    LifeBuoy,
    Settings,
    UserCog,
} from "lucide-react";

/**
 * Single central navigation registry for all D2W dashboard workspaces.
 * Expanded navigation and collapsed flyouts both render from this registry
 * after filtering by backend-authoritative permissions and scopes.
 *
 * Store RBAC F1: every entry's visibility must not be broader than the ProtectedRoute guard of the
 * route it opens (OwnerRoutes / StoreRoutes / POSRoutes); otherwise the link leads to /unauthorized.
 */
export const NAVIGATION_SECTIONS = [
    {
        id: "platform",
        label: null,
        items: [
            {
                id: "platform-dashboard",
                type: "link",
                label: "Platform Dashboard",
                icon: House,
                to: "/owner/platform-dashboard",
                visibility: { platformOwnerOnly: true },
            },
        ],
    },
    {
        id: "dashboard",
        label: null,
        items: [
            {
                id: "operational-dashboard",
                type: "link",
                label: "Dashboard",
                icon: House,
                to: (flags) => (flags.isSystemWorkspace ? "/owner/dashboard" : "/store/dashboard"),
                visibility: {
                    requiresOperationalStore: true,
                    allPermissions: ["DASHBOARD.VIEW"],
                },
            },
        ],
    },
    {
        id: "catalog",
        label: "Catalog",
        items: [
            {
                id: "product-management",
                type: "link",
                label: "Products",
                icon: Boxes,
                to: "/owner/products",
                visibility: {
                    anyPermissions: ["CATALOGUE.VIEW", "CATALOGUE.CREATE", "CATALOGUE.UPDATE"],
                },
            },
            {
                id: "product-approval",
                type: "link",
                label: "Approvals",
                icon: ClipboardCheck,
                to: "/owner/product-approval",
                visibility: {
                    allPermissions: ["LOCAL_PRODUCTS.APPROVE"],
                    allowPrimaryAdmin: true,
                    allowPlatformOwner: true,
                },
            },
            {
                id: "vehicle-management",
                type: "link",
                label: "Vehicles",
                icon: CarFront,
                to: "/owner/vehicles",
                visibility: {
                    allPermissions: ["VEHICLES.VIEW"],
                },
            },
        ],
    },
    {
        id: "operations",
        label: "Operations",
        items: [
            {
                id: "inventory",
                type: "group",
                label: "Inventory",
                icon: Boxes,
                basePath: (flags) => (flags.isSystemWorkspace ? "/owner/inventory" : "/store/inventory"),
                queryParam: "view",
                defaultView: "stock",
                visibility: {
                    requiresOperationalStore: true,
                    allPermissions: ["INVENTORY.VIEW"],
                },
                children: [
                    {
                        key: "stock",
                        label: "Current Stock",
                        icon: PackageSearch,
                        visibility: { allPermissions: ["INVENTORY.VIEW"] },
                    },
                    {
                        key: "transactions",
                        label: "Transactions",
                        icon: History,
                        visibility: { allPermissions: ["INVENTORY.VIEW"] },
                    },
                    {
                        key: "adjustment",
                        label: "Adjustments",
                        icon: SlidersHorizontal,
                        visibility: { allPermissions: ["INVENTORY.ADJUST"] },
                    },
                    {
                        key: "batchreport",
                        label: "Batch Report",
                        icon: ClipboardList,
                        visibility: { allPermissions: ["INVENTORY.VIEW"] },
                    },
                    {
                        key: "barcode",
                        label: "Barcodes",
                        icon: Barcode,
                        visibility: { allPermissions: ["BARCODES.PRINT"] },
                    },
                ],
            },
            {
                id: "purchases",
                type: "group",
                label: "Purchases",
                icon: ShoppingCart,
                basePath: (flags) => (flags.isSystemWorkspace ? "/owner/purchases" : "/store/purchases"),
                queryParam: "view",
                defaultView: "vendors",
                normalizeView: (v) => (v === "vendorpurchases" ? "bills" : v),
                visibility: {
                    requiresOperationalStore: true,
                    anyPermissions: ["PURCHASE_ORDERS.VIEW", "VENDORS.VIEW"],
                },
                children: [
                    {
                        key: "vendors",
                        label: "Vendors",
                        icon: UsersRound,
                        visibility: { allPermissions: ["VENDORS.VIEW"] },
                    },
                    {
                        key: "vendororders",
                        label: "Vendor Orders",
                        icon: ClipboardList,
                        visibility: { allPermissions: ["PURCHASE_ORDERS.VIEW"] },
                    },
                    {
                        key: "bills",
                        label: "Bills",
                        icon: CirclePlus,
                        visibility: { allPermissions: ["PURCHASE_ORDERS.VIEW"] },
                    },
                    {
                        key: "requestd2w",
                        label: "D2W Stock Requests",
                        icon: Truck,
                        visibility: { allPermissions: ["PURCHASE_ORDERS.VIEW"] },
                    },
                ],
            },
            {
                id: "sales",
                type: "group",
                label: "Sales",
                icon: ReceiptText,
                basePath: (flags) => (flags.isSystemWorkspace ? "/owner/sales" : "/store/sales"),
                visibility: {
                    requiresOperationalStore: true,
                    anyPermissions: ["SALES.VIEW", "SALES.CREATE", "PROFORMA.VIEW", "LEADS.VIEW", "INVOICE_SETTINGS.MANAGE", "ORG_STORES.UPDATE"],
                },
                children: [
                    {
                        key: "invoices",
                        label: "Sales Invoices",
                        icon: ReceiptText,
                        to: (flags) => (flags.isSystemWorkspace ? "/owner/sales" : "/store/sales"),
                        exactMatch: true,
                        visibility: { allPermissions: ["SALES.VIEW"] },
                    },
                    {
                        key: "pos",
                        label: "POS",
                        icon: ShoppingCart,
                        to: "/pos",
                        exactMatch: true,
                        // Matches the /pos route guard (SALES.CREATE).
                        visibility: { anyPermissions: ["SALES.CREATE"] },
                    },
                    {
                        key: "proforma",
                        label: "Proforma Invoices",
                        icon: ReceiptText,
                        to: (flags) => `${flags.isSystemWorkspace ? "/owner/sales" : "/store/sales"}/proforma`,
                        visibility: { allPermissions: ["PROFORMA.VIEW"] },
                    },
                    {
                        key: "leads",
                        label: "Leads",
                        icon: ClipboardList,
                        to: (flags) => `${flags.isSystemWorkspace ? "/owner/sales" : "/store/sales"}/leads`,
                        visibility: { allPermissions: ["LEADS.VIEW"] },
                    },
                    {
                        key: "invoice-settings",
                        label: "Invoice Settings",
                        icon: Settings,
                        to: (flags) => `${flags.isSystemWorkspace ? "/owner/sales" : "/store/sales"}/invoice-settings`,
                        // The same people the backend lets read or change a store's invoice settings.
                        visibility: { anyPermissions: ["SALES.VIEW", "INVOICE_SETTINGS.MANAGE", "ORG_STORES.UPDATE"] },
                    },
                ],
            },
            {
                id: "customers",
                type: "link",
                label: "Customers",
                icon: UsersRound,
                to: (flags) => (flags.isSystemWorkspace ? "/owner/customers" : "/store/customers"),
                visibility: {
                    requiresOperationalStore: true,
                    allPermissions: ["CUSTOMERS.VIEW"],
                },
            },
            {
                id: "reports",
                type: "link",
                label: "Reports",
                icon: FileChartColumn,
                to: (flags) => (flags.isSystemWorkspace ? "/owner/reports" : "/store/reports"),
                visibility: {
                    requiresOperationalStore: true,
                    allPermissions: ["REPORTS.VIEW"],
                },
            },
        ],
    },
    {
        id: "organization",
        label: "Organization",
        items: [
            {
                id: "stores",
                type: "link",
                label: "Stores",
                icon: Building2,
                to: "/owner/stores",
                visibility: { allPermissions: ["STORES.VIEW"] },
            },
            {
                id: "owner-users",
                type: "link",
                label: "Users",
                icon: UserRound,
                to: "/owner/users",
                visibility: {
                    anyPermissions: ["EMPLOYEES.VIEW", "ORG_MEMBERS.VIEW", "ORG_MEMBERS.MANAGE"],
                    // Matches the /owner/users route guard.
                    allowPlatformOwner: true,
                    allowPrimaryAdmin: true,
                    allowPlatformUserDirectory: true,
                },
            },
            {
                id: "organizations",
                type: "link",
                label: "Organizations",
                icon: ShieldCheck,
                to: "/owner/organizations",
                // Matches the /owner/organizations route guard.
                visibility: { organizationWorkspaceOnly: true },
            },
            {
                id: "system-roles",
                type: "link",
                label: "Platform roles",
                icon: ShieldCheck,
                to: "/owner/platform-team/roles",
                visibility: {
                    systemRoleManagement: true,
                },
            },
        ],
    },
    {
        id: "team",
        label: "Team",
        items: [
            {
                id: "store-roles",
                type: "link",
                label: "Store roles",
                icon: ShieldCheck,
                to: "/store/roles",
                // The page shows the roles of the open store.
                visibility: {
                    requiresOperationalStore: true,
                    anyPermissions: ["ROLES.VIEW", "ORG_ROLES.VIEW"],
                },
            },
        ],
    },
];

/**
 * Platform Owner menu while no store is open ("Platform mode"). Store operations are not here: they
 * appear only after the owner opens a store ("Store mode", see STORE_MODE_ITEM_IDS).
 * Every target route is guarded by PlatformOwnerRoute, so platformOwnerOnly matches the guards.
 */
export const OWNER_PLATFORM_SECTIONS = [
    {
        id: "owner-home-section",
        label: null,
        items: [
            { id: "owner-home", type: "link", label: "Dashboard", icon: House, to: "/owner/platform-dashboard", visibility: { platformOwnerOnly: true } },
        ],
    },
    {
        id: "owner-tenants",
        label: "Tenants",
        items: [
            { id: "owner-organizations", type: "link", label: "Organizations", icon: Building2, to: "/owner/organizations", visibility: { platformOwnerOnly: true, organizationWorkspaceOnly: true } },
            { id: "owner-all-users", type: "link", label: "All Users", icon: UsersRound, to: "/owner/users", visibility: { platformOwnerOnly: true } },
        ],
    },
    {
        id: "owner-catalog",
        label: "Global Catalog",
        items: [
            { id: "owner-catalogue", type: "link", label: "Global Products", icon: Boxes, to: "/owner/catalogue", visibility: { platformOwnerOnly: true } },
        ],
    },
    {
        id: "owner-platform-access",
        label: "Platform Access",
        items: [
            { id: "owner-platform-team", type: "link", label: "Platform Team", icon: UserCog, to: "/owner/platform-team", visibility: { platformOwnerOnly: true } },
            { id: "owner-activity", type: "link", label: "Activity Log", icon: LifeBuoy, to: "/owner/activity", visibility: { platformOwnerOnly: true } },
            { id: "owner-settings", type: "link", label: "Settings", icon: Settings, to: "/owner/settings", visibility: { platformOwnerOnly: true } },
        ],
    },
];

/** The store items that are daily work, as opposed to managing the store. */
export const DAILY_WORK_ITEM_IDS = ["operational-dashboard", "inventory", "purchases", "sales", "customers", "reports"];

/** Items of NAVIGATION_SECTIONS visible inside an open store (same visibility rules). */
export const STORE_MODE_ITEM_IDS = [...DAILY_WORK_ITEM_IDS, "owner-users", "store-roles"];
