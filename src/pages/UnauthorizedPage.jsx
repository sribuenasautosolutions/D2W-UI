import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import Button from "../components/ui/Button";
import { PageSkeleton } from "../components/ui/StateViews";
import { resolveWorkspaceHome } from "../utils/navigationResolver";
import { useOwnerStoreSwitch } from "../utils/ownerWorkspace";
import "./AccessPages.css";

function UnauthorizedPage() {
    const navigate = useNavigate();
    const {
        user, logoutSession, permissions, activeStoreId, platformScope, accessibleStores,
        permissionsLoading, scopeLoading, storesLoading,
    } = useAuth();
    const { backToPlatform } = useOwnerStoreSwitch();

    if (!user) return <Navigate to="/login" replace />;
    // Until access is loaded nobody can be told that they have none.
    if (permissionsLoading || scopeLoading || storesLoading) return <PageSkeleton />;

    // Same permission- and scope-based resolver as login. "/unauthorized" here means this account has
    // no page to return to, so a return button would only lead back to this page.
    const home = resolveWorkspaceHome({ user, permissions, activeStoreId, platformScope, accessibleStores });
    const hasHome = home !== "/unauthorized" && home !== "/choose-store";
    const canChooseStore = user.platformOwner !== true && accessibleStores.length > 1;

    const openStore = accessibleStores.find((s) => Number(s.id) === Number(activeStoreId));
    const ownerInStore = user.platformOwner === true && activeStoreId != null;

    let message = "You do not have permission to view this page.";
    if (ownerInStore) {
        message = `Your role in ${openStore?.storeName || "this store"} does not include this page. Go back to Platform to change your role there.`;
    } else if (!hasHome) {
        if (activeStoreId == null && canChooseStore) message = "Choose a store to see what you can do there.";
        else if (activeStoreId != null) message = "You have no role in this store yet. Ask your admin to give you one.";
        else message = "Your account has no store or role yet. Ask your admin to set it up.";
    }

    return (
        <main className="access-page">
            <section className="access-card" aria-labelledby="access-denied-title">
                <header>
                    <h1 id="access-denied-title" className="access-card__title">Access denied</h1>
                    <p className="access-card__text">{message}</p>
                </header>
                <div className="access-card__actions">
                    {ownerInStore && <Button onClick={() => backToPlatform(openStore?.organizationId)}>Back to Platform</Button>}
                    {hasHome && !ownerInStore && <Button onClick={() => navigate(home, { replace: true })}>Return to my workspace</Button>}
                    {canChooseStore && (
                        <Button variant={hasHome ? "secondary" : "primary"} onClick={() => navigate("/choose-store")}>
                            {activeStoreId == null ? "Choose a store" : "Choose another store"}
                        </Button>
                    )}
                    <Button variant="secondary" onClick={logoutSession}>Sign out</Button>
                </div>
            </section>
        </main>
    );
}

export default UnauthorizedPage;
