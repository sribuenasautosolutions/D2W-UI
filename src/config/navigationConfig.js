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
    UserCog,
    UserRound,
    UsersRound,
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
            {
                id: "platform-organizations",
                type: "link",
                label: "Organizations",
                icon: ShieldCheck,
                to: "/owner/platform-admin",
                visibility: {
                    platformOwnerOnly: true,
                    allPermissions: ["STORES.UPDATE", "STORES.VIEW"],
                },
            },
            {
                id: "platform-admins",
                type: "link",
                label: "Platform Admins",
                icon: UserCog,
                to: "/owner/platform-admins",
                visibility: { platformOwnerOnly: true },
            },
            {
                id: "platform-users",
                type: "link",
                label: "Platform Users",
                icon: UsersRound,
                to: "/owner/platform-users",
                visibility: {
                    platformOwnerOnly: true,
                    allPermissions: ["EMPLOYEES.VIEW"],
                },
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
                label: "Product Management",
                icon: Boxes,
                to: "/owner/products",
                visibility: {
                    allPermissions: ["CATALOGUE.VIEW"],
                },
            },
            {
                id: "product-approval",
                type: "link",
                label: "Product Approval",
                icon: ClipboardCheck,
                to: "/owner/product-approval",
                visibility: {
                    allPermissions: ["LOCAL_PRODUCTS.APPROVE"],
                },
            },
            {
                id: "vehicle-management",
                type: "link",
                label: "Vehicle Management",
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
                    anyPermissions: ["SALES.VIEW", "SALES.CREATE", "PROFORMA.VIEW", "LEADS.VIEW"],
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
                ],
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
                    systemWorkspaceOnly: true,
                    allPermissions: ["EMPLOYEES.VIEW"],
                },
            },
            {
                id: "organization-admin",
                type: "link",
                label: "Organization Admin",
                icon: Building2,
                to: "/owner/organization-admin",
                visibility: {
                    orgAdminOrSystemOrgScope: true,
                    allPermissions: ["EMPLOYEES.VIEW"],
                    // Also shown to an ACTIVE Platform Admin with appointment delegation and an
                    // active organization scope (appointment-only view; no EMPLOYEES.VIEW needed).
                    allowOrgAdminAppointment: true,
                    // Also shown to an active Organization Primary Admin (organization-admin
                    // authority; no STORE-scoped EMPLOYEES.VIEW needed).
                    allowPrimaryAdmin: true,
                },
            },
            {
                id: "system-roles",
                type: "link",
                label: "Roles & Permissions",
                icon: ShieldCheck,
                to: "/owner/roles",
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
                id: "store-users",
                type: "link",
                label: "Employees",
                icon: UserRound,
                to: "/store/users",
                visibility: {
                    nonSystemTeamOnly: true,
                    allPermissions: ["EMPLOYEES.VIEW"],
                },
            },
            {
                id: "store-roles",
                type: "link",
                label: "Roles & Permissions",
                icon: ShieldCheck,
                to: "/store/roles",
                visibility: {
                    nonSystemTeamOnly: true,
                    anyPermissions: ["ROLES.VIEW", "PERMISSIONS.VIEW"],
                },
            },
        ],
    },
];
