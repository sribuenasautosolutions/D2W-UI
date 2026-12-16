import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowLeft, ChevronDown, ChevronRight, LogOut, Menu, Store as StoreIcon, X } from "lucide-react";

// Dark-on-light logo for the light sidebar (the previous white logo was for the dark one).
import logo from "../assets/logo.png";
import { useAuth } from "../auth/AuthContext";
import { NAVIGATION_SECTIONS, OWNER_PLATFORM_SECTIONS, STORE_MODE_ITEM_IDS } from "../config/navigationConfig";
import { resolveNavigation } from "../utils/navigationResolver";
import { useOwnerOrganizations, useOwnerStoreSwitch } from "../utils/ownerWorkspace";
import useMediaQuery from "../utils/useMediaQuery";
import "../owner/components/Sidebar.css";

function readSavedCollapsed() {
    try {
        return localStorage.getItem("sidebar-collapsed") === "true";
    } catch {
        return false;
    }
}

/**
 * Left navigation for every dashboard workspace.
 * - Platform Owner, no store open: the small Platform menu (OWNER_PLATFORM_SECTIONS).
 * - Platform Owner inside a store: store header, "Back to Platform", then only the store's daily-work
 *   items, with the same visibility rules as before.
 * - Everyone else: the menu exactly as before (NAVIGATION_SECTIONS).
 * Under 1024px the sidebar is a drawer opened from the top bar's menu button.
 */
const OWNER_PLATFORM_PATHS = OWNER_PLATFORM_SECTIONS.flatMap((section) => section.items.map((item) => item.to));

