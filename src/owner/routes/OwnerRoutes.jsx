import { Routes, Route, Navigate } from "react-router-dom";
import { PageSkeleton } from "../../components/ui/StateViews";
import { lazy, Suspense } from "react";

import DashboardLayout from "../layouts/DashboardLayout";
import ProtectedRoute from "../../auth/ProtectedRoute";
import PlatformOwnerRoute from "../../auth/PlatformOwnerRoute";
import { OrganizationAdminRedirect, OwnerRedirect, PlatformAdminDetailRedirect, RolesRedirect } from "./LegacyRedirects";

const LeadOfferPage = lazy(() => import("../../sales/pages/LeadOfferPage"));
const DashboardHome = lazy(() => import("../pages/DashboardHome"));
const ProductPage = lazy(() => import("../pages/ProductPage"));

const VehicleManagement = lazy(
  () => import("../components/vehicles/VehicleManagement")
);

const InventoryPage = lazy(() => import("../pages/InventoryPage"));
const PurchasesPage = lazy(() => import("../pages/PurchasesPage"));
const ReportsPage = lazy(() => import("../pages/ReportsPage"));
const AssignedStoresPage = lazy(() => import("../pages/AssignedStoresPage"));
const UnifiedUsersPage = lazy(() => import("../pages/UnifiedUsersPage"));
const UnifiedOrganizationsPage = lazy(() => import("../pages/UnifiedOrganizationsPage"));

const ProductApprovalPage = lazy(
  () => import("../pages/ProductApprovalPage")
);

const InvoiceTemplateSettings = lazy(() => import("../components/settings/InvoiceTemplateSettings"));
const SalesPage = lazy(() => import("../../sales/pages/SalesPage"));
const NewSalePage = lazy(() => import("../../sales/pages/NewSalePage"));

const SaleBulkUploadPage = lazy(
  () => import("../../sales/pages/SaleBulkUploadPage")
);

const ProformaListPage = lazy(
  () => import("../../sales/pages/ProformaListPage")
);

const ProformaViewPage = lazy(
  () => import("../../sales/pages/ProformaViewPage")
);

const PaymentPage = lazy(
  () => import("../../pos/pages/PaymentPageor")
);

const ProductManagePage = lazy(
  () => import("../components/inventory/ProductManagePage")
);


const LeadList = lazy(
  () => import("../components/leads/LeadList")
);



const InvoicePage = lazy(
  () => import("../../pos/pages/InvoicePage")
);

const LeadDetails = lazy(
  () => import("../components/leads/LeadDetails")
);

const PlatformRolesPage = lazy(
  () => import("../pages/PlatformRolesPage")
);

const PlatformAdminsPage = lazy(
  () => import("../pages/PlatformAdminsPage")
);

const PlatformAdminDetailPage = lazy(
  () => import("../pages/PlatformAdminDetailPage")
);

const StoreWiseReportPage = lazy(() => import("../../store/pages/StoreWiseReportPage"));
const InventoryReportPage = lazy(() => import("../../store/pages/inventoryReportPage"));
const SalesReportPage = lazy(() => import("../../store/pages/SalesReportPage"));
const LowStockReportPage = lazy(() => import("../../store/pages/LowStockReportPage"));
const CustomerReportPage = lazy(() => import("../../store/pages/CustomerReportPage"));
const CustomerDetailsPage = lazy(() => import("../../store/pages/CustomerDetailsPage"));

const CustomersPage = lazy(() => import("../../store/pages/CustomersPage"));

const PlatformHomePage = lazy(() => import("../pages/SimpleHomePage"));
const NewCompanyPage = lazy(() => import("../pages/NewCompanyPage"));
const OrganizationWorkspacePage = lazy(() => import("../pages/OrganizationWorkspacePage"));
const CataloguePage = lazy(() => import("../pages/CataloguePage"));
const ActivitySupportPage = lazy(() => import("../pages/ActivitySupportPage"));
const PlatformSettingsPage = lazy(() => import("../pages/PlatformSettingsPage"));

