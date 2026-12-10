import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, Store as StoreIcon } from "lucide-react";
import toast from "react-hot-toast";
import { useAuth } from "../auth/AuthContext";
import api from "../services/api";
import { filterStoreGroups, groupStoresByOrganization } from "../utils/storeGroups";
import "./TopBar.css";

// Organization names change rarely; keep the last list so the bar does not flicker between pages.
let ownerOrganizationCache = { userId: null, list: [] };

/**
 * Current Organization and Store, with a searchable picker. The selection is AuthContext's
 * activeStoreId / switchActiveStore, the same state every page already reads.
 */
export default function TopBar() {
    const { user, platformScope, accessibleStores, storesLoading, activeStoreId, switchActiveStore } = useAuth();
    const isPlatformOwner = user?.platformOwner === true;

    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState("");
    const [ownerOrganizations, setOwnerOrganizations] = useState(() =>
        ownerOrganizationCache.userId === user?.userId ? ownerOrganizationCache.list : []
    );
    const rootRef = useRef(null);

    // Only the Platform Owner may list Organizations; everyone else gets names from their session.
    useEffect(() => {
        if (!isPlatformOwner) return undefined;
        let cancelled = false;
        api.get("/access-control/organizations")
            .then((response) => {
                if (cancelled) return;
                const list = Array.isArray(response.data) ? response.data : [];
                ownerOrganizationCache = { userId: user.userId, list };
                setOwnerOrganizations(list);
            })
            .catch(() => {
                // Stores are still listed, under their Organization number.
            });
        return () => {
            cancelled = true;
        };
    }, [isPlatformOwner, user?.userId, open]);

    useEffect(() => {
        if (!open) return undefined;
        const closeOutside = (event) => {
            if (!rootRef.current?.contains(event.target)) setOpen(false);
        };
        const closeOnEscape = (event) => {
            if (event.key === "Escape") setOpen(false);
        };
        document.addEventListener("mousedown", closeOutside);
        document.addEventListener("keydown", closeOnEscape);
        return () => {
            document.removeEventListener("mousedown", closeOutside);
            document.removeEventListener("keydown", closeOnEscape);
        };
    }, [open]);

    const groups = useMemo(
        () =>
            groupStoresByOrganization(accessibleStores, [
                ...(user?.organizationMemberships || []).map((m) => ({ id: m.organizationId, name: m.organizationName })),
                ...(platformScope?.organizations || []),
                ...ownerOrganizations,
            ]),
        [accessibleStores, user, platformScope, ownerOrganizations]
    );

    if (!user) return null;

    const storeCount = accessibleStores?.length || 0;
    const currentGroup = groups.find((group) => group.stores.some((s) => Number(s.id) === Number(activeStoreId)));
    const currentStore = currentGroup?.stores.find((s) => Number(s.id) === Number(activeStoreId));
    const visibleGroups = filterStoreGroups(groups, search);

    const choose = (storeId) => {
        setOpen(false);
        setSearch("");
        if (Number(storeId) === Number(activeStoreId)) return;
        Promise.resolve(switchActiveStore(Number(storeId))).catch(() => {
            toast.error("Could not load your permissions for that store.");
        });
    };

    let storeLabel = currentStore?.storeName || "No store selected";
    if (storesLoading) storeLabel = "Loading stores…";
    else if (storeCount === 0) storeLabel = "No active stores";

    return (
        <header className="topbar">
            <div className="topbar__picker" ref={rootRef}>
                <button
                    type="button"
                    className={`topbar__trigger${!currentStore && storeCount > 0 ? " topbar__trigger--empty" : ""}`}
                    onClick={() => setOpen((value) => !value)}
                    disabled={storesLoading || storeCount === 0}
                    aria-haspopup="true"
                    aria-expanded={open}
                >
                    <StoreIcon size={18} aria-hidden="true" />
                    <span className="topbar__current">
                        <span className="topbar__organization">
                            {currentGroup ? currentGroup.name : "Organization and Store"}
                        </span>
                        <span className="topbar__store">{storeLabel}</span>
                    </span>
                    <ChevronDown size={16} aria-hidden="true" />
                </button>

                {open && (
                    <div className="topbar__panel">
                        <label className="topbar__search">
                            <Search size={15} aria-hidden="true" />
                            <input
                                type="search"
                                autoFocus
                                aria-label="Search Organization or Store"
                                placeholder="Search Organization or Store"
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                            />
                        </label>

                        <div className="topbar__list">
                            {visibleGroups.length === 0 && <p className="topbar__none">No stores match.</p>}
                            {visibleGroups.map((group) => (
                                <div key={group.key} role="group" aria-label={group.name}>
                                    <div className="topbar__group">
                                        <span>{group.name}</span>
                                        {group.active === false && <span className="topbar__status topbar__status--off">Inactive</span>}
                                    </div>
                                    {group.stores.map((store) => {
                                        const selected = Number(store.id) === Number(activeStoreId);
                                        return (
                                            <button
                                                key={store.id}
                                                type="button"
                                                className={`topbar__option${selected ? " topbar__option--selected" : ""}`}
                                                aria-pressed={selected}
                                                onClick={() => choose(store.id)}
                                            >
                                                <span className="topbar__option-name">
                                                    {store.storeName}
                                                    <small>{store.storeCode || "No code"}</small>
                                                </span>
                                                <span className={`topbar__status${store.isActive === false ? " topbar__status--off" : ""}`}>
                                                    {store.isActive === false ? "Inactive" : "Active"}
                                                </span>
                                                {selected ? <Check size={16} aria-hidden="true" /> : <span className="topbar__nocheck" />}
                                            </button>
                                        );
                                    })}
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>

            {!storesLoading && storeCount > 0 && !currentStore && (
                <p className="topbar__hint" role="status">
                    Choose a store to see Dashboard, Inventory, Sales and Reports.
                </p>
            )}
        </header>
    );
}
