# UI_PLAN.md: Platform Owner experience

Branch read: `posui` at commit `826aa30` ("feat(rbac): implement SaaS RBAC frontend updates", 10 Dec 2026).
Status: **Phase 1 only. No code was changed.** Waiting for approval before Phase 2.

Everything below comes from reading the code on that commit. Where the code and the target disagree,
the code is described as it is, and a proposal follows. Where an endpoint or permission is missing,
the item is marked **BLOCKED**.

No "frontend-design" skill is installed in this environment, so the design rules below come from your
brief only.

---

## 0. Baseline (measured before any change)

| Check | Result |
|---|---|
| `npm run build` | Passes (7.8 s). 170 JS chunks. |
| Bundle | All JS 2,606,824 B (696,509 B gzip). Entry `index-*.js` 309,514 B (100,772 B gzip). CSS 618,774 B. |
| Owner chunks (raw / gzip) | UnifiedOrganizationsPage 33.2 KB / 10.3 KB, UnifiedUsersPage 36.9 / 10.2, PlatformDashboardPage 30.7 / 8.9, PlatformUsersPage 37.2 / 7.4, StoresPage 29.7 / 7.1, OrganizationAdminPage 100.1 / 17.1, UsersPage 63.8 / 11.6, OwnerRoutes 17.0 / 4.5 |
| `npx eslint .` | **99 problems: 22 errors, 77 warnings.** All 22 errors are outside the owner platform pages: `sales/pages/NewSalePage.jsx` (15), `owner/components/purchases/VendorPurchasesSection.jsx` (5), `pos/pages/InvoicePage.jsx` (2). Owner platform files only have warnings: OrganizationAdminPage 7, PlatformUsersPage 3, PlatformAdminPage 2. |
| `node --test` (2 test files) | 11 tests, 8 pass, **3 fail**: "AuthContext prevents duplicate store-switch…", "LoginPage and PublicRoute do not route STORES.UPDATE…", "Sidebar separates Platform Owner from Super Administrator…". All three check old source text (for example a `Sidebar.jsx` that is now a 3-line re-export of GlobalSidebar). They were failing before this work. |

Phase 2 rule: lint must not get worse than 22 errors / 77 warnings, and no file I touch may add a
lint problem. I will not try to fix the 22 errors in sales/POS (outside scope) unless you ask.

Tests that read source files and must keep passing: they read `OrganizationAdminPage.jsx`,
`StoresPage.jsx`, `StoreFormDrawer.jsx`, `RoleManagementPage.jsx`, `RoleFormDrawer.jsx`,
`PermissionCatalogue.jsx`. Since no file is deleted, redirecting their routes does not break them.

---

## 1. Routes and menu as they are today

### 1.1 Top level (`src/routes/AppRoutesNew.jsx`)
`/` → `/login`; `/login`; `/unauthorized`; `/owner/*` (OwnerRoutes, gated by an OR of ~27 permissions
plus `allowPrimaryAdmin`, `allowOrgAdminAppointment`); `/store/*` (StoreRoutes); `/pos/*`;
`/salesperson/*`; `/procurement/*`; `*` → `/unauthorized`. All lazy.

### 1.2 Owner routes (`src/owner/routes/OwnerRoutes.jsx`), all lazy, all inside DashboardLayout

