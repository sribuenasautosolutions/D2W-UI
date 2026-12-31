/**
 * Pure permission- and scope-based navigation resolver.
 * Never uses `user.role` string comparisons for authorization, scope, workspace selection, or visibility.
 */

const STORE_ROUTE_PREFIX_PERMISSIONS = [
    "INVENTORY.VIEW",
    "PURCHASE_ORDERS.VIEW",
    "SALES.VIEW",
    "CUSTOMERS.VIEW",
    "LEADS.VIEW",
    "REPORTS.VIEW",
    "EMPLOYEES.VIEW",
    "ROLES.VIEW",
    "PERMISSIONS.VIEW",
    "DASHBOARD.VIEW",
    "LEADS.CREATE",
    "PROFORMA.VIEW",
    "PROFORMA.CREATE",
    "SALES.CREATE",
    "SALES.PAYMENT",
    "VENDORS.VIEW",
    "WHATSAPP.VIEW",
];

// Organization permissions (Organization Admin roles). Any of them opens the organization's own page.
const ORGANIZATION_PERMISSION_PREFIX = "ORG_";

function hasPermissionInList(permissions, code) {
    return Boolean(code) && Array.isArray(permissions) && permissions.includes(code);
}

function hasAnyPermissionInList(permissions, codes) {
    return Array.isArray(codes) && Array.isArray(permissions) && codes.some((c) => permissions.includes(c));
}

function hasAllPermissionsInList(permissions, codes) {
    return Array.isArray(codes) && Array.isArray(permissions) && codes.every((c) => permissions.includes(c));
}

/**
 * Computes backend-authoritative identity and scope flags without inspecting `user.role`.
 */
export function resolveAuthContextFlags({
    user,
    permissions = [],
    activeStoreId = null,
    platformScope = null,
    accessibleStores = [],
} = {}) {
    const isPlatformOwner = user?.platformOwner === true;

    const platformOrgList = Array.isArray(platformScope?.organizations) ? platformScope.organizations : [];
    const platformStoreList = Array.isArray(platformScope?.stores) ? platformScope.stores : [];

    const hasPlatformOrgScope = !isPlatformOwner && platformOrgList.length > 0;
    const hasPlatformStoreReach = !isPlatformOwner && platformStoreList.length > 0;
    // Platform Admin identity is determined by explicit backend ACTIVE authorization status.
    const isPlatformAdmin = !isPlatformOwner && platformScope?.authorized === true;

    // Organization Admin detection requires an ACTIVE OrganizationMembership (backend filters active orgs).
    const hasActiveOrgAdminMembership =
        !isPlatformOwner &&
        Array.isArray(user?.organizationMemberships) &&
        user.organizationMemberships.some((m) => m && m.status === "ACTIVE" && m.organizationId != null);

    // P2: active Organization Primary Admin of at least one active organization (ACTIVE
    // OrganizationMembership with isPrimaryAdmin; the backend lists only active organizations).
    // Organization-admin authority only: it implies no SYSTEM or operational STORE permission.
    const isActivePrimaryAdmin =
        !isPlatformOwner &&
        Array.isArray(user?.organizationMemberships) &&
        user.organizationMemberships.some(
            (m) => m && m.status === "ACTIVE" && m.isPrimaryAdmin === true && m.organizationId != null
        );

    const storeList = isPlatformAdmin
        ? platformStoreList
        : Array.isArray(accessibleStores)
        ? accessibleStores
        : [];

    const hasValidSelectedStore =
        activeStoreId != null &&
        storeList.some((s) => Number(s.id) === Number(activeStoreId));

    const selectedPlatformStoreInScope =
        hasPlatformStoreReach &&
        activeStoreId != null &&
        platformStoreList.some((s) => Number(s.id) === Number(activeStoreId));

    // Platform Admin operational menus require the selected store to be inside their backend-resolved scope.
    // Platform Owner and tenant/store users require a valid backend-authorized active store.
    const canAccessOperationalStore = isPlatformAdmin ? selectedPlatformStoreInScope : hasValidSelectedStore;

    const isSystemWorkspace = isPlatformOwner || isPlatformAdmin;

    // P1 §6.4: Organization Admin appointment delegation of an ACTIVE Platform Admin authorization
    // (backend /platform-admins/me/scope). It requires at least one active organization scope and
    // grants only the appointment workflow: no Organization Admin authority, no operational access.
    const canAppointOrgAdmins =
        isPlatformAdmin && hasPlatformOrgScope && platformScope?.canAppointOrgAdmins === true;
    // Appointment-only: the delegation is the caller's only reason to use the Organization Admin page.
    const isAppointmentOnlyPlatformAdmin =
        canAppointOrgAdmins && !hasPermissionInList(permissions, "EMPLOYEES.VIEW");

    const canManageSystemRoles =
        isPlatformOwner ||
        (isPlatformAdmin &&
            hasAnyPermissionInList(permissions, [
                "PERMISSIONS.VIEW",
                "PERMISSIONS.MANAGE",
                "STORES.VIEW",
                "STORE_ACCESS.MANAGE",
            ]));

    // Same rule as the backend user directory for Platform Admins: explicit scope plus one of these.
    const canViewPlatformUserDirectory =
        isPlatformAdmin &&
        (hasPlatformOrgScope || hasPlatformStoreReach) &&
        hasAnyPermissionInList(permissions, ["STORES.VIEW", "STORE_ACCESS.MANAGE"]);

    const hasOrganizationPermission =
        Array.isArray(permissions) && permissions.some((code) => String(code).startsWith(ORGANIZATION_PERMISSION_PREFIX));

    // Organizations workspace: the owner, a Platform Admin with an organization scope and a reason to
    // use it, a Primary Admin, or an organization member with any ORG_* permission. The store permission
    // EMPLOYEES.VIEW is not enough: the server answers "Organization not found" to store staff.
    const canViewOrganizationWorkspace =
        isPlatformOwner ||
        (isPlatformAdmin &&
            hasPlatformOrgScope &&
            (canAppointOrgAdmins ||
                hasAnyPermissionInList(permissions, ["STORES.VIEW", "STORE_ACCESS.MANAGE", "STORES.CREATE"]))) ||
        isActivePrimaryAdmin ||
        (!isPlatformAdmin && hasActiveOrgAdminMembership && hasOrganizationPermission);

    return {
        canViewOrganizationWorkspace,
        canViewPlatformUserDirectory,
        isPlatformOwner,
        hasPlatformOrgScope,
        hasPlatformStoreReach,
        isPlatformAdmin,
        hasActiveOrgAdminMembership,
        isActivePrimaryAdmin,
        hasValidSelectedStore,
        selectedPlatformStoreInScope,
        canAccessOperationalStore,
        isSystemWorkspace,
        canManageSystemRoles,
        canAppointOrgAdmins,
        isAppointmentOnlyPlatformAdmin,
    };
}

