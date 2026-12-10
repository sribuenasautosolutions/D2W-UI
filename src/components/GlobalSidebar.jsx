import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ChevronDown, ChevronRight, LogOut, Menu } from "lucide-react";

import logo from "../assets/NEW LOGO D2W.png";
import { useAuth } from "../auth/AuthContext";
import { NAVIGATION_SECTIONS } from "../config/navigationConfig";
import { resolveNavigation } from "../utils/navigationResolver";
import useMediaQuery from "../utils/useMediaQuery";
import "../owner/components/Sidebar.css";

function NavLabel({ collapsed, children }) {
    return (
        <span className={collapsed ? "sidebar-label-rail" : ""}>
            {children}
        </span>
    );
}

function readSavedCollapsed() {
    try {
        return localStorage.getItem("sidebar-collapsed") === "true";
    } catch {
        return false;
    }
}

function GlobalSidebar() {
    const {
        user,
        permissions,
        activeStoreId,
        platformScope,
        accessibleStores,
        logoutSession,
    } = useAuth();
    const location = useLocation();

    const { flags, sections } = useMemo(
        () =>
            resolveNavigation(
                NAVIGATION_SECTIONS,
                { user, permissions, activeStoreId, platformScope, accessibleStores },
                location
            ),
        [user, permissions, activeStoreId, platformScope, accessibleStores, location]
    );

    const [openGroups, setOpenGroups] = useState(() => {
        const initial = {};
        for (const section of sections) {
            for (const item of section.items) {
                if (item.type === "group" && item.active) {
                    initial[item.id] = true;
                }
            }
        }
        return initial;
    });

    // On small screens the sidebar starts closed, and the saved desktop choice is left alone.
    const isSmallScreen = useMediaQuery("(max-width: 768px)");
    const [collapsed, setCollapsed] = useState(() => isSmallScreen || readSavedCollapsed());

    useEffect(() => {
        setCollapsed(isSmallScreen || readSavedCollapsed());
    }, [isSmallScreen]);

    const [openFlyout, setOpenFlyout] = useState(null);
    const [flyoutRect, setFlyoutRect] = useState(null);

    const toggleSidebar = () => {
        const next = !collapsed;
        setCollapsed(next);
        if (isSmallScreen) return;
        try {
            localStorage.setItem("sidebar-collapsed", String(next));
        } catch {
            // Ignore storage errors
        }
    };

    const closeAfterChoice = () => {
        if (isSmallScreen) setCollapsed(true);
    };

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
            if (
                event.target.closest(".sidebar-flyout") ||
                event.target.closest(".sidebar-group-button")
            ) {
                return;
            }
            setOpenFlyout(null);
            setFlyoutRect(null);
        };
        document.addEventListener("mousedown", handler);
        return () => document.removeEventListener("mousedown", handler);
    }, [openFlyout]);

    useEffect(() => {
        if (!collapsed) {
            setOpenFlyout(null);
            setFlyoutRect(null);
        }
    }, [collapsed]);

    const toggleGroup = (key) => (event) => {
        if (!collapsed) {
            setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
            return;
        }
        if (openFlyout === key) {
            setOpenFlyout(null);
            setFlyoutRect(null);
            return;
        }
        const rect = event.currentTarget.getBoundingClientRect();
        setFlyoutRect({ top: rect.top, left: rect.right + 6 });
        setOpenFlyout(key);
    };

    const closeFlyout = () => {
        setOpenFlyout(null);
        setFlyoutRect(null);
    };

    const activeFlyoutGroup = useMemo(() => {
        if (!collapsed || !openFlyout) return null;
        for (const section of sections) {
            for (const item of section.items) {
                if (item.type === "group" && item.id === openFlyout) {
                    return item;
                }
            }
        }
        return null;
    }, [collapsed, openFlyout, sections]);

    const displayName = user?.name || "D2W User";
    const email = user?.email || "Email not available";
    const initials =
        displayName
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((part) => part[0].toUpperCase())
            .join("") || "DU";
    // Descriptive label only — never used for authorization or routing.
    const roleLabel = user?.role || "User";

    // Daily-work menus need a selected store in which the account has permissions.
    const hasDailyWork = sections.some((section) =>
        section.items.some((item) =>
            ["operational-dashboard", "inventory", "purchases", "sales", "customers", "reports"].includes(item.id)
        )
    );
    let menuNotice = "";
    const quietForOwner = flags.isPlatformOwner && !flags.canAccessOperationalStore;
    if (flags.isSystemWorkspace && !hasDailyWork && !quietForOwner) {
        menuNotice = flags.canAccessOperationalStore
            ? "Your account has no daily-work permissions in this store."
            : "No store selected. Choose one at the top of the page to see daily-work menus.";
    }

    const linkStyle = (isActive) => ({
        display: "flex",
        alignItems: "center",
        justifyContent: collapsed ? "center" : "flex-start",
        gap: collapsed ? 0 : "12px",
        minHeight: collapsed ? "60px" : "40px",
        color: isActive ? "#FFFFFF" : "#CBD5E1",
        textDecoration: "none",
        padding: collapsed ? "8px 0" : "8px 12px",
        borderRadius: "6px",
        fontSize: "13.5px",
        fontWeight: isActive ? 700 : 500,
        background: isActive ? "#1E40AF" : "transparent",
        boxSizing: "border-box",
        flexDirection: collapsed ? "column" : "row",
    });

    const sectionLabelStyle = {
        fontSize: "11px",
        fontWeight: 700,
        letterSpacing: "0.8px",
        textTransform: "uppercase",
        color: "#94A3B8",
        padding: "18px 12px 6px",
    };

    const groupButtonStyle = (isActive) => ({
        width: "100%",
        minHeight: collapsed ? "60px" : "40px",
        flexDirection: collapsed ? "column" : "row",
        display: "flex",
        alignItems: "center",
        justifyContent: collapsed ? "center" : "flex-start",
        gap: collapsed ? 0 : "12px",
        color: isActive ? "#FFFFFF" : "#CBD5E1",
        padding: collapsed ? "8px 0" : "8px 12px",
        border: 0,
        borderRadius: "6px",
        background: isActive ? "#1E3A8A" : "transparent",
        fontFamily: "inherit",
        fontSize: "13.5px",
        fontWeight: isActive ? 700 : 500,
        cursor: "pointer",
    });

    const childLinkStyle = (isActive) => ({
        display: "flex",
        alignItems: "center",
        gap: "10px",
        minHeight: "34px",
        color: isActive ? "#FFFFFF" : "#CBD5E1",
        textDecoration: "none",
        padding: "7px 12px 7px 40px",
        borderRadius: "6px",
        fontSize: "13px",
        fontWeight: isActive ? 700 : 500,
        background: isActive ? "#1E40AF" : "transparent",
        boxSizing: "border-box",
    });

    const flyoutLinkStyle = (isActive) => ({
        display: "flex",
        alignItems: "center",
        gap: "10px",
        minHeight: "34px",
        color: isActive ? "#FFFFFF" : "#CBD5E1",
        textDecoration: "none",
        padding: "7px 12px",
        borderRadius: "6px",
        fontSize: "13px",
        fontWeight: isActive ? 700 : 500,
        background: isActive ? "#1E40AF" : "transparent",
        whiteSpace: "nowrap",
        boxSizing: "border-box",
    });

    const sidebarWidth = collapsed ? 80 : 238;

    return (
        <>
            <aside
                className={
                    collapsed
                        ? "dashboard-sidebar-wrap dashboard-sidebar-wrap--collapsed"
                        : "dashboard-sidebar-wrap"
                }
                style={{
                    width: `${sidebarWidth}px`,
                    backgroundColor: "#0A1128",
                    color: "#FFFFFF",
                    minHeight: "100vh",
                    padding: collapsed ? "8px 8px 14px" : "8px 14px 14px",
                    display: "flex",
                    flexDirection: "column",
                    fontFamily:
                        "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, Helvetica, Arial, sans-serif",
                    borderRight: "1px solid #1E293B",
                    boxSizing: "border-box",
                    flexShrink: 0,
                    transition: "width 0.2s ease, padding 0.2s ease",
                    height: "100vh",
                    margin: 0,
                }}
            >
                {/* Header */}
                <div
                    style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: collapsed ? "center" : "space-between",
                        gap: "8px",
                        padding: collapsed ? "0 0 16px" : "0 4px 16px",
                        borderBottom: "1px solid #1E293B",
                        marginBottom: "12px",
                    }}
                >
                    {!collapsed && (
                        <img
                            src={logo}
                            alt="Deals2Wheels"
                            style={{
                                width: "150px",
                                height: "auto",
                                objectFit: "contain",
                            }}
                        />
                    )}

                    <button
                        type="button"
                        className="sidebar-toggle-btn"
                        onClick={toggleSidebar}
                        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                        title={collapsed ? "Expand" : "Collapse"}
                    >
                        <Menu size={18} />
                    </button>
                </div>

                {/* Navigation */}
                <nav
                    className="app-sidebar-nav"
                    style={{
                        flex: 1,
                        minHeight: 0,
                        overflowY: "auto",
                    }}
                >
                    {sections.map((section, sectionIndex) => (
                        <div key={section.id}>
                            {section.label && !collapsed && (
                                <div style={sectionLabelStyle}>{section.label}</div>
                            )}
                            {section.label && collapsed && sectionIndex > 0 && (
                                <div className="sidebar-divider" />
                            )}

                            {section.items.map((item) => {
                                const Icon = item.icon;

                                if (item.type === "link") {
                                    return (
                                        <Link
                                            key={item.id}
                                            to={item.to}
                                            aria-current={item.active ? "page" : undefined}
                                            style={linkStyle(item.active)}
                                            onClick={closeAfterChoice}
                                            title={collapsed ? item.label : undefined}
                                        >
                                            <Icon size={17} />
                                            <NavLabel collapsed={collapsed}>{item.label}</NavLabel>
                                        </Link>
                                    );
                                }

                                const isGroupOpen = Boolean(openGroups[item.id]);

                                return (
                                    <div key={item.id}>
                                        <button
                                            type="button"
                                            className="sidebar-group-button"
                                            onClick={toggleGroup(item.id)}
                                            aria-expanded={collapsed ? openFlyout === item.id : isGroupOpen}
                                            style={groupButtonStyle(item.active)}
                                            title={collapsed ? item.label : undefined}
                                        >
                                            <Icon size={17} />
                                            <NavLabel collapsed={collapsed}>{item.label}</NavLabel>
                                            {!collapsed &&
                                                (isGroupOpen ? (
                                                    <ChevronDown size={16} />
                                                ) : (
                                                    <ChevronRight size={16} />
                                                ))}
                                        </button>

                                        {!collapsed && isGroupOpen && (
                                            <div
                                                style={{
                                                    display: "grid",
                                                    gap: "2px",
                                                    margin: "3px 0 7px",
                                                }}
                                            >
                                                {item.children.map((child) => {
                                                    const ChildIcon = child.icon;
                                                    return (
                                                        <Link
                                                            key={child.key}
                                                            to={child.to}
                                                            aria-current={child.active ? "page" : undefined}
                                                            style={childLinkStyle(child.active)}
                                                            onClick={closeAfterChoice}
                                                        >
                                                            <ChildIcon size={15} />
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
                    {menuNotice && !collapsed && (
                        <p className="sidebar-menu-notice" role="status">{menuNotice}</p>
                    )}
                </nav>

                {/* Footer profile */}
                <div
                    style={{
                        borderTop: "1px solid #1E293B",
                        paddingTop: "14px",
                        marginTop: "12px",
                    }}
                >
                    {collapsed ? (
                        <Link
                            to="/login"
                            onClick={logoutSession}
                            aria-label="Logout"
                            title="Logout"
                            style={{
                                display: "grid",
                                placeItems: "center",
                                width: "100%",
                                height: "38px",
                                borderRadius: "8px",
                                color: "#FF8080",
                                background: "rgba(239, 68, 68, 0.12)",
                                textDecoration: "none",
                            }}
                        >
                            <LogOut size={16} />
                        </Link>
                    ) : (
                        <div>
                            <div
                                style={{
                                    display: "grid",
                                    gridTemplateColumns: "32px minmax(0, 1fr) 30px",
                                    alignItems: "center",
                                    gap: "8px",
                                    padding: "8px",
                                    borderRadius: "8px",
                                    background: "#111827",
                                    border: "1px solid #1E293B",
                                }}
                            >
                                <div
                                    style={{
                                        width: "32px",
                                        height: "32px",
                                        borderRadius: "6px",
                                        display: "grid",
                                        placeItems: "center",
                                        color: "#FFFFFF",
                                        background: "#2563EB",
                                        fontSize: "11px",
                                        fontWeight: 700,
                                    }}
                                >
                                    {initials}
                                </div>

                                <div style={{ minWidth: 0 }}>
                                    <div
                                        style={{
                                            fontSize: "12px",
                                            fontWeight: 700,
                                            color: "#FFFFFF",
                                            overflow: "hidden",
                                            textOverflow: "ellipsis",
                                            whiteSpace: "nowrap",
                                        }}
                                        title={displayName}
                                    >
                                        {displayName}
                                    </div>

                                    <div
                                        style={{
                                            marginTop: "2px",
                                            color: "#94A3B8",
                                            fontSize: "10px",
                                            overflow: "hidden",
                                            textOverflow: "ellipsis",
                                            whiteSpace: "nowrap",
                                        }}
                                        title={`${roleLabel} · ${email}`}
                                    >
                                        {roleLabel} · {email}
                                    </div>
                                </div>

                                <Link
                                    to="/login"
                                    onClick={logoutSession}
                                    aria-label="Logout"
                                    title="Logout"
                                    style={{
                                        width: "30px",
                                        height: "30px",
                                        display: "grid",
                                        placeItems: "center",
                                        borderRadius: "6px",
                                        color: "#FF8080",
                                        background: "rgba(239, 68, 68, 0.12)",
                                        textDecoration: "none",
                                    }}
                                >
                                    <LogOut size={15} />
                                </Link>
                            </div>
                        </div>
                    )}
                </div>
            </aside>

            {/* Collapsed sidebar flyouts — rendered from the same filtered group children */}
            {collapsed && activeFlyoutGroup && flyoutRect && (
                <div
                    className="sidebar-flyout"
                    style={{
                        top: flyoutRect.top,
                        left: flyoutRect.left,
                    }}
                >
                    <div className="sidebar-flyout-header">{activeFlyoutGroup.label}</div>
                    <div className="sidebar-flyout-body">
                        {activeFlyoutGroup.children.map((child) => {
                            const ChildIcon = child.icon;
                            return (
                                <Link
                                    key={child.key}
                                    to={child.to}
                                    aria-current={child.active ? "page" : undefined}
                                    style={flyoutLinkStyle(child.active)}
                                    onClick={closeFlyout}
                                >
                                    <ChildIcon size={15} />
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
