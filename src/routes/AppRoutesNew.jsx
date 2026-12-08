import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";

const LoginPage = lazy(() => import("../pages/LoginPage"));
const OwnerRoutes = lazy(() => import("../owner/routes/OwnerRoutes"));
const StoreRoutes = lazy(() => import("../store/routes/StoreRoutes"));
const POSRoutes = lazy(() => import("../pos/routes/POSRoutes"));
const LeadStaffRoutes = lazy(() => import("../store/routes/LeadStaffRoutes"));
import PublicRoute from "../auth/PublicRoute";

import ProtectedRoute from "../auth/ProtectedRoute";
const UnauthorizedPage = lazy(() => import("../pages/UnauthorizedPage"));

function AppRoutesNew() {
  return (
    <Suspense fallback={<div role="status">Loading page…</div>}>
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
        path="/owner/*"
        element={
          <ProtectedRoute
            requiredPermissions={[
              "EMPLOYEES.VIEW", "STORES.VIEW", "STORES.UPDATE", "CATALOGUE.VIEW", "VEHICLES.VIEW",
              "INVENTORY.VIEW", "PURCHASE_ORDERS.VIEW", "SALES.VIEW",
              "CUSTOMERS.VIEW", "LEADS.VIEW", "REPORTS.VIEW", "DASHBOARD.VIEW",
              "ROLES.VIEW", "PERMISSIONS.VIEW"
            ]}
            // Let an active Organization Primary Admin and an appointment-delegated Platform Admin
            // reach OwnerRoutes; every child route keeps its own guard, and only
            // /owner/organization-admin opts into these two exceptions there.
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
              "ROLES.VIEW", "PERMISSIONS.VIEW"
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
