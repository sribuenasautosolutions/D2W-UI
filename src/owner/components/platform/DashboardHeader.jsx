import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Bell, BellOff, Building2, ChevronDown, CornerDownLeft, Globe2, LogOut, Search, ShieldCheck } from "lucide-react";
import { NAVIGATION_SECTIONS } from "../../../config/navigationConfig";
import { resolveNavigation } from "../../../utils/navigationResolver";

/** Closes a popover on outside click or Escape. */
function useDismiss(open, onClose) {
    const ref = useRef(null);
    useEffect(() => {
        if (!open) return undefined;
        const onPointer = (event) => {
            if (ref.current && !ref.current.contains(event.target)) onClose();
        };
        const onKey = (event) => {
            if (event.key === "Escape") onClose();
        };
        document.addEventListener("mousedown", onPointer);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("mousedown", onPointer);
            document.removeEventListener("keydown", onKey);
        };
    }, [open, onClose]);
    return ref;
}

const initialsOf = (name) =>
    (name || "")
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0].toUpperCase())
        .join("") || "PO";

/**
 * Search jumps to pages and organizations. Pages come from the same navigation registry and
 * resolver the sidebar uses, so a result appears only when the sidebar would show that link.
 */
function GlobalSearch({ auth, organizations }) {
    const navigate = useNavigate();
    const location = useLocation();
    const [query, setQuery] = useState("");
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(0);
    const close = useCallback(() => setOpen(false), []);
    const ref = useDismiss(open, close);
    const inputRef = useRef(null);

    // "/" focuses search from anywhere on the page, unless the user is already typing somewhere.
    useEffect(() => {
        const onKey = (event) => {
            if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
            const target = event.target;
            const typing = target instanceof HTMLElement
                && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
            if (typing) return;
            event.preventDefault();
            inputRef.current?.focus();
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, []);

    const destinations = useMemo(() => {
        const { sections } = resolveNavigation(NAVIGATION_SECTIONS, auth, location);
        const pages = [];
        for (const section of sections) {
            for (const item of section.items) {
                if (item.type === "link") {
                    pages.push({ key: item.id, label: item.label, to: item.to, icon: item.icon, meta: "Page" });
                } else if (item.type === "group") {
                    for (const child of item.children) {
                        pages.push({
                            key: `${item.id}:${child.key || child.label}`,
                            label: `${item.label} · ${child.label}`,
                            to: child.to,
                            icon: item.icon,
                            meta: "Page",
                        });
                    }
                }
            }
        }
        return pages;
    }, [auth, location]);

    const results = useMemo(() => {
        const needle = query.trim().toLowerCase();
        if (!needle) return destinations.slice(0, 6);
        const pages = destinations.filter((page) => page.label.toLowerCase().includes(needle));
        const orgs = (organizations || [])
            .filter((org) => (org.name || "").toLowerCase().includes(needle))
            .slice(0, 5)
            .map((org) => ({
                key: `org:${org.id}`,
                label: org.name,
                to: "/owner/platform-admin",
                icon: Building2,
                meta: "Organization",
            }));
        return [...pages.slice(0, 6), ...orgs];
    }, [query, destinations, organizations]);

    const go = (result) => {
        if (!result) return;
        setOpen(false);
        setQuery("");
        navigate(result.to);
    };

    const onKeyDown = (event) => {
        if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
            setActive((index) => Math.min(index + 1, results.length - 1));
        } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActive((index) => Math.max(index - 1, 0));
        } else if (event.key === "Enter") {
            event.preventDefault();
            go(results[active]);
        }
    };

    return (
        <div
            className="pd-search"
            ref={ref}
            onBlur={(event) => {
                // Tabbing out of the search closes its results, like clicking outside does.
                if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
            }}
        >
            <Search className="pd-search-icon" size={16} strokeWidth={1.75} />
            <input
                ref={inputRef}
                className="pd-search-input"
                type="search"
                placeholder="Search"
                aria-label="Search pages and organizations"
                role="combobox"
                aria-expanded={open}
                aria-controls="pd-search-results"
                value={query}
                onFocus={() => setOpen(true)}
                onChange={(event) => {
                    setQuery(event.target.value);
                    setActive(0);
                    setOpen(true);
                }}
                onKeyDown={onKeyDown}
            />
            {!query && <kbd className="pd-kbd" aria-hidden="true">/</kbd>}
            {open && (
                <div className="pd-popover" id="pd-search-results" role="listbox" style={{ left: 0, minWidth: 340 }}>
                    <div className="pd-popover-label">{query.trim() ? "Results" : "Go to"}</div>
                    {results.length === 0 ? (
                        <div className="pd-popover-empty">No pages or organizations match</div>
                    ) : (
                        results.map((result, index) => {
                            const Icon = result.icon || Search;
                            return (
                                <button
                                    key={result.key}
                                    type="button"
                                    role="option"
                                    aria-selected={index === active}
                                    data-active={index === active}
                                    className="pd-popover-item"
                                    onMouseEnter={() => setActive(index)}
                                    onClick={() => go(result)}
                                >
                                    <Icon size={16} strokeWidth={1.75} />
                                    {result.label}
                                    <span className="pd-popover-meta">
                                        {index === active ? <CornerDownLeft size={12} strokeWidth={1.75} /> : result.meta}
                                    </span>
                                </button>
                            );
                        })
                    )}
                </div>
            )}
        </div>
    );
}

