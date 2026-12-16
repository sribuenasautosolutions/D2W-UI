import { lazy, Suspense } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import PageHeader from "../../components/ui/PageHeader";
import { EmptyState, PageSkeleton } from "../../components/ui/StateViews";

const ProductPage = lazy(() => import("./ProductPage"));
const VehicleManagement = lazy(() => import("../components/vehicles/VehicleManagement"));
const ProductApprovalPage = lazy(() => import("./ProductApprovalPage"));

/**
 * The global Catalogue in one place. Each tab shows the existing page, and only when the caller
 * meets that page's own route guard (the old /owner/products, /owner/vehicles and
 * /owner/product-approval routes keep working with the same guards).
 */
export default function CataloguePage() {
    const { tab } = useParams();
    const navigate = useNavigate();
    const { user, hasAnyPermission, hasPermission } = useAuth();
    const isPlatformOwner = user?.platformOwner === true;

    const tabs = [
        // The Platform Owner manages the global catalogue directly (the backend grants it
        // CATALOGUE.CREATE/UPDATE and VEHICLES.VIEW/MANAGE); everyone else needs the permission.
        (isPlatformOwner || hasAnyPermission(["CATALOGUE.VIEW", "CATALOGUE.CREATE", "CATALOGUE.UPDATE"])) && { id: "products", label: "Products and fitment", Page: ProductPage },
        (isPlatformOwner || hasPermission("VEHICLES.VIEW")) && { id: "vehicles", label: "Vehicles", Page: VehicleManagement },
        (isPlatformOwner || hasPermission("LOCAL_PRODUCTS.APPROVE")) && { id: "approvals", label: "Approvals", Page: ProductApprovalPage },
    ].filter(Boolean);

    const active = tabs.find((t) => t.id === tab) || tabs[0];
    if (active && tab && tab !== active.id) return <Navigate to={`/owner/catalogue/${active.id}`} replace />;

    return (
        <div className="ui-page">
            <PageHeader title="Catalogue" subtitle="Products, vehicles and fitment shared by every organization" />
            {!active ? (
                <EmptyState title="No catalogue access" message="Your account has no catalogue permission." />
            ) : (
                <>
                    <div className="ui-tabs ui-tabs--page" role="tablist" aria-label="Catalogue sections">
                        {tabs.map((t) => (
                            <button
                                key={t.id}
                                type="button"
                                role="tab"
                                aria-selected={t.id === active.id}
                                onClick={() => navigate(`/owner/catalogue/${t.id}`, { replace: true })}
                            >
                                {t.label}
                            </button>
                        ))}
                    </div>
                    <div role="tabpanel" className="ui-retint">
                        <Suspense fallback={<PageSkeleton />}>
                            <active.Page />
                        </Suspense>
                    </div>
                </>
            )}
        </div>
    );
}
