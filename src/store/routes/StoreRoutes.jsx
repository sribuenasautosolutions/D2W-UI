import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { PageSkeleton } from "../../components/ui/StateViews";
import DashboardLayout from "../../owner/layouts/DashboardLayout";
import ProtectedRoute from "../../auth/ProtectedRoute";

const LeadDetails = lazy(
  () => import("../../owner/components/leads/LeadDetails")
);

const LeadOfferPage = lazy(
  () => import("../../sales/pages/LeadOfferPage")
);

const DashboardHome = lazy(
  () => import("../../owner/pages/DashboardHome")
);

const InventoryPage = lazy(
  () => import("../../owner/pages/InventoryPage")
);
const ProductManagePage = lazy(() => import("../../owner/components/inventory/ProductManagePage"));

const PurchasesPage = lazy(
  () => import("../../owner/pages/PurchasesPage")
);


const RoleManagementPage = lazy(
  () => import("../../owner/pages/RoleManagementPage")
);

const InvoicePage = lazy(
  () => import("../../pos/pages/InvoicePage")
);

const InvoiceTemplateSettings = lazy(
  () => import("../../owner/components/settings/InvoiceTemplateSettings")
);

const SalesPage = lazy(
  () => import("../../sales/pages/SalesPage")
);

const NewSalePage = lazy(
  () => import("../../sales/pages/NewSalePage")
);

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

const LeadCreate = lazy(
  () => import("../../owner/components/leads/LeadCreate")
);

const LeadList = lazy(
  () => import("../../owner/components/leads/LeadList")
);

const WhatsAppChats = lazy(() => import("../../owner/components/leads/WhatsAppChats"));

const WhatsAppConnect = lazy(() => import("../../owner/components/leads/WhatsAppConnect"));

const StoreReportsMenuPage = lazy(
  () => import("../../store/pages/StoreReportsMenuPage")
);

const CustomersPage = lazy(
  () => import("../../store/pages/CustomersPage")
);

const InventoryReportPage = lazy(
  () => import("../../store/pages/inventoryReportPage")
);

const SalesReportPage = lazy(
  () => import("../../store/pages/SalesReportPage")
);

const LowStockReportPage = lazy(
  () => import("../../store/pages/LowStockReportPage")
);

const CustomerReportPage = lazy(
  () => import("../../store/pages/CustomerReportPage")
);

const CustomerDetailsPage = lazy(
  () => import("../../store/pages/CustomerDetailsPage")
);

function StoreRoutes() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Routes>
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
          path="/inventory/products/:inventoryId/manage"
          element={
            <ProtectedRoute requiredPermissions={["INVENTORY.VIEW"]}>
              <ProductManagePage />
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
          path="/sales/leads/chats"
          element={
            <ProtectedRoute requiredPermissions={["WHATSAPP.VIEW"]}>
              <DashboardLayout>
                <WhatsAppChats />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/sales/leads/whatsapp"
          element={
            <ProtectedRoute requiredPermissions={["WHATSAPP.VIEW"]}>
              <DashboardLayout>
                <WhatsAppConnect />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/sales/leads/new"
          element={
            <ProtectedRoute requiredPermissions={["LEADS.CREATE"]}>
              <DashboardLayout>
                <LeadCreate />
              </DashboardLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/sales/edit/:orderId"
          element={
            // Editing an invoice is an amendment: the backend requires SALES.CREATE in the invoice's store.
            <ProtectedRoute requiredPermissions={["SALES.CREATE"]}>
              <NewSalePage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/sales/new"
          element={
            <ProtectedRoute requiredPermissions={["SALES.CREATE"]}>
              <NewSalePage />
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
              <NewSalePage documentMode="PROFORMA" />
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
              <NewSalePage documentMode="PROFORMA" />
            </ProtectedRoute>
          }
        />

        <Route
          path="/sales/proforma/:id"
          element={
            <ProtectedRoute requiredPermissions={["PROFORMA.VIEW"]}>
              <ProformaViewPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/sales/invoice/:orderId"
          element={
            <ProtectedRoute requiredPermissions={["SALES.VIEW"]}>
              <InvoicePage />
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
          path="/users"
          element={
            <ProtectedRoute requiredPermissions={["EMPLOYEES.VIEW"]}>
              {/* Old address of the users page. */}
              <Navigate to="/owner/users" replace />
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

        {/* Reports */}
        <Route
          path="/reports"
          element={
            <ProtectedRoute requiredPermissions={["REPORTS.VIEW"]}>
              <DashboardLayout>
                <StoreReportsMenuPage />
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
          path="/roles"
          element={
            <ProtectedRoute requiredPermissions={["ROLES.VIEW", "PERMISSIONS.VIEW", "ORG_ROLES.VIEW"]}>
              <DashboardLayout>
                <RoleManagementPage />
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
        <Route path="*" element={<Navigate to="/unauthorized" replace />} />
      </Routes>
    </Suspense>
  );
}

export default StoreRoutes;