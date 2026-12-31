import { useEffect, useMemo, useRef, useState } from "react";
import { Building2, Check, ChevronDown, Menu, Search, Store as StoreIcon } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { useAuth } from "../auth/AuthContext";
import { filterStoreGroups, groupStoresByOrganization } from "../utils/storeGroups";
import { resolveAuthContextFlags } from "../utils/navigationResolver";
import { isCatalogPath, isPlatformPath, useOwnerOrganizations, useOwnerStoreSwitch } from "../utils/ownerWorkspace";
import { initials } from "../owner/components/simple/initials";
import "./TopBar.css";

// Plain names for the Platform pages, shown where non-owners see the store picker.
const PLATFORM_TITLES = [
    ["/owner/platform-dashboard", "Home"],
    ["/owner/organizations", "Organizations"],
    ["/owner/catalogue", "Products"],
    ["/owner/products", "Products"],
    ["/owner/vehicles", "Products"],
    ["/owner/product-approval", "Products"],
    ["/owner/platform-team/roles", "Platform roles"],
    ["/owner/platform-team", "My team"],
    ["/owner/activity", "Activity"],
    ["/owner/settings", "Settings"],
    ["/owner/users", "All people"],
];

const openMenu = () => window.dispatchEvent(new Event("sidebar:toggle"));

/**
 * Current Organization and Store, with a searchable picker. The selection is AuthContext's
 * activeStoreId / switchActiveStore, the same state every page already reads.
 */