| Path (under /owner) | Page | Guard |
|---|---|---|
| /platform-dashboard | PlatformDashboardPage | PlatformOwnerRoute |
| /dashboard | DashboardHome | DASHBOARD.VIEW |
| /products | ProductPage (tabs: Items, Brands, Categories, Subcategories, Cross References, Fitments, Specifications) | CATALOGUE.VIEW / CREATE / UPDATE |
| /product-approval | ProductApprovalPage | LOCAL_PRODUCTS.APPROVE, allowPrimaryAdmin, allowPlatformOwner |
| /vehicles | VehicleManagement (Makes, Models, Generations, Variants, Bulk upload) | VEHICLES.VIEW |
| /inventory, inventory/products/:id/manage | InventoryPage, ProductManagePage | INVENTORY.VIEW |
| /purchases | PurchasesPage | PURCHASE_ORDERS.VIEW or VENDORS.VIEW |
| /sales, /sales/new, /sales/edit/:id, /sales/import-items, /sales/proforma…, /sales/leads…, /sales/payment/:id, /sales/invoice/:id | sales pages | SALES.* / PROFORMA.* / LEADS.VIEW |
| /reports, /reports/store-wise, /inventory, /sales, /low-stock, /customers, /customers/:id | report pages | REPORTS.VIEW (+INVENTORY.VIEW for two) |
| /customers | CustomersPage | CUSTOMERS.VIEW |
| /stores | StoresPage (flat list of all stores) | STORES.VIEW |
| /users | **UnifiedUsersPage** | EMPLOYEES.VIEW, allowPlatformOwner, allowPrimaryAdmin, allowPlatformUserDirectory |
| /users-legacy | UsersPage (old) | EMPLOYEES.VIEW |
| /roles | RoleManagementPage | ROLES.VIEW or PERMISSIONS.VIEW |
| /platform-admin | PlatformAdminPage (old organization CRUD) | PlatformOwnerRoute |
| /platform-admins | PlatformAdminsPage | PlatformOwnerRoute |
| /platform-admins/:id | PlatformAdminDetailPage | PlatformOwnerRoute |
| /platform-users | PlatformUsersPage (old) | PlatformOwnerRoute |
| /organizations | **UnifiedOrganizationsPage** | requireFlag `canViewOrganizationWorkspace` |
| /organization-admin | OrganizationAdminPage (old) | EMPLOYEES.* / ROLES.ASSIGN / STORE_ACCESS.MANAGE / PERMISSIONS.MANAGE, allowOrgAdminAppointment, allowPrimaryAdmin |
| * | → /unauthorized | |

Note: an unknown `/owner/...` path goes to `/unauthorized`, not to a blank page.

### 1.3 Menu (`src/config/navigationConfig.js`, resolved by `utils/navigationResolver.js`, drawn by `components/GlobalSidebar.jsx`)

What the Platform Owner sees with **no store selected** (`isPlatformOwner`, `canAccessOperationalStore = false`):

| Section | Item | Opens | Visibility rule |
|---|---|---|---|
| (none) | Platform Dashboard | /owner/platform-dashboard | platformOwnerOnly |
| Catalog | Product Management | /owner/products | any CATALOGUE.VIEW/CREATE/UPDATE |
| Catalog | Product Approval | /owner/product-approval | LOCAL_PRODUCTS.APPROVE or allowPlatformOwner |
| Catalog | Vehicle Management | /owner/vehicles | VEHICLES.VIEW |
| Organization | Stores | /owner/stores | STORES.VIEW |
| Organization | Users | /owner/users | EMPLOYEES.VIEW or allowPlatformOwner… |
| Organization | Organizations | /owner/organizations | organizationWorkspaceOnly |
| Organization | Roles & Permissions | /owner/roles | systemRoleManagement |

With **a store selected**, the Operations section also appears: Dashboard, Inventory (5 children),
Purchases (4), Sales (4, including POS), Customers, Reports. These go to `/owner/...` because
the owner is a "system workspace".

Not in the menu at all: **Platform Admins** (`/owner/platform-admins`, only reachable from dashboard
quick actions and PlatformUsersPage), `/platform-users`, `/platform-admin`, `/organization-admin`,
`/users-legacy`.

The visibility rules are kept in step with the route guards (comment "Store RBAC F1"). Every change
in Phase 2 must keep that rule: a menu item is never broader than its route guard.

---

## 2. Owner pages: what each does, and overlaps

Sizes are lines of JSX.