function isVisibilitySatisfied(visibility = {}, permissions, flags) {
    // Narrow opt-in: only items that declare allowOrgAdminAppointment are shown to an
    // appointment-delegated Platform Admin without their other conditions.
    if (visibility.allowOrgAdminAppointment && flags.canAppointOrgAdmins) {
        return true;
    }
    // Narrow opt-in: only items that declare allowPrimaryAdmin are shown to an active
    // Organization Primary Admin through its organization-admin authority.
    if (visibility.allowPrimaryAdmin && flags.isActivePrimaryAdmin) {
        return true;
    }
    if (visibility.allowPlatformOwner && flags.isPlatformOwner) {
        return true;
    }
    if (visibility.organizationWorkspaceOnly && !flags.canViewOrganizationWorkspace) {
        return false;
    }
    if (visibility.allowPlatformUserDirectory && flags.canViewPlatformUserDirectory) {
        return true;
    }
    if (visibility.platformOwnerOnly && !flags.isPlatformOwner) {
        return false;
    }
    if (visibility.systemWorkspaceOnly && !flags.isSystemWorkspace) {
        return false;
    }
    if (
        visibility.orgAdminOrSystemOrgScope &&
        !(flags.isPlatformOwner || flags.hasPlatformOrgScope || flags.hasActiveOrgAdminMembership)
    ) {
        return false;
    }
    if (visibility.systemRoleManagement && !flags.canManageSystemRoles) {
        return false;
    }
    if (visibility.requiresOperationalStore && !flags.canAccessOperationalStore) {
        return false;
    }
    if (visibility.allPermissions && !hasAllPermissionsInList(permissions, visibility.allPermissions)) {
        return false;
    }
    if (visibility.anyPermissions && !hasAnyPermissionInList(permissions, visibility.anyPermissions)) {
        return false;
    }
    return true;
}

/**
 * Where an account without any page of its own goes. Permissions belong to a store, so someone who
 * works in several stores and has not chosen one yet must choose first; only then can access be denied.
 */
