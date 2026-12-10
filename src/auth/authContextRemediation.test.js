import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test("OrganizationAdminPage excludes platform/system-only authorities from delegation options", () => {
    const filePath = path.resolve(__dirname, "../owner/pages/OrganizationAdminPage.jsx");
    const source = fs.readFileSync(filePath, "utf8");

    const blockedAuthorities = [
        "STORES_CREATE",
        "STORES_DELETE",
        "MEMBERSHIP_TRANSFER",
        "PERMISSIONS_VIEW",
        "PERMISSIONS_MANAGE",
    ];

    for (const authority of blockedAuthorities) {
        assert.equal(
            source.includes(`value: "${authority}"`),
            false,
            `Platform/system authority ${authority} should not be exposed in organization delegation options`
        );
    }
});

test("AuthContext prevents duplicate store-switch permission refresh and stale loading clear", () => {
    const filePath = path.resolve(__dirname, "./AuthContext.jsx");
    const source = fs.readFileSync(filePath, "utf8");

    assert.match(source, /const activeStoreIdRef = useRef\(activeStoreId\)/);
    assert.match(source, /const currentRequestId = \+\+refreshRequestId\.current/);
    assert.match(source, /refreshPermissions\s*=\s*useCallback\([\s\S]*?\},\s*\[\]\)/);
    assert.match(source, /return refreshPermissions\(null,\s*true\)/);
});

test("RoleManagementPage supports ORGANIZATION scope, assignedUserCount, shared-role warning, and Permission Catalogue", () => {
    // The page is split into the list/detail view, the role form and the permission catalogue.
    const source = [
        "../owner/pages/RoleManagementPage.jsx",
        "../owner/components/roles/RoleFormDrawer.jsx",
        "../owner/components/roles/PermissionCatalogue.jsx",
    ].map((file) => fs.readFileSync(path.resolve(__dirname, file), "utf8")).join("\n");

    assert.match(source, /<option value="ORGANIZATION">/);
    assert.match(source, /assignedUserCount/);
    assert.match(source, /Their permissions change as soon as you save/);
    assert.match(source, /<PermissionCatalogue /);
    assert.match(source, /\/permissions/);
});

test("LoginPage and PublicRoute do not route STORES.UPDATE without DASHBOARD.VIEW to /owner/dashboard", () => {
    const loginSource = fs.readFileSync(path.resolve(__dirname, "../pages/LoginPage.jsx"), "utf8");
    const publicSource = fs.readFileSync(path.resolve(__dirname, "./PublicRoute.jsx"), "utf8");

    assert.equal(loginSource.includes('perms.includes("DASHBOARD.VIEW") || perms.includes("STORES.UPDATE")'), false);
    assert.equal(publicSource.includes('permissions.includes("DASHBOARD.VIEW") || permissions.includes("STORES.UPDATE")'), false);
    assert.match(loginSource, /\/owner\/platform-admin/);
    assert.match(publicSource, /\/owner\/platform-admin/);
    assert.match(loginSource, /if \(isPlatformOwner === true\)\s*\{\s*return "\/owner\/platform-dashboard"/);
    assert.match(publicSource, /if \(isPlatformOwner === true\)\s*\{\s*return "\/owner\/platform-dashboard"/);
});

test("vite.config.js disables visualizer auto-open for production builds", () => {
    const viteConfig = fs.readFileSync(path.resolve(__dirname, "../../vite.config.js"), "utf8");

    assert.match(viteConfig, /visualizer\s*\(/);
    assert.match(viteConfig, /open\s*:\s*false/);
    assert.equal(/\bopen\s*:\s*true\b/.test(viteConfig), false);
});

test("Sidebar separates Platform Owner from Super Administrator for Catalog operational menus", () => {
    const sidebarSource = fs.readFileSync(path.resolve(__dirname, "../owner/components/Sidebar.jsx"), "utf8");

    assert.match(sidebarSource, /const isSuperAdmin = !isPlatformOwner && user\?\.role === "Super Administrator"/);
    assert.match(sidebarSource, /\{isSuperAdmin && !collapsed && \(/);
    assert.match(sidebarSource, /\(isSuperAdmin \|\| hasAnyPermission\?\.\(\["CATALOGUE\.VIEW"/);
    assert.match(sidebarSource, /\(isSuperAdmin \|\| hasPermission\?\.\("LOCAL_PRODUCTS\.APPROVE"\)\)/);
    assert.match(sidebarSource, /\(isSuperAdmin \|\| hasAnyPermission\?\.\(\["VEHICLES\.VIEW"/);
});

test("OrganizationAdminPage uses status===ACTIVE, selectedOrgId, activePrimaryAdmin, and searchable user picker", () => {
    const orgAdminSource = fs.readFileSync(path.resolve(__dirname, "../owner/pages/OrganizationAdminPage.jsx"), "utf8");

    assert.match(orgAdminSource, /m\?\.status === "ACTIVE"/);
    assert.equal(orgAdminSource.includes("members.filter(m => m.active)"), false);
    assert.equal(orgAdminSource.includes("/organizations/${currentUser.organizationId}/members"), false);
    assert.match(orgAdminSource, /\/access-control\/organizations\/\$\{selectedOrgId\}\/members\/\$\{primaryAdminForm\.membershipId\}\/primary-admin/);
    assert.match(orgAdminSource, /selectableAddMemberUsers/);
});

test("StoresPage requires organizationId and removes ownerPassword inputs on store creation", () => {
    const storesSource = ["../owner/pages/StoresPage.jsx", "../owner/components/stores/StoreFormDrawer.jsx"]
        .map((file) => fs.readFileSync(path.resolve(__dirname, file), "utf8"))
        .join("\n");

    assert.match(storesSource, /id="storeOrganizationId"/);
    assert.match(storesSource, /organizationId:\s*"Organization is required"/);
    assert.equal(storesSource.includes("ownerPassword"), false);
});