function NotificationsButton() {
    const [open, setOpen] = useState(false);
    const close = useCallback(() => setOpen(false), []);
    const ref = useDismiss(open, close);
    return (
        <div style={{ position: "relative" }} ref={ref}>
            <button
                type="button"
                className="pd-icon-btn"
                aria-label="Notifications"
                aria-expanded={open}
                onClick={() => setOpen((value) => !value)}
            >
                <Bell size={17} strokeWidth={1.75} />
            </button>
            {open && (
                <div className="pd-popover" style={{ width: 300 }}>
                    <div className="pd-popover-label">Notifications</div>
                    <div className="pd-popover-empty">
                        <BellOff size={16} strokeWidth={1.75} style={{ color: "var(--pd-text-3)", marginTop: 2 }} />
                        <span>
                            Platform notifications are not connected yet. Alerts will appear here once the backend
                            provides a notification service.
                        </span>
                    </div>
                </div>
            )}
        </div>
    );
}

function ProfileMenu({ user, onSignOut }) {
    const [open, setOpen] = useState(false);
    const close = useCallback(() => setOpen(false), []);
    const ref = useDismiss(open, close);
    const name = user?.name || "Platform Owner";
    return (
        <div style={{ position: "relative" }} ref={ref}>
            <button
                type="button"
                className="pd-profile-btn"
                aria-haspopup="menu"
                aria-expanded={open}
                onClick={() => setOpen((value) => !value)}
            >
                <span className="pd-avatar" aria-hidden="true">{initialsOf(name)}</span>
                <span className="pd-profile-name-inline">{name}</span>
                <ChevronDown size={14} strokeWidth={1.75} />
            </button>
            {open && (
                <div className="pd-popover" role="menu" style={{ width: 270 }}>
                    <div className="pd-profile-card">
                        <span className="pd-avatar pd-avatar--lg" aria-hidden="true">{initialsOf(name)}</span>
                        <div style={{ minWidth: 0 }}>
                            <div className="pd-profile-name">{name}</div>
                            {user?.email && <div className="pd-profile-email">{user.email}</div>}
                            <span className="pd-role-tag">Platform Owner</span>
                        </div>
                    </div>
                    <button type="button" role="menuitem" className="pd-popover-item" onClick={onSignOut}>
                        <LogOut size={16} strokeWidth={1.75} />
                        Sign out
                    </button>
                </div>
            )}
        </div>
    );
}

const firstNameOf = (name) => (name || "").trim().split(/\s+/)[0] || "";

/**
 * Page header. The welcome line uses the signed-in name; the summary line is built by the page
 * from loaded API figures only (it is omitted while data loads or when a source fails).
 */
export default function DashboardHeader({ auth, organizations, summary, onSignOut }) {
    const firstName = firstNameOf(auth.user?.name);
    return (
        <header className="pd-header">
            <div style={{ minWidth: 0 }}>
                <span className="pd-eyebrow">
                    <ShieldCheck size={13} strokeWidth={2} />
                    Platform Owner console
                </span>
                <h1 className="pd-title">{firstName ? `Welcome back, ${firstName}` : "Welcome back"}</h1>
                <p className="pd-subtitle">{summary || "Organizations, stores and platform access at a glance"}</p>
            </div>
            <div className="pd-header-tools">
                <GlobalSearch auth={auth} organizations={organizations} />
                <span className="pd-workspace acc-indigo" title="You are in the platform workspace, outside any single store">
                    <span className="pd-icon-tile pd-icon-tile--sm" aria-hidden="true">
                        <Globe2 size={16} strokeWidth={1.75} />
                    </span>
                    <span className="pd-workspace-label">
                        <small>Workspace</small>
                        <span>All organizations</span>
                    </span>
                </span>
                <NotificationsButton />
                <ProfileMenu user={auth.user} onSignOut={onSignOut} />
            </div>
        </header>
    );
}