export default function TopBar() {
    const { user, permissions, platformScope, accessibleStores, storesLoading, activeStoreId, switchActiveStore } = useAuth();
    const isPlatformOwner = user?.platformOwner === true;

    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState("");
    const ownerOrganizations = useOwnerOrganizations();
    const { openStore, backToPlatform } = useOwnerStoreSwitch();
    const location = useLocation();
    const navigate = useNavigate();
    const rootRef = useRef(null);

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
        if (isPlatformOwner) {
            if (Number(storeId) === Number(activeStoreId)) return;
            openStore(storeId);
            return;
        }
        const alreadyActive = Number(storeId) === Number(activeStoreId);
        Promise.resolve(alreadyActive ? null : switchActiveStore(Number(storeId)))
            .then(() => {
                if (onOrgOrCatalogPage) {
                    navigate(flags.isSystemWorkspace ? "/owner/dashboard" : "/store/dashboard");
                }
            })
            .catch(() => {
                toast.error("Could not load your permissions for that store.");
            });
    };

    let storeLabel = currentStore?.storeName || "No store selected";
    if (storesLoading) storeLabel = "Loading stores…";
    else if (storeCount === 0) storeLabel = "No active stores";

    const menuButton = (
        <button type="button" className="topbar__menu" onClick={openMenu} aria-label="Open menu">
            <Menu size={18} aria-hidden="true" />
        </button>
    );

    // Platform mode (Owner) or Organization mode (Org Admin): hide the store switcher on org/platform/catalog pages.
    const flags = resolveAuthContextFlags({ user, permissions, activeStoreId, platformScope, accessibleStores });
    const canSwitchToOrg = !isPlatformOwner && !flags.isPlatformAdmin && flags.canViewOrganizationWorkspace;
    const viewingStoreUsers =
        location.pathname.startsWith("/owner/users") && new URLSearchParams(location.search).get("view") === "store";
    const onOrgOrCatalogPage = (isPlatformPath(location.pathname) && !viewingStoreUsers) || isCatalogPath(location.pathname);
    const orgWorkspaceMode = canSwitchToOrg && onOrgOrCatalogPage;

    const activeMemberships = (user?.organizationMemberships || []).filter(
        (m) => m && m.status === "ACTIVE" && m.organizationId != null
    );
    const backOrgId =
        currentStore?.organizationId ??
        (activeMemberships.length === 1 ? activeMemberships[0].organizationId : null);
    const backOrgTarget = backOrgId != null ? `/owner/organizations/${backOrgId}/stores` : "/owner/organizations";
    const backOrgName =
        currentStore?.organizationName ||
        activeMemberships.find((m) => String(m.organizationId) === String(backOrgId))?.organizationName ||
        "Organization";

    const platformContextMode = isPlatformOwner && (isPlatformPath(location.pathname) || (!currentStore && !storesLoading));
    const showContextSection = isPlatformOwner || canSwitchToOrg;

    const triggerBadge = orgWorkspaceMode || platformContextMode ? (
        <span className="topbar__badge topbar__badge--org" aria-hidden="true">
            <Building2 size={16} />
        </span>
    ) : currentStore ? (
        <span className="topbar__badge" aria-hidden="true">{initials(currentStore.storeName)}</span>
    ) : (
        <StoreIcon size={18} aria-hidden="true" />
    );

    const triggerTopLine = platformContextMode
        ? "Platform"
        : orgWorkspaceMode
            ? "Organization"
            : currentGroup
                ? currentGroup.name
                : "Organization and Store";
    const triggerMainLine = platformContextMode
        ? "All organizations"
        : orgWorkspaceMode
            ? backOrgName
            : storeLabel;

    return (
        <header className="topbar">
            {menuButton}
            <div className="topbar__picker" ref={rootRef}>
                <button
                    type="button"
                    className={`topbar__trigger${!orgWorkspaceMode && !platformContextMode && !currentStore && storeCount > 0 ? " topbar__trigger--empty" : ""}`}
                    onClick={() => setOpen((value) => !value)}
                    disabled={!showContextSection && (storesLoading || storeCount === 0)}
                    aria-haspopup="true"
                    aria-expanded={open}
                >
                    {triggerBadge}
                    <span className="topbar__current">
                        <span className="topbar__organization">{triggerTopLine}</span>
                        <span className="topbar__store">{triggerMainLine}</span>
                    </span>
                    <ChevronDown size={16} aria-hidden="true" />
                </button>

                {open && (
                    <div className="topbar__panel">
                        {showContextSection && (
                            <>
                                <div className="topbar__section-label">Context</div>
                                <button
                                    type="button"
                                    className={`topbar__context-item${(isPlatformOwner ? platformContextMode : orgWorkspaceMode) ? " topbar__context-item--selected" : ""}`}
                                    aria-pressed={isPlatformOwner ? platformContextMode : orgWorkspaceMode}
                                    onClick={() => {
                                        setOpen(false);
                                        setSearch("");
                                        if (isPlatformOwner) {
                                            backToPlatform(currentStore?.organizationId);
                                        } else {
                                            navigate(backOrgTarget);
                                        }
                                    }}
                                >
                                    <span className="topbar__badge topbar__badge--org topbar__badge--sm" aria-hidden="true">
                                        <Building2 size={15} />
                                    </span>
                                    <span className="topbar__option-name">
                                        <b>{isPlatformOwner ? "Platform" : backOrgName}</b>
                                        <small>{isPlatformOwner ? "All organizations, global catalog" : "All stores, master data"}</small>
                                    </span>
                                    {(isPlatformOwner ? platformContextMode : orgWorkspaceMode) ? <Check size={16} className="topbar__check" aria-hidden="true" /> : <span className="topbar__nocheck" />}
                                </button>
                                <div className="topbar__divider" />
                                <div className="topbar__section-label">Stores</div>
                            </>
                        )}

                        <div className="topbar__search-wrap">
                            <label className="topbar__search-box">
                                <Search size={14} aria-hidden="true" />
                                <input
                                    type="search"
                                    autoFocus
                                    aria-label="Find a store"
                                    placeholder="Find a store…"
                                    value={search}
                                    onChange={(event) => setSearch(event.target.value)}
                                />
                            </label>
                        </div>

                        <div className="topbar__list">
                            {visibleGroups.length === 0 && <p className="topbar__none">No stores match.</p>}
                            {visibleGroups.map((group) => (
                                <div key={group.key} role="group" aria-label={group.name}>
                                    {!canSwitchToOrg && (
                                        <div className="topbar__group">
                                            <span>{group.name}</span>
                                            {group.active === false && <span className="topbar__status topbar__status--off">Inactive</span>}
                                        </div>
                                    )}
                                    {group.stores.map((store) => {
                                        const selected = !orgWorkspaceMode && Number(store.id) === Number(activeStoreId);
                                        return (
                                            <button
                                                key={store.id}
                                                type="button"
                                                className={`topbar__store-item${selected ? " topbar__store-item--selected" : ""}`}
                                                aria-pressed={selected}
                                                onClick={() => choose(store.id)}
                                            >
                                                <span className="topbar__badge topbar__badge--sm" aria-hidden="true">
                                                    {initials(store.storeName)}
                                                </span>
                                                <span className="topbar__option-name">
                                                    <b>{store.storeName}</b>
                                                    <small>{store.storeCode || "No code"}</small>
                                                </span>
                                                {store.isActive === false && <span className="topbar__status topbar__status--off">Inactive</span>}
                                                {selected ? <Check size={16} className="topbar__check" aria-hidden="true" /> : <span className="topbar__nocheck" />}
                                            </button>
                                        );
                                    })}
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>

            {!orgWorkspaceMode && !platformContextMode && !storesLoading && storeCount > 0 && !currentStore && (
                <p className="topbar__hint" role="status">
                    Choose a store to see Dashboard, Inventory, Sales and Reports.
                </p>
            )}
        </header>
    );
}
