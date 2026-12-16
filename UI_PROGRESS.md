# UI cleanup progress

Checks used after each step: `npm run lint` (compared with the start: 23 errors, 209 warnings, all old)
and `npm run build`. Nothing has been checked on screen.

## Step 1: shared UI parts - DONE
Files: `src/components/ui/` (Button, DataTable, FormField, Dialog, ConfirmDialog, useConfirm, StateViews,
ui.css, README.md), `src/styles/tokens.css` (new tokens only).
Checked: lint (no new problems), build OK.
Left: old pages are not rewritten (on purpose).

## Step 2: dead ends - DONE
Files: new `store/pages/StoreReportsMenuPage.jsx/.css`, `store/pages/CustomersPage.jsx/.css`;
changed `store/routes/StoreRoutes.jsx`, `owner/routes/OwnerRoutes.jsx`, `config/navigationConfig.js`,
`services/reportService.js`, `store/pages/CustomerDetailsPage.jsx`.
- /store/reports is now a report menu. /store/customers and /owner/customers added (CUSTOMERS.VIEW).
- The customer API has no paging, so paging is done in the browser.
- Fixed on the way: the customer details page did not send a store ID, which the backend requires.
Checked: lint (no new problems), build OK.
Left: `/owner/reports/store-wise` still uses the old page with "Coming Soon" buttons (not part of /store/reports).

## Step 3: POS and sidebar on small screens - DONE
Files: `pos/layouts/POSLayout.jsx`, `pos/layouts/POSLayout.css`, `components/GlobalSidebar.jsx`,
new `utils/useMediaQuery.js`.
- Under 900px: full-width products, slide-up cart with a bottom bar, wrapping top bar, 44px buttons.
- Under 768px: sidebar starts as the narrow icon rail and closes after a menu choice; the saved
  desktop choice is not changed.
Checked: lint (no new problems), build OK.

## Step 4: hide actions without permission - DONE
Files: `owner/components/vehicles/Vehicle{Makes,Models,Generations,Variants}Section.jsx`,
`owner/components/products/{Categories,Masters,CrossReference,ProductAttributes}Section.jsx`.
Codes (the same ones the backend checks): vehicles VEHICLES.MANAGE; Categories and Subcategories
CATALOGUE.CREATE; Cross References CATALOGUE.CREATE (add, upload) and CATALOGUE.UPDATE (delete);
Specifications CATALOGUE.CREATE (new) and CATALOGUE.UPDATE (edit, status, category fields).
Checked: lint (no new problems), build OK.

## Step 5: top bar with store picker - DONE (one limit)
Files: new `components/TopBar.jsx/.css`, `utils/storeGroups.js`; changed `owner/layouts/DashboardLayout.jsx`,
`components/GlobalSidebar.jsx` (store dropdown removed, "no store" note), `owner/pages/DashboardHome.jsx`
(its own store dropdown removed; follows the top bar), `owner/components/Sidebar.css`,
`components/SelectStoreNotice.jsx` and 7 pages whose message said "sidebar".
- The store lists contain active stores only, so the status shown is normally "Active".
- LIMIT: for Platform Admins the store list has no Organization ID (backend), so their stores are
  grouped under "Your stores". Needs a backend change to fix.
Checked: lint (no new problems), build OK.

## Step 6: browser pop-ups replaced - DONE
Files: `owner/components/leads/{LeadCreate,LeadList,LeadProcurementDrawer,LeadFollowupDrawer}.jsx`,
`pos/pages/{PaymentPageor,CheckoutPage}.jsx`, `owner/components/inventory/BarcodeGeneratePage.jsx`,
`sales/pages/SalesPage.jsx` (type invoice number), `owner/pages/StoresPage.jsx` (type store name),
`owner/pages/PlatformAdminPage.jsx` (type Organization name), `main.jsx` and `styles/tokens.css`
(toasts show above drawers). No API call changed.
Left: other files still use alert()/confirm(); they were not in the list.
Checked: lint (no new problems), build OK.

## Step 7: unused files (report only, nothing deleted) - DONE
Last commit was read with `git log` (read only). Not imported by any route or used file:
- `owner/pages/UnifiedUsersPage.jsx` - CHECK BEFORE DELETING - a1b766e (2026-12-09, Unified User Management)
- `owner/components/users/` (6 files) - used only by each other and UnifiedUsersPage - a1b766e
- `owner/pages/PlatformOrganizationPage.jsx` - 8fcfb63 (RBAC routes, Platform/Org Admin flows)
- `owner/pages/SettingsPage.jsx` and `owner/components/settings/InvoiceTemplateSettings.jsx` (used only by it) - e33ef13
- `owner/pages/VehiclePage.jsx`, `owner/components/vehicles/VehiclePage.jsx` - 6be43e1
- `owner/components/productreqest/ProductApprovalPage.jsx`, `auth/routeResolver.js` - 5ae2938
- `dashboard/pages/InvoicePage.jsx` - c6b49fe
- `store/pages/StoreReportDashboardPage.jsx` - 9d66c89
- `owner/components/leads/LeadProcurementTable.jsx` - bfa8421
- `zip/` - 6b503c8; `backup/` - 9d66c89; `deals2wheels-smartstore-frontend/` - 6c1ae41
- `deals2wheels-smartstore-frontend/reports.zip` - dea202f; `owner/pages.zip` - be547e3; `pos/pages.zip` - 9d66c89

## Final checks
- Lint: no new problems (23 errors and 209 warnings are old). Build: OK.
- Tests: the same tests fail as on the code before these steps.
- Checked on screen with a copy built to call a FAKE local server (no real backend or database):
  report menu, customer list to customer report, top bar picker and switching, no-store message,
  view-only vs full buttons on vehicle and catalogue tabs, invoice delete dialog, phone view of
  reports and POS, desktop POS.
- Fault found and fixed during this check: the POS top bar overlapped on a phone
  (`pos/layouts/POSLayout.css`).
- Not checked on screen: lead, payment, checkout and barcode messages; lead item delete; store and
  Organization delete; adding a product to the POS cart on a phone.
- Also left: non-members see "Organization #<id>" in the picker (no name is sent to them);
  Platform Admins see "Your stores"; `/owner/reports/store-wise` still has "Coming Soon" buttons;
  Store activate/deactivate still uses a browser pop-up.
