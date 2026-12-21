import { useMemo, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { ChevronRight, Store as StoreIcon } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import Button from "../components/ui/Button";
import FormField from "../components/ui/FormField";
import { PageSkeleton } from "../components/ui/StateViews";
import { resolveWorkspaceHome } from "../utils/navigationResolver";
import { filterStoreGroups, groupStoresByOrganization } from "../utils/storeGroups";
import "./AccessPages.css";

// Below this many stores the whole list is visible at once, so a search box adds nothing.
const SEARCH_FROM = 6;

/**
 * Shown after sign-in to people who work in several stores: permissions belong to a store, so nothing
 * can be opened before one is chosen. Choosing only selects the store; the backend still decides what
 * the person may do there.
 */
export default function ChooseStorePage() {
    const {
        user, platformScope, accessibleStores, permissions, activeStoreId,
        scopeLoading, storesLoading, permissionsLoading, switchActiveStore, logoutSession,
    } = useAuth();
    const navigate = useNavigate();
    const [search, setSearch] = useState("");
    const [busyId, setBusyId] = useState(null);
    const [error, setError] = useState("");

    const groups = useMemo(
        () =>
            groupStoresByOrganization(accessibleStores, [
                ...(user?.organizationMemberships || []).map((m) => ({ id: m.organizationId, name: m.organizationName })),
                ...(platformScope?.organizations || []),
            ]),
        [accessibleStores, user, platformScope]
    );

    if (!user) return <Navigate to="/login" replace />;
    if (scopeLoading || storesLoading) return <PageSkeleton />;

    // Nothing to choose: go wherever this account belongs once its permissions are known.
    if (user.platformOwner === true || accessibleStores.length < 2) {
        if (permissionsLoading) return <PageSkeleton />;
        return (
            <Navigate
                to={resolveWorkspaceHome({ user, permissions, activeStoreId, platformScope, accessibleStores })}
                replace
            />
        );
    }

    const choose = async (store) => {
        setBusyId(store.id);
        setError("");
        try {
            const granted = await switchActiveStore(store.id);
            const home = resolveWorkspaceHome({
                user,
                permissions: granted,
                activeStoreId: store.id,
                platformScope,
                accessibleStores,
            });
            if (home !== "/unauthorized") {
                navigate(home, { replace: true });
                return;
            }
            setError(`You have no role in ${store.storeName} yet. Choose another store, or ask your admin for a role.`);
        } catch {
            setError(`Could not open ${store.storeName}. Check your connection and try again.`);
        }
        setBusyId(null);
    };

    const visibleGroups = filterStoreGroups(groups, search);

    return (
        <main className="access-page">
            <section className="access-card" aria-labelledby="choose-store-title">
                <header>
                    <h1 id="choose-store-title" className="access-card__title">Choose a store</h1>
                    <p className="access-card__text">You can switch stores later from the top of the page.</p>
                </header>

                {accessibleStores.length >= SEARCH_FROM && (
                    <FormField
                        label="Search store or organization"
                        type="search"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                    />
                )}
                {error && <p className="ui-note ui-note--attention" role="alert">{error}</p>}

                <div className="access-stores">
                    {visibleGroups.length === 0 && <p className="access-card__text">No stores match.</p>}
                    {visibleGroups.map((group) => (
                        <div key={group.key} role="group" aria-label={group.name}>
                            <h2 className="access-stores__group">{group.name}</h2>
                            {group.stores.map((store) => (
                                <button
                                    key={store.id}
                                    type="button"
                                    className="access-stores__option"
                                    disabled={busyId !== null}
                                    aria-busy={busyId === store.id || undefined}
                                    onClick={() => choose(store)}
                                >
                                    <StoreIcon size={18} aria-hidden="true" />
                                    <span className="access-stores__name">
                                        {store.storeName}
                                        {store.storeCode && <small>{store.storeCode}</small>}
                                    </span>
                                    {busyId === store.id ? <small>Opening…</small> : <ChevronRight size={18} aria-hidden="true" />}
                                </button>
                            ))}
                        </div>
                    ))}
                </div>

                <div className="access-card__actions">
                    <Button variant="secondary" onClick={logoutSession}>Sign out</Button>
                </div>
            </section>
        </main>
    );
}