function resolveWithoutWorkspace(auth, flags) {
    const stores = flags.isPlatformAdmin ? auth.platformScope?.stores : auth.accessibleStores;
    const mustChooseStore = !flags.canAccessOperationalStore && Array.isArray(stores) && stores.length > 1;
    return mustChooseStore ? "/choose-store" : "/unauthorized";
}

/** First store page these permissions open: the Dashboard, else the page of the person's job. Null when none. */
function resolveStoreHome(permissions, canEnterStorePrefix) {
    if (canEnterStorePrefix && hasPermissionInList(permissions, "DASHBOARD.VIEW")) {
        return "/store/dashboard";
    }
    // Store RBAC F1: only land on /pos or /store/sales when their route guards (SALES.CREATE /
    // SALES.VIEW) are met; SALES.PAYMENT alone opens neither and would loop via /unauthorized.
    if (hasAnyPermissionInList(permissions, ["SALES.VIEW", "SALES.CREATE"])) {
        // /pos requires SALES.CREATE (it builds a sale); SALES.PAYMENT without it lands on /store/sales.
        if (hasPermissionInList(permissions, "SALES.CREATE")) {
            return "/pos";
        }
        return "/store/sales";
    }
    if (hasPermissionInList(permissions, "LEADS.VIEW")) {
        return "/store/sales/leads";
    }
    if (hasPermissionInList(permissions, "PURCHASE_ORDERS.VIEW")) {
        return "/store/purchases";
    }
    if (hasPermissionInList(permissions, "INVENTORY.VIEW")) {
        return "/store/inventory";
    }
    if (hasPermissionInList(permissions, "REPORTS.VIEW")) {
        return "/store/reports";
    }
    return null;
}

/**
 * Resolves the post-login / home workspace path using backend permissions and scopes only.
 * Every returned destination satisfies its ProtectedRoute / PlatformOwnerRoute guard.
 */
export function resolveWorkspaceHome(auth = {}) {
    const permissions = Array.isArray(auth.permissions) ? auth.permissions : [];
    const flags = resolveAuthContextFlags(auth);

    if (flags.isPlatformOwner) {
        return "/owner/platform-dashboard";
    }

    if (flags.isPlatformAdmin) {
        if (flags.selectedPlatformStoreInScope && hasPermissionInList(permissions, "DASHBOARD.VIEW")) {
            return "/owner/dashboard";
        }
        if (hasPermissionInList(permissions, "STORES.VIEW")) {
            return "/owner/stores";
        }
        if (flags.canViewOrganizationWorkspace && hasPermissionInList(permissions, "EMPLOYEES.VIEW")) {
            return "/owner/organizations";
        }
        if (hasPermissionInList(permissions, "EMPLOYEES.VIEW") || flags.canViewPlatformUserDirectory) {
            return "/owner/users";
        }
        if (flags.canManageSystemRoles) {
            return "/owner/platform-team/roles";
        }
        if (flags.selectedPlatformStoreInScope) {
            if (hasPermissionInList(permissions, "INVENTORY.VIEW")) return "/owner/inventory";
            if (hasPermissionInList(permissions, "PURCHASE_ORDERS.VIEW")) return "/owner/purchases";
            if (hasPermissionInList(permissions, "SALES.VIEW")) return "/owner/sales";
            if (hasPermissionInList(permissions, "LEADS.VIEW")) return "/owner/sales/leads";
            if (hasPermissionInList(permissions, "REPORTS.VIEW")) return "/owner/reports";
        }
        if (hasPermissionInList(permissions, "CATALOGUE.VIEW")) return "/owner/products";
        if (hasPermissionInList(permissions, "VEHICLES.VIEW")) return "/owner/vehicles";
        if (flags.canAppointOrgAdmins) return "/owner/organizations";
        return resolveWithoutWorkspace(auth, flags);
    }

    // Store / Organization Admin users: /store/* requires AppRoutesNew's store prefix gate.
    const canEnterStorePrefix = hasAnyPermissionInList(permissions, STORE_ROUTE_PREFIX_PERMISSIONS);

    // Organization Owners / Admins (anyone with organization workspace access) always land on
    // their organization first, then pick a store to enter store-level operations.
    if (flags.hasActiveOrgAdminMembership && flags.canViewOrganizationWorkspace) {
        const activeOrgs = (Array.isArray(auth?.user?.organizationMemberships) ? auth.user.organizationMemberships : [])
            .filter((m) => m && m.status === "ACTIVE" && m.organizationId != null);
        if (activeOrgs.length === 1) {
            return `/owner/organizations/${activeOrgs[0].organizationId}/stores`;
        }
        return "/owner/organizations";
    }

    // Store staff (without organization workspace access) start directly in their selected store.
    const storeHome = flags.hasValidSelectedStore ? resolveStoreHome(permissions, canEnterStorePrefix) : null;
    if (storeHome) return storeHome;

    if (flags.hasActiveOrgAdminMembership) {
        if (hasPermissionInList(permissions, "STORES.VIEW")) {
            return "/owner/stores";
        }
        if (hasAnyPermissionInList(permissions, ["ROLES.VIEW", "PERMISSIONS.VIEW"])) {
            return "/store/roles";
        }
    }

    const operationalHome = resolveStoreHome(permissions, canEnterStorePrefix);
    if (operationalHome) return operationalHome;
    if (hasPermissionInList(permissions, "EMPLOYEES.VIEW")) {
        return "/owner/users";
    }
    if (hasAnyPermissionInList(permissions, ["ROLES.VIEW", "PERMISSIONS.VIEW"])) {
        return "/store/roles";
    }
    if (hasPermissionInList(permissions, "STORES.VIEW")) {
        return "/owner/stores";
    }
    if (hasPermissionInList(permissions, "CATALOGUE.VIEW")) {
        return "/owner/products";
    }
    if (hasPermissionInList(permissions, "VEHICLES.VIEW")) {
        return "/owner/vehicles";
    }

    return resolveWithoutWorkspace(auth, flags);
}