const ownerPage = (page) => (
  <PlatformOwnerRoute>
    <DashboardLayout>{page}</DashboardLayout>
  </PlatformOwnerRoute>
);

function OwnerRoutes() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Routes>
        <Route
          path="/platform-dashboard"
          element={
            <PlatformOwnerRoute>
              <DashboardLayout>
                <PlatformHomePage />
              </DashboardLayout>
            </PlatformOwnerRoute>
          }
        />

        <Route
          path="/sales/proforma/:id/lead"
          element={
            <ProtectedRoute requiredPermissions={["PROFORMA.VIEW", "LEADS.VIEW"]}>
              <DashboardLayout>
                <LeadOfferPage />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/dashboard"
          element={
            <ProtectedRoute requiredPermissions={["DASHBOARD.VIEW"]}>
              <DashboardLayout>
                <DashboardHome />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/products"
          element={
            <ProtectedRoute requiredPermissions={["CATALOGUE.VIEW", "CATALOGUE.CREATE", "CATALOGUE.UPDATE"]}>
              <DashboardLayout>
                <ProductPage />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/product-approval"
          element={
            <ProtectedRoute requiredPermissions={["LOCAL_PRODUCTS.APPROVE"]} allowPrimaryAdmin allowPlatformOwner>
              <DashboardLayout>
                <ProductApprovalPage />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="inventory/products/:inventoryId/manage"
          element={
            <ProtectedRoute requiredPermissions={["INVENTORY.VIEW"]}>
              <ProductManagePage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/vehicles"
          element={
            <ProtectedRoute requiredPermissions={["VEHICLES.VIEW"]}>
              <DashboardLayout>
                <VehicleManagement />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/inventory"
          element={
            <ProtectedRoute requiredPermissions={["INVENTORY.VIEW"]}>
              <DashboardLayout>
                <InventoryPage />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/purchases"
          element={
            <ProtectedRoute requiredPermissions={["PURCHASE_ORDERS.VIEW", "VENDORS.VIEW"]}>
              <DashboardLayout>
                <PurchasesPage />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/sales"
          element={
            <ProtectedRoute requiredPermissions={["SALES.VIEW"]}>
              <DashboardLayout>
                <SalesPage />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/sales/edit/:orderId"
          element={
            // Editing an invoice is an amendment: the backend requires SALES.CREATE in the invoice's store.
            <ProtectedRoute requiredPermissions={["SALES.CREATE"]}>
              <DashboardLayout>
                <NewSalePage />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/sales/new"
          element={
            <ProtectedRoute requiredPermissions={["SALES.CREATE"]}>
              <DashboardLayout>
                <NewSalePage />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/sales/import-items"
          element={
            <ProtectedRoute requiredPermissions={["SALES.CREATE"]}>
              <DashboardLayout>
                <SaleBulkUploadPage />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/sales/proforma"
          element={
            <ProtectedRoute requiredPermissions={["PROFORMA.VIEW"]}>
              <DashboardLayout>
                <ProformaListPage />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/sales/proforma/new"
          element={
            <ProtectedRoute requiredPermissions={["PROFORMA.CREATE"]}>
              <DashboardLayout>
                <NewSalePage documentMode="PROFORMA" />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/sales/proforma/import-items"
          element={
            <ProtectedRoute requiredPermissions={["PROFORMA.CREATE"]}>
              <DashboardLayout>
                <SaleBulkUploadPage documentMode="PROFORMA" />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/sales/proforma/:id/edit"
          element={
            <ProtectedRoute requiredPermissions={["PROFORMA.CREATE"]}>
              <DashboardLayout>
                <NewSalePage documentMode="PROFORMA" />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/sales/proforma/:id"
          element={
            <ProtectedRoute requiredPermissions={["PROFORMA.VIEW"]}>
              <DashboardLayout>
                <ProformaViewPage />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/sales/leads"
          element={
            <ProtectedRoute requiredPermissions={["LEADS.VIEW"]}>
              <DashboardLayout>
                <Suspense fallback={<div className="ref-kanban-empty-wrap" style={{ minHeight: "50vh", display: "flex", alignItems: "center", justifyContent: "center" }}><strong>Loading leads module...</strong></div>}>
                  <LeadList />
                </Suspense>
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/sales/leads/:id"
          element={
            <ProtectedRoute requiredPermissions={["LEADS.VIEW"]}>
              <DashboardLayout>
                <LeadDetails />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />


        <Route
          path="/sales/payment/:orderId"
          element={
            <ProtectedRoute requiredPermissions={["SALES.PAYMENT"]}>
              <DashboardLayout>
                <PaymentPage />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/sales/invoice-settings"
          element={
            <ProtectedRoute requiredPermissions={["SALES.VIEW", "INVOICE_SETTINGS.MANAGE", "ORG_STORES.UPDATE"]}>
              <DashboardLayout>
                <InvoiceTemplateSettings />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/sales/invoice/:orderId"
          element={
            <ProtectedRoute requiredPermissions={["SALES.VIEW"]}>
              <DashboardLayout>
                <InvoicePage />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/reports"
          element={
            <ProtectedRoute requiredPermissions={["REPORTS.VIEW"]}>
              <DashboardLayout>
                <ReportsPage />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/reports/store-wise"
          element={
            <ProtectedRoute requiredPermissions={["REPORTS.VIEW"]}>
              <DashboardLayout>
                <StoreWiseReportPage />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/reports/inventory"
          element={
            <ProtectedRoute requiredAllPermissions={["REPORTS.VIEW", "INVENTORY.VIEW"]}>
              <DashboardLayout>
                <InventoryReportPage />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/reports/sales"
          element={
            <ProtectedRoute requiredPermissions={["REPORTS.VIEW"]}>
              <DashboardLayout>
                <SalesReportPage />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/reports/low-stock"
          element={
            <ProtectedRoute requiredAllPermissions={["REPORTS.VIEW", "INVENTORY.VIEW"]}>
              <DashboardLayout>
                <LowStockReportPage />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/reports/customers"
          element={
            <ProtectedRoute requiredPermissions={["REPORTS.VIEW"]}>
              <DashboardLayout>
                <CustomerReportPage />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/reports/customers/:id"
          element={
            <ProtectedRoute requiredPermissions={["REPORTS.VIEW"]}>
              <DashboardLayout>
                <CustomerDetailsPage />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/customers"
          element={
            <ProtectedRoute requiredPermissions={["CUSTOMERS.VIEW"]}>
              <DashboardLayout>
                <CustomersPage />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/stores"
          element={
            <ProtectedRoute requiredPermissions={["STORES.VIEW"]}>
              {/* The owner manages stores on each organization's page. */}
              <OwnerRedirect to="/owner/organizations">
                <DashboardLayout>
                  <AssignedStoresPage />
                </DashboardLayout>
              </OwnerRedirect>
            </ProtectedRoute>
          }
        />

        <Route
          path="/users"
          element={
            // Mirrors who GET /users/directory accepts; the backend scopes the rows it returns.
            <ProtectedRoute
              requiredPermissions={["EMPLOYEES.VIEW", "ORG_MEMBERS.VIEW", "ORG_MEMBERS.MANAGE"]}
              allowPlatformOwner
              allowPrimaryAdmin
              allowPlatformUserDirectory
            >
              <DashboardLayout>
                <UnifiedUsersPage />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        {/* Old address of the users page. */}
        <Route
          path="/users-legacy"
          element={
            <ProtectedRoute requiredPermissions={["EMPLOYEES.VIEW"]}>
              {/* Replaced by /owner/users (same data, broader guard). */}
              <Navigate to="/owner/users" replace />
            </ProtectedRoute>
          }
        />

        {/* Role and permission management */}
        <Route
          path="/roles"
          element={
            // Old address: platform, organization and store roles now live in their own places.
            <ProtectedRoute requiredPermissions={["ROLES.VIEW", "PERMISSIONS.VIEW", "ORG_ROLES.VIEW"]}>
              <RolesRedirect />
            </ProtectedRoute>
          }
        />

        <Route
          path="/platform-admin"
          element={
            // Organization management (its navigation entry is Platform Owner only; quotas and
            // organization changes are Platform Owner-only on the backend). Not an OR of store permissions.
            <PlatformOwnerRoute>
              {/* Organization management moved to /owner/organizations (delete is on Overview). */}
              <Navigate to="/owner/organizations" replace />
            </PlatformOwnerRoute>
          }
        />

        {/* P1 §11: Platform Admin authorizations, now "Platform team". Platform Owner only. */}
        <Route path="/organizations/new" element={ownerPage(<NewCompanyPage />)} />
        <Route path="/platform-team" element={ownerPage(<PlatformAdminsPage />)} />
        {["roles", "permissions"].map((view) => (
          <Route
            key={view}
            path={view === "roles" ? "/platform-team/roles" : "/platform-team/roles/permissions"}
            element={
              // The owner, and a Platform Admin allowed to read roles; only the owner gets edit buttons.
              <ProtectedRoute requireFlag="canManageSystemRoles">
                <DashboardLayout>
                  <PlatformRolesPage view={view} />
                </DashboardLayout>
              </ProtectedRoute>
            }
          />
        ))}
        <Route path="/platform-team/:id" element={ownerPage(<PlatformAdminDetailPage />)} />
        <Route
          path="/platform-admins"
          element={
            <PlatformOwnerRoute>
              <Navigate to="/owner/platform-team" replace />
            </PlatformOwnerRoute>
          }
        />
        <Route
          path="/platform-admins/:id"
          element={
            <PlatformOwnerRoute>
              <PlatformAdminDetailRedirect />
            </PlatformOwnerRoute>
          }
        />
        <Route
          path="/platform-users"
          element={
            // Account creation for platform staff is now "Add platform admin" on Platform team.
            <PlatformOwnerRoute>
              <Navigate to="/owner/platform-team" replace />
            </PlatformOwnerRoute>
          }
        />

        <Route path="/catalogue" element={ownerPage(<CataloguePage />)} />
        <Route path="/catalogue/:tab" element={ownerPage(<CataloguePage />)} />
        {/* Plans are not part of the product; limits are set on each organization's Limits tab. */}
        <Route path="/plans" element={ownerPage(<Navigate to="/owner/organizations" replace />)} />
        <Route path="/activity" element={ownerPage(<ActivitySupportPage />)} />
        {/* The signed-in person's own account, opened from the Product Approval and Product Management
            profile menus too, so everyone who can open those pages can open these. */}
        {[["/settings", "Settings"], ["/profile", "My profile"]].map(([path, title]) => (
          <Route
            key={path}
            path={path}
            element={
              <ProtectedRoute requiredPermissions={["LOCAL_PRODUCTS.APPROVE", "CATALOGUE.VIEW", "CATALOGUE.CREATE", "CATALOGUE.UPDATE"]} allowPrimaryAdmin allowPlatformOwner>
                <DashboardLayout><PlatformSettingsPage title={title} /></DashboardLayout>
              </ProtectedRoute>
            }
          />
        ))}

        <Route
          path="/organizations"
          element={
            <ProtectedRoute requireFlag="canViewOrganizationWorkspace">
              <DashboardLayout>
                <UnifiedOrganizationsPage />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/organizations/:organizationId/:tab?"
          element={
            // Same guard as the list; the page also requires the id to be in the caller's own directory.
            <ProtectedRoute requireFlag="canViewOrganizationWorkspace">
              <DashboardLayout>
                <OrganizationWorkspacePage />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/organization-admin"
          element={
            <ProtectedRoute
              requiredPermissions={["EMPLOYEES.VIEW", "EMPLOYEES.CREATE", "EMPLOYEES.UPDATE", "ROLES.ASSIGN", "STORE_ACCESS.MANAGE", "PERMISSIONS.MANAGE"]}
              allowOrgAdminAppointment
              allowPrimaryAdmin
            >
              {/* Old address: organizations have their own pages now. */}
              <OrganizationAdminRedirect />
            </ProtectedRoute>
          }
        />
      <Route path="*" element={<Navigate to="/unauthorized" replace />} />
      </Routes>
    </Suspense>
  );
}

export default OwnerRoutes;