function GlobalSidebar() {
    const { user, permissions, activeStoreId, platformScope, accessibleStores, logoutSession } = useAuth();
    const location = useLocation();
    const ownerOrganizations = useOwnerOrganizations();
    const { backToPlatform } = useOwnerStoreSwitch();

    const auth = useMemo(
        () => ({ user, permissions, activeStoreId, platformScope, accessibleStores }),
        [user, permissions, activeStoreId, platformScope, accessibleStores]
    );

    const { flags, sections: regularSections } = useMemo(
        () => resolveNavigation(NAVIGATION_SECTIONS, auth, location),
        [auth, location]
    );
    // A Platform page (Home, Organizations, Platform team, ...) always shows the Platform menu,
    // even while a store is still selected, so the menu matches the page being shown.
    const onPlatformPage = OWNER_PLATFORM_PATHS.some(
        (path) => location.pathname === path || location.pathname.startsWith(`${path}/`)
    );
    const ownerPlatformMode = flags.isPlatformOwner && (!flags.canAccessOperationalStore || onPlatformPage);
    const ownerStoreMode = flags.isPlatformOwner && flags.canAccessOperationalStore && !onPlatformPage;

    const sections = useMemo(() => {
        if (ownerPlatformMode) return resolveNavigation(OWNER_PLATFORM_SECTIONS, auth, location).sections;
        if (ownerStoreMode) {
            return regularSections
                .map((section) => ({ ...section, label: null, items: section.items.filter((item) => STORE_MODE_ITEM_IDS.includes(item.id)) }))
                .filter((section) => section.items.length > 0);
        }
        return regularSections;
    }, [ownerPlatformMode, ownerStoreMode, regularSections, auth, location]);

    const openStore = ownerStoreMode
        ? (accessibleStores || []).find((s) => Number(s.id) === Number(activeStoreId))
        : null;
    const openStoreOrganization = openStore
        ? ownerOrganizations.find((o) => String(o.id) === String(openStore.organizationId))
        : null;

    const [openGroups, setOpenGroups] = useState({});
    const isDrawer = useMediaQuery("(max-width: 1023px)");
    const [collapsed, setCollapsed] = useState(() => readSavedCollapsed());
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [openFlyout, setOpenFlyout] = useState(null);
    const [flyoutRect, setFlyoutRect] = useState(null);
    const rail = collapsed && !isDrawer;

    // The top bar's menu button opens the drawer on small screens.
    useEffect(() => {
        const toggle = () => setDrawerOpen((open) => !open);
        window.addEventListener("sidebar:toggle", toggle);
        return () => window.removeEventListener("sidebar:toggle", toggle);
    }, []);

    useEffect(() => {
        if (!isDrawer) setDrawerOpen(false);
    }, [isDrawer]);

    useEffect(() => {
        if (!drawerOpen) return undefined;
        const onKey = (event) => {
            if (event.key === "Escape") setDrawerOpen(false);
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [drawerOpen]);

    useEffect(() => {
        setOpenGroups((prev) => {
            let changed = false;
            const next = { ...prev };
            for (const section of sections) {
                for (const item of section.items) {
                    if (item.type === "group" && item.active && !next[item.id]) {
                        next[item.id] = true;
                        changed = true;
                    }
                }
            }
            return changed ? next : prev;
        });
    }, [sections]);

    useEffect(() => {
        if (!openFlyout) return undefined;
        const handler = (event) => {
            if (event.target.closest(".sidebar-flyout") || event.target.closest(".sidebar-group-button")) return;
            setOpenFlyout(null);
        };
        document.addEventListener("mousedown", handler);
        return () => document.removeEventListener("mousedown", handler);
    }, [openFlyout]);

    useEffect(() => {
        if (!rail) setOpenFlyout(null);
    }, [rail]);

    const toggleRail = () => {
        const next = !collapsed;
        setCollapsed(next);
        try {
            localStorage.setItem("sidebar-collapsed", String(next));
        } catch {
            // Ignore storage errors
        }
    };

    const closeAfterChoice = () => {
        if (isDrawer) setDrawerOpen(false);
    };

    const toggleGroup = (key) => (event) => {
        if (!rail) {
            setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
            return;
        }
        if (openFlyout === key) {
            setOpenFlyout(null);
            return;
        }
        const rect = event.currentTarget.getBoundingClientRect();
        setFlyoutRect({ top: rect.top, left: rect.right + 6 });
        setOpenFlyout(key);
    };

    const activeFlyoutGroup = useMemo(() => {
        if (!rail || !openFlyout) return null;
        for (const section of sections) {
            for (const item of section.items) {
                if (item.type === "group" && item.id === openFlyout) return item;
            }
        }
        return null;
    }, [rail, openFlyout, sections]);

    const displayName = user?.name || "D2W User";
    const email = user?.email || "";
    const initials =
        displayName
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((part) => part[0].toUpperCase())
            .join("") || "DU";
    // Descriptive label only: never used for authorization or routing.
    const roleLabel = flags.isPlatformOwner ? "Platform Owner" : user?.role || "User";

    const hasDailyWork = sections.some((section) => section.items.some((item) => STORE_MODE_ITEM_IDS.includes(item.id)));
    let menuNotice = "";
    if (ownerStoreMode && !hasDailyWork) {
        menuNotice = "Your account has no daily-work permissions in this store.";
    } else if (flags.isSystemWorkspace && !flags.isPlatformOwner && !hasDailyWork) {
        menuNotice = flags.canAccessOperationalStore
            ? "Your account has no daily-work permissions in this store."
            : "No store selected. Choose one at the top of the page to see daily-work menus.";
    }

    const classes = ["sidebar", rail && "sidebar--rail", isDrawer && "sidebar--drawer", drawerOpen && "sidebar--open"]
        .filter(Boolean)
        .join(" ");

    return (
        <>
            {isDrawer && drawerOpen && <div className="sidebar-backdrop" onClick={() => setDrawerOpen(false)} aria-hidden="true" />}
            <aside className={classes} aria-label="Main navigation">
                <div className="sidebar__head">
                    {!rail && <img src={logo} alt="Deals2Wheels" className="sidebar__logo" />}
                    {isDrawer ? (
                        <button type="button" className="sidebar__icon-btn" onClick={() => setDrawerOpen(false)} aria-label="Close menu">
                            <X size={18} />
                        </button>
                    ) : (
                        <button
                            type="button"
                            className="sidebar__icon-btn"
                            onClick={toggleRail}
                            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                            title={collapsed ? "Expand" : "Collapse"}
                        >
                            <Menu size={18} />
                        </button>
                    )}
                </div>

                {ownerStoreMode && (
                    <div className="sidebar__store">
                        <button
                            type="button"
                            className="sidebar__back"
                            onClick={() => {
                                closeAfterChoice();
                                backToPlatform(openStore?.organizationId);
                            }}
                            title={rail ? "Back to Platform" : undefined}
                        >
                            <ArrowLeft size={16} aria-hidden="true" />
                            {!rail && <span>Back to Platform</span>}
                        </button>
                        {!rail && (
                            <div className="sidebar__store-name">
                                <StoreIcon size={16} aria-hidden="true" />
                                <span>
                                    <small>{openStoreOrganization?.name || "Organization"}</small>
                                    {openStore?.storeName || "Store"}
                                </span>
                            </div>
                        )}
                    </div>
                )}

                <nav className="sidebar__nav">
                    {sections.map((section, sectionIndex) => (
                        <div key={section.id} className="sidebar__section">
                            {section.label && !rail && <div className="sidebar__section-label">{section.label}</div>}
                            {section.label && rail && sectionIndex > 0 && <div className="sidebar-divider" />}

                            {section.items.map((item) => {
                                const Icon = item.icon;
                                if (item.type === "link") {
                                    return (
                                        <Link
                                            key={item.id}
                                            to={item.to}
                                            className="sidebar__link"
                                            aria-current={item.active ? "page" : undefined}
                                            onClick={closeAfterChoice}
                                            title={rail ? item.label : undefined}
                                        >
                                            <Icon size={18} aria-hidden="true" />
                                            <span className="sidebar__label">{item.label}</span>
                                        </Link>
                                    );
                                }

                                const isGroupOpen = Boolean(openGroups[item.id]);
                                return (
                                    <div key={item.id}>
                                        <button
                                            type="button"
                                            className={`sidebar__link sidebar-group-button${item.active ? " is-active" : ""}`}
                                            onClick={toggleGroup(item.id)}
                                            aria-expanded={rail ? openFlyout === item.id : isGroupOpen}
                                            title={rail ? item.label : undefined}
                                        >
                                            <Icon size={18} aria-hidden="true" />
                                            <span className="sidebar__label">{item.label}</span>
                                            {!rail && (isGroupOpen ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />)}
                                        </button>
                                        {!rail && isGroupOpen && (
                                            <div className="sidebar__children">
                                                {item.children.map((child) => {
                                                    const ChildIcon = child.icon;
                                                    return (
                                                        <Link
                                                            key={child.key}
                                                            to={child.to}
                                                            className="sidebar__link sidebar__link--child"
                                                            aria-current={child.active ? "page" : undefined}
                                                            onClick={closeAfterChoice}
                                                        >
                                                            <ChildIcon size={16} aria-hidden="true" />
                                                            <span>{child.label}</span>
                                                        </Link>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    ))}
                    {menuNotice && !rail && (
                        <p className="sidebar-menu-notice" role="status">
                            {menuNotice}
                        </p>
                    )}
                </nav>

                <div className="sidebar__foot">
                    {!rail && (
                        <div className="sidebar__user">
                            <span className="sidebar__avatar" aria-hidden="true">
                                {initials}
                            </span>
                            <span className="sidebar__user-text">
                                <strong title={displayName}>{displayName}</strong>
                                <small title={email ? `${roleLabel} · ${email}` : roleLabel}>{roleLabel}</small>
                            </span>
                        </div>
                    )}
                    <Link to="/login" onClick={logoutSession} className="sidebar__icon-btn" aria-label="Sign out" title="Sign out">
                        <LogOut size={16} />
                    </Link>
                </div>
            </aside>

            {rail && activeFlyoutGroup && flyoutRect && (
                <div className="sidebar-flyout" style={{ top: flyoutRect.top, left: flyoutRect.left }}>
                    <div className="sidebar-flyout-header">{activeFlyoutGroup.label}</div>
                    <div className="sidebar-flyout-body">
                        {activeFlyoutGroup.children.map((child) => {
                            const ChildIcon = child.icon;
                            return (
                                <Link
                                    key={child.key}
                                    to={child.to}
                                    className="sidebar__link sidebar__link--flyout"
                                    aria-current={child.active ? "page" : undefined}
                                    onClick={() => setOpenFlyout(null)}
                                >
                                    <ChildIcon size={16} aria-hidden="true" />
                                    <span>{child.label}</span>
                                </Link>
                            );
                        })}
                    </div>
                </div>
            )}
        </>
    );
}

export default GlobalSidebar;