function isPathActive(pathname, targetPath, exactMatch = false) {
    if (!targetPath) return false;
    if (exactMatch) return pathname === targetPath;
    return pathname === targetPath || (targetPath !== "/" && pathname.startsWith(`${targetPath}/`));
}

/**
 * Filters navigationConfig into resolved sections, links, and groups (shared by expanded nav & collapsed flyouts).
 * Automatically hides unauthorized links, empty groups, and empty sections.
 */
export function resolveNavigation(sections, auth = {}, location = { pathname: "", search: "" }) {
    const permissions = Array.isArray(auth.permissions) ? auth.permissions : [];
    const flags = resolveAuthContextFlags(auth);
    const pathname = location?.pathname || "";
    const searchParams = new URLSearchParams(location?.search || "");

    const resolvedSections = [];

    for (const section of sections || []) {
        const resolvedItems = [];

        for (const item of section.items || []) {
            if (!isVisibilitySatisfied(item.visibility, permissions, flags)) {
                continue;
            }

            if (item.type === "link") {
                const to = typeof item.to === "function" ? item.to(flags) : item.to;
                resolvedItems.push({
                    ...item,
                    to,
                    active:
                        isPathActive(pathname, to, item.exactMatch) &&
                        !(item.activeExcept && isPathActive(pathname, item.activeExcept)),
                });
                continue;
            }

            if (item.type === "group") {
                const basePath = typeof item.basePath === "function" ? item.basePath(flags) : item.basePath;
                const rawView = item.queryParam ? searchParams.get(item.queryParam) || item.defaultView : null;
                const currentView = item.normalizeView ? item.normalizeView(rawView) : rawView;
                const isBaseRouteActive = Boolean(basePath && pathname === basePath);

                const resolvedChildren = (item.children || [])
                    .filter((child) => isVisibilitySatisfied(child.visibility, permissions, flags))
                    .map((child) => {
                        const childTo = child.to
                            ? typeof child.to === "function"
                                ? child.to(flags)
                                : child.to
                            : `${basePath}?${item.queryParam}=${child.key}`;
                        const active = item.queryParam
                            ? isBaseRouteActive && currentView === child.key
                            : isPathActive(pathname, childTo, child.exactMatch);
                        return {
                            ...child,
                            to: childTo,
                            active,
                        };
                    });

                if (resolvedChildren.length === 0) {
                    continue;
                }

                const groupActive = item.queryParam
                    ? isBaseRouteActive
                    : Boolean(basePath && pathname.startsWith(basePath)) || resolvedChildren.some((c) => c.active);

                resolvedItems.push({
                    ...item,
                    basePath,
                    active: groupActive,
                    children: resolvedChildren,
                });
            }
        }

        if (resolvedItems.length > 0) {
            resolvedSections.push({
                ...section,
                items: resolvedItems,
            });
        }
    }

    return {
        flags,
        sections: resolvedSections,
    };
}
