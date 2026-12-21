import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { PageSkeleton } from "../components/ui/StateViews";

const LoginPage = lazy(() => import("../pages/LoginPage"));
const OwnerRoutes = lazy(() => import("../owner/routes/OwnerRoutes"));
const StoreRoutes = lazy(() => import("../store/routes/StoreRoutes"));
const POSRoutes = lazy(() => import("../pos/routes/POSRoutes"));
const LeadStaffRoutes = lazy(() => import("../store/routes/LeadStaffRoutes"));
import PublicRoute from "../auth/PublicRoute";

import ProtectedRoute from "../auth/ProtectedRoute";
const UnauthorizedPage = lazy(() => import("../pages/UnauthorizedPage"));
const ChooseStorePage = lazy(() => import("../pages/ChooseStorePage"));

function AppRoutesNew() {
  return (
    <Suspense fallback={<PageSkeleton />}>
    <Routes>

      <Route
        path="/"
        element={<Navigate to="/login" replace />}
      />

      <Route
        path="/login"
        element={
            <PublicRoute>
                <LoginPage />
            </PublicRoute>
        }
      />
      <Route
        path="/unauthorized"
        element={<UnauthorizedPage />}
      />
      <Route
        path="/choose-store"
        element={<ChooseStorePage />}
      />

      <Route
        path="/owner/*"
        element={
          <ProtectedRoute
            requiredPermissions={[
              "EMPLOYEES.VIEW", "STORES.VIEW", "STORES.UPDATE", "CATALOGUE.VIEW", "VEHICLES.VIEW",
              "INVENTORY.VIEW", "PURCHASE_ORDERS.VIEW", "SALES.VIEW",
              "CUSTOMERS.VIEW", "LEADS.VIEW", "REPORTS.VIEW", "DASHBOARD.VIEW",
              "ROLES.VIEW", "PERMISSIONS.VIEW",
              // Every permission some child route accepts; each child still has its own guard.
              "CATALOGUE.CREATE", "CATALOGUE.UPDATE", "LOCAL_PRODUCTS.APPROVE",
              "PROFORMA.VIEW", "PROFORMA.CREATE", "VENDORS.VIEW", "SALES.CREATE", "SALES.PAYMENT",
              "EMPLOYEES.CREATE", "EMPLOYEES.UPDATE", "ROLES.ASSIGN", "STORE_ACCESS.MANAGE",
              "PERMISSIONS.MANAGE",
              // Organization Admins: organization pages only; each child still has its own guard.
              "ORG_STORES.VIEW", "ORG_STORES.CREATE", "ORG_STORES.UPDATE", "ORG_MEMBERS.VIEW", "ORG_MEMBERS.MANAGE",
              "ORG_STORE_ACCESS.MANAGE", "ORG_ROLES.VIEW", "ORG_ROLES.MANAGE", "ORG_ROLES.ASSIGN", "ORG_REPORTS.VIEW", "ORG_ACTIVITY.VIEW"
            ]}
            // Let an active Organization Primary Admin and an appointment-delegated Platform Admin
            // reach OwnerRoutes; every child route keeps its own guard and opts into these
            // exceptions itself.
            allowPrimaryAdmin
            allowOrgAdminAppointment
          >
            <OwnerRoutes />
          </ProtectedRoute>
        }
      />

      <Route
        path="/store/*"
        element={
          <ProtectedRoute
            requiredPermissions={[
              "INVENTORY.VIEW", "PURCHASE_ORDERS.VIEW", "SALES.VIEW",
              "CUSTOMERS.VIEW", "LEADS.VIEW", "REPORTS.VIEW", "EMPLOYEES.VIEW",
              "ROLES.VIEW", "PERMISSIONS.VIEW",
              // Every permission some child route accepts; each child still has its own guard.
              "DASHBOARD.VIEW", "LEADS.CREATE", "PROFORMA.VIEW", "PROFORMA.CREATE",
              "SALES.CREATE", "SALES.PAYMENT", "VENDORS.VIEW", "WHATSAPP.VIEW", "ORG_ROLES.VIEW"
            ]}
          >
            <StoreRoutes />
          </ProtectedRoute>
        }
      />

      <Route
        path="/pos/*"
        element={
          <ProtectedRoute
            requiredPermissions={["SALES.VIEW", "SALES.CREATE", "SALES.PAYMENT"]}
          >
            <POSRoutes />
          </ProtectedRoute>
        }
      />

      <Route path="/salesperson/*" element={
        <ProtectedRoute requiredPermissions={["LEADS.VIEW", "SALES.VIEW"]}><LeadStaffRoutes role="Store Salesperson" /></ProtectedRoute>
      } />
      <Route path="/procurement/*" element={
        <ProtectedRoute requiredPermissions={["LEADS.VIEW", "LEADS.PROCUREMENT"]}><LeadStaffRoutes role="Procurement Specialist" /></ProtectedRoute>
      } />
      <Route path="*" element={<Navigate to="/unauthorized" replace />} />
    </Routes>
    </Suspense>
  );
}

export default AppRoutesNew;
