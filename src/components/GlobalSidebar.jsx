import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Building2, ChevronDown, ChevronRight, House, LogOut, Menu, Settings, ShieldCheck, SlidersHorizontal, UsersRound, X } from "lucide-react";

// Dark-on-light logo for the light sidebar (the previous white logo was for the dark one).
import logo from "../assets/logo.png";
import { useAuth } from "../auth/AuthContext";
import { DAILY_WORK_ITEM_IDS, NAVIGATION_SECTIONS, OWNER_PLATFORM_SECTIONS, STORE_MODE_ITEM_IDS } from "../config/navigationConfig";
import { resolveNavigation } from "../utils/navigationResolver";
import { isCatalogPath, isPlatformPath } from "../utils/ownerWorkspace";
import { roleLabelOf } from "../utils/roleLabel";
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
 * - Platform Owner inside a store: only the store's daily-work items, with the same visibility rules as
 *   before. The store's name and "Back to Platform" are in OwnerStoreBar above the page.
 * - Everyone else: the menu exactly as before (NAVIGATION_SECTIONS).
 * Under 1024px the sidebar is a drawer opened from the top bar's menu button.
 */
function GlobalSidebar() {
    const { user, permissions, activeStoreId, platformScope, accessibleStores, storesLoading, logoutSession } = useAuth();
    const location = useLocation();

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
    const onPlatformPage = isPlatformPath(location.pathname);
    const ownerPlatformMode = flags.isPlatformOwner && (!flags.canAccessOperationalStore || onPlatformPage);
    const ownerStoreMode = flags.isPlatformOwner && flags.canAccessOperationalStore && !onPlatformPage;
    // Organization Admin on an organization or catalog page: show Organization + Catalog menus (no store menus).
    // Keep /owner/users?view=store inside Store mode when opened from inside a store.
    const viewingStoreUsers =
        location.pathname.startsWith("/owner/users") && new URLSearchParams(location.search).get("view") === "store";
    const onOrgPage = (onPlatformPage && !viewingStoreUsers) || isCatalogPath(location.pathname);
    const orgWorkspaceMode =
        !flags.isPlatformOwner && !flags.isPlatformAdmin && flags.canViewOrganizationWorkspace && onOrgPage;
    // Organization Admin inside a store: show only Store menus (no Organization or global Catalog menus).
    const orgStoreMode =
        !flags.isPlatformOwner && !flags.isPlatformAdmin && flags.canViewOrganizationWorkspace && flags.canAccessOperationalStore && !onOrgPage;

    const sections = useMemo(() => {
        if (ownerPlatformMode) return resolveNavigation(OWNER_PLATFORM_SECTIONS, auth, location).sections;
        if (ownerStoreMode || orgStoreMode) {
            return regularSections
                .map((section) => ({ ...section, label: null, items: section.items.filter((item) => STORE_MODE_ITEM_IDS.includes(item.id)) }))
                .filter((section) => section.items.length > 0);
        }
        if (orgWorkspaceMode) {
            const urlOrgMatch = location.pathname.match(/^\/owner\/organizations\/(\d+)/);
            const activeMemberships = (user?.organizationMemberships || []).filter(
                (m) => m && m.status === "ACTIVE" && m.organizationId != null
            );
            const activeOrgId =
                urlOrgMatch?.[1] ||
                (activeMemberships.length === 1 ? String(activeMemberships[0].organizationId) : null);

            if (activeOrgId) {
                const can = (code) =>
                    flags.isActivePrimaryAdmin || (Array.isArray(permissions) && permissions.includes(code));
                const base = `/owner/organizations/${activeOrgId}`;
                const orgItems = [
                    {
                        id: "org-dashboard",
                        type: "link",
                        label: "Dashboard",
                        icon: House,
                        to: `${base}/dashboard`,
                        active: location.pathname === base || location.pathname === `${base}/dashboard`,
                    },
                    {
                        id: "org-stores",
                        type: "link",
                        label: "Stores",
                        icon: Building2,
                        to: `${base}/stores`,
                        active: location.pathname.startsWith(`${base}/stores`),
                    },
                    (can("ORG_MEMBERS.VIEW") || can("ORG_MEMBERS.MANAGE")) && {
                        id: "org-people",
                        type: "link",
                        label: "People",
                        icon: UsersRound,
                        to: `${base}/members`,
                        active: location.pathname.startsWith(`${base}/members`),
                    },
                    (can("ORG_ROLES.VIEW") || can("ORG_ROLES.MANAGE") || can("ORG_ROLES.ASSIGN")) && {
                        id: "org-roles",
                        type: "link",
                        label: "Org roles",
                        icon: ShieldCheck,
                        to: `${base}/roles`,
                        active: location.pathname.startsWith(`${base}/roles`),
                    },
                    can("ORG_ROLES.MANAGE") && {
                        id: "org-store-roles",
                        type: "link",
                        label: "Store roles",
                        icon: SlidersHorizontal,
                        to: `${base}/store-roles`,
                        active: location.pathname.startsWith(`${base}/store-roles`),
                    },
                    {
                        id: "org-settings",
                        type: "link",
                        label: "Settings",
                        icon: Settings,
                        to: `${base}/settings`,
                        active: location.pathname.startsWith(`${base}/settings`),
                    },
                ].filter(Boolean);

                const orgSection = {
                    id: "organization-nav",
                    label: "Organization",
                    items: orgItems,
                };
                const catalogSections = regularSections.filter((section) => section.id === "catalog");
                return [orgSection, ...catalogSections];
            }

            return regularSections.filter((section) => section.id === "organization" || section.id === "catalog");
        }
        return regularSections;
    }, [ownerPlatformMode, ownerStoreMode, orgStoreMode, orgWorkspaceMode, regularSections, auth, location, user, permissions, flags.isActivePrimaryAdmin]);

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
    const roleLabel = roleLabelOf({ user, flags, activeStoreId, accessibleStores, storesLoading });

    const hasDailyWork = sections.some((section) => section.items.some((item) => DAILY_WORK_ITEM_IDS.includes(item.id)));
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

                <nav className="sidebar__nav">
                    {sections.map((section, sectionIndex) => (
                        <div key={section.id} className="sidebar__section">
                            {section.label && !rail && <div className="sidebar__section-label">{section.label}</div>}
                            {section.label && rail && sectionIndex > 0 && <div className="sidebar-divider" />}

                            {section.items.map((item) => {
                                const Icon = item.icon;
                                if (item.type === "link") {
                                    const targetTo =
                                        orgStoreMode && item.to === "/owner/users" ? "/owner/users?view=store" : item.to;
                                    return (
                                        <Link
                                            key={item.id}
                                            to={targetTo}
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