| Page | Lines | Routed | What it does / data | Verdict |
|---|---|---|---|---|
| **UnifiedOrganizationsPage** | 283 | /organizations | List from `GET /access-control/organizations` (owner), scope (Platform Admin) or `my-memberships`. 4 KPI cards, search + status filter, **client-side** paging (12/24/48), cards per org, opens **OrganizationDrawer** (`?org=&tab=`). Create via CreateOrganizationDialog → then "Who is the admin?" | **Keep and extend.** Core of the new Organizations area. |
| OrganizationDrawer + tabs (components/organizations) | 104 + 224 + 151 + 256 + 155 | via above | Tabs Overview (rename, limits with confirm-below-usage), Stores (active stores, add/edit/deactivate/delete with typed name, StoreStaff with "Add person"), Members & users (members, Primary Admin appoint/transfer, suspend/revoke with typed REVOKE, add existing user, add admin), Roles & permissions (store roles of this org, PermissionGrid, RoleFormDrawer). Access rules in `organizationAccess.js` mirror the backend. | **Keep the logic; move from drawer to a full page with tabs.** Uses tokens and shared UI already (0 hard-coded hex). |
| **UnifiedUsersPage** | 421 | /users | `GET /users/directory` with **server paging**, 300 ms debounce (already), filters by context/org/store/status; UserDetailsDrawer; CreateUserModal (staff with store + job in one POST, or owner-only "platform team member"). | **Keep.** Reuse as the Members tab's data source and as the "Employees" filtered view. |
| PlatformAdminsPage | 365 | /platform-admins | Server-paged list of Platform Admin authorizations, search, status filter, "Authorize Platform Admin" from eligible users. | **Keep; becomes Platform team.** Restyle only. |
| PlatformAdminDetailPage | 840 | /platform-admins/:id | One admin: suspend/reactivate/revoke, appointment delegation, org/store scopes, SYSTEM roles, effective permissions. | **Keep; restyle.** It already encodes "no scope = no customer data". |
| PlatformDashboardPage + components/platform | 222 + 1,007 | /platform-dashboard | KPI cards, Organizations panel with quota meters, store network, quick actions, three "awaiting data" cards. 39 hex + 9 gradients in its CSS. | **Rebuild as a calm Home**, reusing `usePlatformOverview` (data loading is good). |
| PlatformAdminPage (old) | 409 | /platform-admin | Old organization list/create/edit/**delete** (`DELETE /access-control/organizations/{id}`). | **Redirect** to /organizations. Port "delete organization" (typed name) into the new Organization > Overview danger zone. |
| PlatformUsersPage (old) | 1,558 | /platform-users | Create/edit platform user accounts (`POST /users`, no store), then sends you to /platform-admins to authorize. | **Redirect** to Platform team. The create step is already in CreateUserModal (owner "platform team member"). |
| OrganizationAdminPage (old) | 3,268 | /organization-admin | Tabs Overview, Members, Stores, Roles, **Admin Authority Grants** (`/organizations/{id}/admin-grants` list/create/revoke), Settings. Also the appointment-only Platform Admin view. Linked from MembersTab ("Roles and delegations"). | **Redirect after porting grants.** Grants are the only feature not in the Unified pages. Plan: a "Delegations" section in the new Roles tab. Until then keep the route. |
| UsersPage (old) | 2,762 | /users-legacy | Previous users page. Everything is covered by UnifiedUsersPage + UserDetailsDrawer. | **Redirect** to /users. |
| StoresPage | 1,270 | /stores | Server-paged flat list of **all** stores (`GET /stores`), including inactive ones, store permission delegation (`/stores/{id}/permissions`, needs STORE_PERMISSIONS.DELEGATE). | **Remove from platform menu**; redirect to Organizations. Keep the route for Platform Admins whose home is /owner/stores (`resolveWorkspaceHome`). Port delegation into the store detail later (see BLOCKED/risks). |
| RoleManagementPage | 259 | /roles | SYSTEM/ORGANIZATION/STORE roles, permission catalogue. 0 hard-coded colours. | Keep. Platform (SYSTEM) roles move under Platform team > Roles. |
| ProductPage, ProductApprovalPage, VehicleManagement | 248 / 327 / 148 | yes | Global catalogue, approvals, vehicles. ProductPage uses its own Tailwind theme (`tailwind.css`, brand #002d74). | Keep; group under one "Catalogue" menu item with tabs (Products, Vehicles, Fitment, Approvals). Restyle to tokens later (large CSS). |
| DashboardHome, Inventory/Purchases/Reports pages | small | yes | Store operations. ReportsPage uses emoji icons. | Not in the platform menu; shown only inside a store. |

Overlaps found: organizations (3 pages: Unified, PlatformAdminPage, OrganizationAdminPage), users
(4: Unified, UsersPage, PlatformUsersPage, OrganizationAdmin members), stores (StoresPage vs
Organization > Stores), "add person" (5 places: CreateUserModal, AddPersonDialog in StoreStaff,
AddPersonDialog for admins, AddMemberDialog, old pages' own forms).

---

## 3. What already works well (keep or extend, do not rebuild)

- `navigationResolver.js` and `organizationAccess.js`: clean, permission-based, no role strings. Keep.
- `components/ui` (Button, DataTable, Dialog, ConfirmDialog with `requireText`, useConfirm, FormField,
  FilterBar, PageHeader, SlideOverDrawer, StateViews with skeleton/empty/error+retry). Token-based.
- UnifiedUsersPage server paging and debounced search.
- Organization tabs logic, quota editing with "below usage" confirm, store delete with typed name,
  `peopleSetupService` (creates Manager/Employee jobs per store, appoints admin).
- PlatformAdmins pages (server paging, full scope/role model).
- TopBar picker already groups stores **by Organization** with search (`storeGroups.js`).
- Lazy routes everywhere; error boundary per page.

---

## 4. How the owner picks an Organization and Store today

- **TopBar** (`components/TopBar.jsx`): one button "Organization / Store" opens a searchable panel;
  stores grouped under organization names (`groupStoresByOrganization`, `filterStoreGroups`).
  The owner's org names come from `GET /access-control/organizations`. Choosing calls
  `switchActiveStore(id)` in AuthContext, which reloads `/users/me/permissions?storeId=`.
- **Sidebar**: when a store is selected, the Operations section appears under `/owner/*`.
- There is **no "Back to Platform"**: once a store is picked, the owner stays "inside" it until they
  pick another. `switchActiveStore(null)` already exists and clears the store, so a Back button needs
  no backend change.
- The picker is shown on every page, including platform pages where a store is meaningless.

Proposal: on platform pages the TopBar shows breadcrumbs only (no store picker). "Open store" is an
action on Organization > Stores (and a searchable "Open a store…" picker on Home, organization first).
Inside a store the sidebar shows a store header "Organization › Store", a **Back to Platform** link
(calls `switchActiveStore(null)` and goes to the organization page), and only store items.
For non-owner users (store staff, org admins) the current picker stays exactly as it is.

---

## 5. Shared components, tokens and hard-coded styles

### 5.1 Tokens today (`src/styles/tokens.css`)
Spacing (4 px grid), radii (6/8/12/16), a colour palette with a **bright** primary `#2563eb`,
success `#16a34a`, warning `#d97706`, danger `#dc2626`, and four **pastel "tile" colours** (violet,
green, blue, amber) used for KPI icons and org avatars. Font token `--app-font` (Inter/system).
A second, separate theme lives in `styles/tailwind.css` (`@theme`, brand `#002d74`) for Product Management.

### 5.2 Counts on owner-facing files (measured with grep on this commit)

| Kind | Count | Worst files |
|---|---|---|
| Hex colours | **318** | DashboardHome.css 84, PlatformDashboard.css 39, UsersPage 31, GlobalSidebar 26, ReportsPage 23, ProductPage.css 22, storeShared.js 21, OrganizationAdminPage 20, PlatformUsersPage 17, Sidebar.css 15, StoresPage 10 |
| rgb/rgba | 72 | UsersPage 15, OrganizationAdminPage 11, StoresPage 8 |
| Tailwind colour classes (`bg-blue-600`, `text-slate-500`…) | **2,091** | OrganizationAdminPage 672, UsersPage 366, PlatformUsersPage 265, StoresPage 172, PlatformAdminDetailPage 160, PlatformAdminPage 132, StoreFormDrawer 72, PrimaryAdminAppointmentView 64, PlatformAdminsPage 63 |
| Gradients | 27 | PlatformDashboard.css 9, UsersPage 9, OrganizationAdminPage 8 |
| font-family declarations | 28 | ui.css 6, ProductPage.css 5, ProductPage.jsx 5 |
| Font sizes declared (px or text-xx) | 864 | many off-scale: 11, 13, 13.5, 18, 22, 28 px |
| Inline `style={{}}` blocks | 66 | GlobalSidebar 14, DashboardHeader 8, StoreNetworkPanel 7 |
| Emoji used as icons | 12 | ReportsPage (📊📦⚠️🏪), PlatformAdminDetailPage (✓ ○), ProductApprovalPage (✕) |

Files with **0** hard-coded colours already: UnifiedOrganizationsPage, UnifiedUsersPage, all of
`components/organizations/*.jsx`, `components/roles/*`, RoleManagementPage, all `components/ui/*`.
(But `organizations.css` uses the pastel `--tile-*` tokens 10 times, and font sizes 22/28 px.)

Sidebar today: dark navy `#0A1128`, selected item bright blue `#1E40AF`, 13.5 px text, red logout tint.

### 5.3 Proposal for tokens
Change the **values** of the existing tokens (one source of truth) and add the few that are missing:

```
--c-text #0F172A   --c-text-soft #475569   --c-border #E2E8F0   --c-bg-soft #F8FAFC   --c-bg #FFFFFF
--c-primary #1E4D6B   --c-primary-dark #173D55   --c-primary-soft #E8F0F5
--c-accent #B7791F    --c-accent-soft #FBF3E4            (new)
--c-success #2F6F4F   --c-danger #A23B3B   (+ soft tints)
--fs-12/14/16/20/24, --fw-400/500/600                    (new)
--tile-* → mapped to neutral/brand (no violet), then unused ones removed from use
```
**Decision needed (D1):** these tokens are shared with store/POS pages that already use them, so
store pages that use tokens will also turn steel blue instead of bright blue. I recommend that
(one product, one look). The alternative is owner-only tokens under a `.platform` class.

---

## 6. Where the code differs from the TARGET, with a proposal

| # | Target | Code today | Proposal |
|---|---|---|---|
| 1 | ~7 platform menu items | 8 items + whole Operations section when a store is picked; Platform Admins missing | New owner menu: Home, Organizations, Catalogue, Platform team, Plans & limits, Activity & support, Settings. Shown only when `isPlatformOwner` and no store open. Others keep today's menu unchanged. |
| 2 | Store ops only inside a store | Store ops mix into the same sidebar | "Store mode": sidebar shows store header, Back to Platform, then the existing Operations items (same visibility rules). |
| 3 | Organizations: searchable, paginated list | Cards, 4 decorative KPI cards, client paging, quota read for **every** org (N+1) | Table (Name, Status, Primary Admin, Stores used/limit, Members used/limit), search 300 ms, quota read only for rows on screen, no KPI cards. **Server paging BLOCKED**: `GET /access-control/organizations` returns a plain array; keep client paging. |
| 4 | One org page with 7 tabs | Drawer with 4 tabs (Overview, Stores, Members & users, Roles & permissions) | New route `/owner/organizations/:id/:tab?` page, reusing the tab components. Limits = own tab (moved from Overview). Catalogues and Activity tabs: see BLOCKED. `?org=` URLs redirect to the new page. |
| 5 | One "Add person" wizard (Details, Organization, Stores & roles, Review) | 5 different add-person forms | New `AddPersonWizard` using existing calls: `POST /users` with first store + role (backend adds membership, store access, role), then `PUT /access-control/users/{id}/stores/{storeId}` + `POST /access-control/assignments` for extra stores. Store "Employees" opens it with the store preselected. |
| 6 | Platform staff only in Platform team | CreateUserModal (Users page) lets the owner make a "platform team member"; PlatformUsersPage too | Platform team page = PlatformAdminsPage + "Add platform admin" (create account then authorize, the flow PlatformUsersPage already does). Remove the "platform member" option from the customer wizard. |
| 7 | Roles: preset by name; table under "Customize" | Role form shows the full permission grid | Role picker lists the store's roles by name (Manager, Employee are created by `setUpStore`); grid hidden behind "Customize". |
| 8 | Never one flat list of stores | /owner/stores is a flat list | Remove from owner menu; `/owner/stores` → `/owner/organizations` for the owner. Kept for Platform Admins (their home page). |
| 9 | One main button, same pattern, plain words | Mixed: "+ Add organization", "Members & users", "Authorize Platform Admin" | PageHeader everywhere, one primary button top right, words like "Add organization", "Add person", "Add platform admin". |
| 10 | Design system | See §5 | Tokens first, then restyle page by page. Only files I touch are converted; the old redirected pages are left as they are. |
| 11 | Sidebar drawer under 1024 | Breakpoint 768 in GlobalSidebar, DashboardLayout, TopBar, ui.css | Move to 1024 for the drawer; tables scroll; wizard full screen under 640. |

---

## 7. Proposed route map

| Old URL | New behaviour |
|---|---|
| /owner/platform-dashboard | Stays; becomes **Home**. |
| /owner/organizations | Stays (list). `?org=ID&tab=X` → `/owner/organizations/ID/X`. |
| /owner/organizations/:id/:tab? | **New** organization page. |
| /owner/platform-admin | → /owner/organizations |
| /owner/organization-admin | → /owner/organizations (owner); for appointment-only Platform Admins and Primary Admins: → /owner/organizations too, **only after** Delegations is ported (step 6). Until then unchanged. |
| /owner/users-legacy | → /owner/users |
| /owner/platform-users | → /owner/platform-team |
| /owner/platform-admins, /:id | → /owner/platform-team, /owner/platform-team/:id (old URLs redirect) |
| /owner/platform-team | **New** path, PlatformAdminsPage content (tabs: People, Roles) |
| /owner/catalogue/:tab? | **New** wrapper with tabs Products, Vehicles, Approvals; old /products, /vehicles, /product-approval stay working (no redirect needed, they keep their guards). |
| /owner/plans | **New**: one table of all organizations with store/member limits and use; edit limits (existing quota API). |
| /owner/activity | **New** placeholder page that states it is BLOCKED (no audit API) and links to support contact. |
| /owner/settings | **New**: own account details (read-only from session) and sign out. |
| /owner/stores | Owner → /owner/organizations; others unchanged. |
| /owner/users | Stays (all customer people across orgs, read/search). Not in owner menu; reachable from Organization > Members "See all people". |

Every redirect is a `<Navigate replace>` inside the same guard as today, so nobody gains access.

---

## 8. Build order (Phase 2), lint + build after each step

1. **Tokens and base**: update `tokens.css` values, add type scale; fix `ui.css` sizes to 12/14/16/20/24; no visual layout change yet.
2. **Shell**: GlobalSidebar restyle (light surface, brand selected state, lucide icons), owner menu (7 items), store mode with Back to Platform, TopBar breadcrumbs for the owner, drawer under 1024.
3. **Organizations list**: table, search, per-row quota, empty/error states, "Add organization" (dialog stays 2 steps: details+limits, then admin; create = 3 clicks: button, fill, Next/Create).
4. **Organization page with tabs**: Overview, Stores, Members, Roles, Limits (+ Catalogues/Activity as BLOCKED notes); "Open store" action; delete-organization danger zone with typed name.
5. **Add person wizard**: Members tab and store Employees view; Review step.
6. **Roles presets + Delegations** (port admin-grants from OrganizationAdminPage), then redirect `/organization-admin`.
7. **Platform team**: restyle PlatformAdminsPage/Detail, "Add platform admin" flow, redirects from /platform-users, /platform-admins.
8. **Home**: calm summary (needs-attention list: orgs at limit, orgs without Primary Admin, pending approvals count if readable), quick "Open a store" picker. Reuses `usePlatformOverview`.
9. **Catalogue wrapper, Plans & limits, Activity, Settings**.
10. **Redirects for old URLs**, colour proof by grep on changed files, checks at 390/768/1440 px with screenshots against a **mocked API** (no real database), bundle size after, final report appended here.

---

## 9. Risks

- **No Git** (your rule) means I cannot push Phase 2 to `posui`. I worked on a downloaded copy of the
  branch. I will hand over the changed files as a zip/patch in project files unless you allow me to push
  to a branch. (D2)
- Token value change affects store/POS pages that use tokens (D1).
- Organization list is not server-paginated; with many hundreds of orgs the page fetches all names
  (quotas only for the visible rows after step 3).
- Inactive stores: the org Stores tab uses `/access-control/stores` (active only). `GET /stores` lists
  inactive ones but has no organization filter in the code. I will show inactive stores in the tab only
  if the `/stores` rows carry `organizationId` (checked with a mock first; else noted as PARTLY).
- Platform Admins and Primary Admins also use `/organizations`, `/users`, `/stores`. Changes to shared
  pages must keep their behaviour; owner-only parts are behind `isPlatformOwner`.
- Store permission delegation (`/stores/{id}/permissions`) lives only in StoresPage. Until it is ported
  into Organization > Stores, the owner reaches it through a "Store settings" link to that page.
- Viewing on screen needs a mock API (Playwright route interception). I will not claim a screen works
  unless I ran and viewed it that way.

---

## 10. BLOCKED items (no endpoint or permission in this code)

| Item | Why |
|---|---|
| Organization > **Activity** tab, **Activity & support** page | No audit log / activity endpoint (the dashboard itself says "Needs an audit log or activity API"). Page shows a plain "not available yet" note. |
| Organization > **Catalogues** tab | No endpoint links a catalogue to an organization. Tab shows a note and a link to the global Catalogue. |
| **Plans** (named plan templates) | No plans endpoint. Plans & limits shows per-organization limits only (quota API exists). |
| Server pagination of Organizations | `GET /access-control/organizations` returns an array. |
| Platform-wide counts on Home (members, catalogue size) | No count endpoints (already noted on the dashboard). |
| Platform **Settings** beyond own account | No settings endpoint. |

---

## 11. Decisions I need from you

- **D1** Change shared token values (store/POS pages turn steel blue too)? Recommended: yes.
- **D2** How to deliver Phase 2 without Git: zip/patch in project files (default), or allow a push to a branch.
- **Approve** this plan and the build order in §8, or tell me what to change.

---

## Progress log (Phase 2)

_Phase 2 done on branch posui on top of 826aa30 (checkpoint tag ui-phase2-checkpoint-826aa30). Not committed, not pushed._

**Decisions taken:** D1 = yes, the shared tokens are used app-wide (store and POS screens still build and render). D2 = work left in the local folder, no zip and no push.

| # | Step | State | Notes |
|---|------|-------|-------|
| 1 | Design tokens and base styling | Done | tokens.css palette, type scale 12–24, weights 400–600; ui.css page, tabs, panel, note, wizard steps, full-screen dialog under 640px. |
| 2 | Sidebar, Platform and Store modes | Done | 7-item Platform menu. "Open store" switches to Store mode with Back to Platform and store items only. Platform pages always show the Platform menu. Drawer under 1024px. |
| 3 | Organizations list and organization page | Done | Table with search, status filter, 25 per page. `/owner/organizations/:id/:tab`. Create organization opens the new page (2 clicks + form). |
| 4 | Tabs Overview, Stores, Members, Roles, Limits | Done | Delete organization in Overview danger zone. Admin authority grants moved into Roles. Catalogues and Activity tabs show BLOCKED notes. |
| 5 | Add Person wizard | Done | Details → Organization → Stores & roles → Review. Uses POST /users then store access + role for extra stores. |
| 6 | Platform team | Done | List, filters, add from existing or new account. Detail page only relinked (still old styling). |
| 7 | Home | Done | Needs attention (limits), platform summary, open a store. |
| 8 | Catalogue | Done | One page with tabs Products and fitment, Vehicles, Approvals, each with its old guard. Inner pages keep old styling. |
| 9 | Plans & limits, Activity & support, Settings | Partly | Limits editing works. Named plans, activity log and platform settings are BLOCKED. |
| 10 | Redirects | Done | /owner/platform-admins(/:id), /platform-users → Platform team; /platform-admin, /organization-admin (owner only) → Organizations; /users-legacy → Users; ?org=&tab= → organization page. |

**BLOCKED (no backend endpoint):** organization catalogues, activity log, named plans, platform settings, server paging and search of organizations, platform-wide counts without one call per organization, list of organizations without a Primary Admin on Home.

**Still old or partly migrated:** PlatformAdminDetailPage and catalogue inner pages keep Tailwind colours. /owner/stores stays routed for store permission delegation and inactive stores (linked from the Stores tab). /owner/organization-admin redirects only the Platform Owner. CreateUserModal on /owner/users still offers "platform team member".

**Checks:** full lint 99 problems (22 errors, 77 warnings), same as before; changed files lint clean. Build passes. JS 2,606,824 → 2,546,682 B; CSS 618,774 → 608,393 B; sidebar logo 5 MB → 58 KB. Colour search of changed files: no hex, rgb or gradients except tokens.css and one old line in PlatformAdminDetailPage. Screens checked with a mocked API at 1440, 768 and 390: Home, Organizations, organization tabs, wizard end to end, Store mode and Back to Platform, Platform team, Catalogue, Plans, Activity, Settings, drawer, all redirects.

### Follow-up (backend allowed)

- **Plans dropped.** "Plans & limits" is gone from the menu; `/owner/plans` redirects to Organizations. Limits stay on each organization's Limits tab. `PlansLimitsPage.jsx` is kept but not routed.
- **New backend endpoints** (Platform Owner only, read-only, no migration):
  - `GET /access-control/organizations/page?page&size&search&status`: one page with usage and Primary Admin per row. Size capped at 100.
  - `GET /access-control/platform/summary`: organization totals, membership totals, people with an active membership, and active organizations without an active Primary Admin (up to 20 listed, plus a count).
  - Files: `PlatformOverviewController`, `PlatformOverviewService`, `OrganizationSummaryDTO`, `OrganizationPageResponseDTO`, `PlatformSummaryDTO`, plus new queries in `OrganizationRepository` and `OrganizationMembershipRepository`. Existing endpoints are unchanged.
- **UI:** the Organizations list uses server paging and search for the Platform Owner. If the backend is older, it falls back to the full list. Home lists organizations without a Primary Admin and shows people and membership totals.
- **Old-look pages:** the catalogue pages and the Platform Admin detail page now use token colours only. 796 raw colours in their CSS and JSX were mapped onto tokens, Tailwind palette classes are retinted via `.ui-retint`, and emoji were replaced with lucide icons.
- **Checks:** backend `compileJava` passes. Frontend build passes. Full lint is still 99 problems (22 errors, 77 warnings), same as the start. JS 2,549,019 B, CSS 627,330 B. Screens checked with a mocked API: Home, Organizations (page 2 of 2), Platform Admin detail, and all three catalogue tabs.
- **Not done, waiting on a decision:** activity log, organization catalogues, platform settings.
