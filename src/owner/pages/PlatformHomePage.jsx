import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
    Activity,
    Building2,
    Car,
    ClipboardCheck,
    KeyRound,
    Layers,
    LayoutGrid,
    Plus,
    Search,
    Settings,
    ShieldCheck,
    Store,
    UserCog,
    Users,
} from "lucide-react";
import { useAuth } from "../../auth/AuthContext";
import Button from "../../components/ui/Button";
import { ErrorState, TableSkeleton } from "../../components/ui/StateViews";
import { getPlatformSummary } from "../../services/organizationService";
import CreateOrganizationDialog from "../components/organizations/CreateOrganizationDialog";
import { usePlatformOverview } from "../components/platform/usePlatformOverview";
import "../components/organizations/organizations.css";
import "./PlatformHomePage.css";

const QUOTA_BADGE = {
    OK: { label: "OK", tone: "green" },
    AVAILABLE: { label: "OK", tone: "green" },
    NOT_CONFIGURED: { label: "Not set", tone: "amber" },
    FULL: { label: "Full", tone: "amber" },
    OVER_LIMIT: { label: "Over", tone: "red" },
};

const AVATAR_TONES = ["blue", "teal", "indigo", "amber", "violet", "rose"];

function initialsOf(name) {
    const parts = String(name || "?").trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return String(name || "?").slice(0, 2).toUpperCase();
}

function avatarTone(name) {
    let hash = 0;
    const str = String(name || "");
    for (let i = 0; i < str.length; i += 1) hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
    return AVATAR_TONES[hash % AVATAR_TONES.length];
}

/** GET /access-control/platform/summary (Platform Owner only). null while loading, false if not available. */
function usePlatformSummary(reloadKey) {
    const [summary, setSummary] = useState(null);
    useEffect(() => {
        let live = true;
        setSummary(null);
        getPlatformSummary()
            .then((data) => live && setSummary(data))
            .catch(() => live && setSummary(false));
        return () => {
            live = false;
        };
    }, [reloadKey]);
    return summary;
}

function StatCard({ icon: Icon, tone = "blue", label, value, pill, to }) {
    const content = (
        <>
            <div className="erp-stat__body">
                <span className="erp-stat__label">{label}</span>
                <div className="erp-stat__value-row">
                    <strong className="erp-stat__value ui-num">{value}</strong>
                    {pill && <span className={`erp-stat__pill erp-stat__pill--${pill.tone}`}>{pill.text}</span>}
                </div>
            </div>
            <span className={`erp-squircle erp-squircle--${tone}`} aria-hidden="true">
                <Icon size={18} />
            </span>
        </>
    );

    if (to) {
        return (
            <Link to={to} className={`erp-stat erp-stat--${tone} erp-stat--link`}>
                {content}
            </Link>
        );
    }
    return <div className={`erp-stat erp-stat--${tone}`}>{content}</div>;
}

function DonutRing({ active, inactive, total }) {
    const pct = total > 0 ? Math.round((active / total) * 100) : 0;
    const radius = 40;
    const circ = 2 * Math.PI * radius;
    const dash = total > 0 ? (active / total) * circ : 0;

    return (
        <div className="erp-donut-wrap">
            <div className="erp-donut">
                <svg viewBox="0 0 104 104" aria-label={`${pct}% active organizations`}>
                    <circle cx="52" cy="52" r={radius} className="erp-donut__track" />
                    <circle
                        cx="52"
                        cy="52"
                        r={radius}
                        className="erp-donut__fill"
                        strokeDasharray={`${dash} ${circ}`}
                        transform="rotate(-90 52 52)"
                    />
                </svg>
                <div className="erp-donut__center">
                    <strong className="ui-num">{pct}%</strong>
                    <span>Active</span>
                </div>
            </div>
            <ul className="erp-donut-legend">
                <li>
                    <span className="erp-dot erp-dot--green" />
                    <span>Active</span>
                    <strong className="ui-num">{active}</strong>
                </li>
                <li>
                    <span className="erp-dot erp-dot--red" />
                    <span>Inactive</span>
                    <strong className="ui-num">{inactive}</strong>
                </li>
                <li>
                    <span className="erp-dot erp-dot--blue" />
                    <span>Total</span>
                    <strong className="ui-num">{total}</strong>
                </li>
            </ul>
        </div>
    );
}

/** Compact real-data capacity bar visualization (Active stores vs Max stores per organization). */
function CapacityChart({ organizations, storeCountByOrg }) {
    const rows = organizations.slice(0, 4);
    if (rows.length === 0) return null;

    return (
        <div className="erp-cap">
            <div className="erp-demo-label">STORE CAPACITY UTILIZATION</div>
            <ul className="erp-cap__list">
                {rows.map((org) => {
                    const active = storeCountByOrg.get(String(org.id)) ?? 0;
                    const max = org.maxStores;
                    const pct = max > 0 ? Math.min(100, Math.round((active / max) * 100)) : 0;
                    return (
                        <li key={org.id} className="erp-cap__row">
                            <div className="erp-cap__top">
                                <span className="erp-cap__name" title={org.name}>{org.name}</span>
                                <span className="erp-cap__val ui-num">
                                    {active} / {max ?? "—"} stores{max > 0 ? ` · ${pct}%` : ""}
                                </span>
                            </div>
                            <div className="erp-cap__track" aria-hidden="true">
                                <span
                                    className={`erp-cap__fill${pct >= 100 ? " is-full" : pct >= 75 ? " is-high" : ""}`}
                                    style={{ width: `${pct}%` }}
                                />
                            </div>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

function QuotaPill({ status }) {
    if (!status) return <span className="erp-pill erp-pill--neutral">—</span>;
    const cfg = QUOTA_BADGE[status] || { label: status.replaceAll("_", " "), tone: "neutral" };
    return <span className={`erp-pill erp-pill--${cfg.tone}`}>{cfg.label}</span>;
}

/**
 * Platform Owner home dashboard.
 * Inspired by modern multi-tenant ERP super-admin consoles, using 100% live backend data:
 * GET /access-control/organizations, GET /access-control/platform/summary,
 * GET /stores?size=1, GET /platform-admins?status=…&size=1. Nothing is estimated or invented.
 */
export default function PlatformHomePage() {
    const { hasPermission, accessibleStores } = useAuth();
    const navigate = useNavigate();
    const { organizations, stores, admins, reload } = usePlatformOverview();
    const [creating, setCreating] = useState(false);
    const [summaryKey, setSummaryKey] = useState(0);
    const [hubQuery, setHubQuery] = useState("");
    const summary = usePlatformSummary(summaryKey);
    const canCreate = hasPermission("STORES.UPDATE");

    const orgList = organizations.data || [];
    const activeOrgs = orgList.filter((o) => o.isActive !== false).length;
    const inactiveOrgs = Math.max(0, orgList.length - activeOrgs);

    const formattedDate = useMemo(
        () =>
            new Intl.DateTimeFormat("en-IN", {
                weekday: "long",
                year: "numeric",
                month: "long",
                day: "numeric",
            }).format(new Date()),
        []
    );

    const storeCountByOrg = useMemo(() => {
        const map = new Map();
        for (const s of accessibleStores || []) {
            if (s.organizationId == null) continue;
            const key = String(s.organizationId);
            map.set(key, (map.get(key) || 0) + 1);
        }
        return map;
    }, [accessibleStores]);

    const hubTools = useMemo(
        () => [
            { id: "orgs", label: "Organizations", category: "Organizations", tone: "blue", icon: Building2, to: "/owner/organizations" },
            ...(canCreate
                ? [{ id: "add-org", label: "Add Organization", category: "Organizations", tone: "green", icon: Plus, onClick: () => setCreating(true) }]
                : []),
            { id: "catalogue", label: "Products & Fitment", category: "Catalogue", tone: "indigo", icon: Layers, to: "/owner/catalogue" },
            { id: "vehicles", label: "Vehicles", category: "Catalogue", tone: "teal", icon: Car, to: "/owner/catalogue/vehicles" },
            { id: "approvals", label: "Approvals", category: "Catalogue", tone: "amber", icon: ClipboardCheck, to: "/owner/catalogue/approvals" },
            { id: "team", label: "Platform Team", category: "Access", tone: "violet", icon: UserCog, to: "/owner/platform-team" },
            { id: "roles", label: "Platform Roles", category: "Access", tone: "blue", icon: ShieldCheck, to: "/owner/platform-team/roles" },
            { id: "perms", label: "Permissions", category: "Access", tone: "rose", icon: KeyRound, to: "/owner/platform-team/roles/permissions" },
            { id: "users", label: "Users", category: "Access", tone: "teal", icon: Users, to: "/owner/users" },
            { id: "activity", label: "Activity & Support", category: "System", tone: "amber", icon: Activity, to: "/owner/activity" },
            { id: "settings", label: "Settings", category: "System", tone: "slate", icon: Settings, to: "/owner/settings" },
        ],
        [canCreate]
    );

    const visibleTools = useMemo(() => {
        const q = hubQuery.trim().toLowerCase();
        if (!q) return hubTools;
        return hubTools.filter(
            (tool) => tool.label.toLowerCase().includes(q) || tool.category.toLowerCase().includes(q)
        );
    }, [hubTools, hubQuery]);

    return (
        <div className="erp-home">
            {/* TOP HEADER BAR */}
            <header className="erp-header">
                <div>
                    <h1 className="erp-header__title">Dashboard</h1>
                    <p className="erp-header__sub">Platform overview · {formattedDate}</p>
                </div>
                {canCreate && (
                    <Button onClick={() => setCreating(true)}>
                        <Plus size={16} aria-hidden="true" /> Add organization
                    </Button>
                )}
            </header>

            {/* ROW 1: COMPACT RECTANGULAR KPI CARDS (NO SPARKLINES) */}
            <section className="erp-stats" aria-label="Platform key metrics">
                <StatCard
                    icon={Building2}
                    tone="blue"
                    label="Organizations"
                    value={organizations.status === "ready" ? orgList.length : organizations.status === "error" ? "—" : "…"}
                    pill={organizations.status === "ready" ? { text: `${activeOrgs} active`, tone: "blue" } : null}
                    to="/owner/organizations"
                />
                <StatCard
                    icon={Store}
                    tone="green"
                    label="Active Stores"
                    value={stores.status === "ready" ? stores.data.active : stores.status === "error" ? "—" : "…"}
                    pill={stores.status === "ready" ? { text: `${stores.data.inactive} inactive`, tone: "green" } : null}
                    to="/owner/organizations"
                />
                <StatCard
                    icon={Users}
                    tone="indigo"
                    label="Org People"
                    value={summary ? summary.peopleWithActiveMembership : summary === false ? "—" : "…"}
                    pill={summary ? { text: `${summary.membershipsActive} active`, tone: "indigo" } : null}
                    to="/owner/users"
                />
                <StatCard
                    icon={ShieldCheck}
                    tone="violet"
                    label="Platform Admins"
                    value={admins.status === "ready" ? admins.data.active : admins.status === "error" ? "—" : "…"}
                    pill={admins.status === "ready" ? { text: `${admins.data.suspended} suspended`, tone: "violet" } : null}
                    to="/owner/platform-team"
                />
            </section>

            {/* ROW 2: ORGANIZATION PROFILE  |  ORGANIZATIONS */}
            <section className="erp-row-two">
                <div className="erp-card erp-card--compact">
                    <div className="erp-card__head">
                        <div>
                            <h2 className="erp-card__title">Organization Profile</h2>
                            <p className="erp-card__sub">Active status &amp; capacity overview</p>
                        </div>
                    </div>

                    <DonutRing active={activeOrgs} inactive={inactiveOrgs} total={orgList.length} />

                    <div className="erp-demo-grid">
                        <div className="erp-demo-tile erp-demo-tile--blue">
                            <strong className="ui-num">{organizations.status === "ready" ? orgList.length : "—"}</strong>
                            <span>Orgs</span>
                        </div>
                        <div className="erp-demo-tile erp-demo-tile--green">
                            <strong className="ui-num">{stores.status === "ready" ? stores.data.active + stores.data.inactive : "—"}</strong>
                            <span>Stores</span>
                        </div>
                        <div className="erp-demo-tile erp-demo-tile--violet">
                            <strong className="ui-num">{summary ? summary.peopleWithActiveMembership : "—"}</strong>
                            <span>People</span>
                        </div>
                        <div className="erp-demo-tile erp-demo-tile--teal">
                            <strong className="ui-num">{admins.status === "ready" ? admins.data.active + admins.data.suspended : "—"}</strong>
                            <span>Admins</span>
                        </div>
                    </div>

                    <CapacityChart organizations={orgList} storeCountByOrg={storeCountByOrg} />
                </div>

                <div className="erp-card erp-card--compact">
                    <div className="erp-card__head">
                        <div>
                            <h2 className="erp-card__title">Organizations</h2>
                            <p className="erp-card__sub">Registered tenants and store capacity</p>
                        </div>
                        <Link to="/owner/organizations" className="erp-view-btn">
                            View all
                        </Link>
                    </div>

                    {organizations.status === "loading" ? (
                        <TableSkeleton rows={4} />
                    ) : organizations.status === "error" ? (
                        <ErrorState message={organizations.error} onRetry={reload} />
                    ) : orgList.length === 0 ? (
                        <p className="erp-empty">No organizations registered yet.</p>
                    ) : (
                        <ul className="erp-org-list">
                            {orgList.slice(0, 6).map((org) => {
                                const activeStoreCount = storeCountByOrg.get(String(org.id)) ?? 0;
                                const storePct = org.maxStores > 0 ? Math.min(100, Math.round((activeStoreCount / org.maxStores) * 100)) : 0;
                                return (
                                    <li key={org.id} className="erp-org-row">
                                        <span className={`erp-avatar erp-avatar--${avatarTone(org.name)}`} aria-hidden="true">
                                            {initialsOf(org.name)}
                                        </span>
                                        <div className="erp-org-row__body">
                                            <Link to={`/owner/organizations/${org.id}`} className="erp-org-row__name">
                                                {org.name}
                                            </Link>
                                            <span className="erp-org-row__meta">
                                                {activeStoreCount}{org.maxStores != null ? ` / ${org.maxStores}` : ""} stores · max {org.maxMembers ?? "—"} members
                                            </span>
                                            {org.maxStores > 0 && (
                                                <div className="erp-org-bar" aria-hidden="true">
                                                    <span
                                                        className={`erp-org-bar__fill${storePct >= 100 ? " is-full" : storePct >= 75 ? " is-high" : ""}`}
                                                        style={{ width: `${storePct}%` }}
                                                    />
                                                </div>
                                            )}
                                        </div>
                                        <div className="erp-org-row__pills">
                                            <QuotaPill status={org.storeQuotaStatus} />
                                            <span className={`erp-pill erp-pill--${org.isActive === false ? "neutral" : "green"}`}>
                                                {org.isActive === false ? "Inactive" : "Active"}
                                            </span>
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>
            </section>

            {/* ROW 3: COMPACT PLATFORM HUB (ALL TAB ONLY) */}
            <section className="erp-row-hub">
                <div className="erp-card erp-card--compact">
                    <div className="erp-hub-head">
                        <div>
                            <h2 className="erp-card__title">
                                <LayoutGrid size={16} className="erp-title-icon" aria-hidden="true" />
                                Platform Hub
                            </h2>
                            <p className="erp-card__sub">Quick access to all {hubTools.length} platform tools</p>
                        </div>
                        <div className="erp-hub-controls">
                            <div className="erp-hub-tabs" role="tablist" aria-label="Tool categories">
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected="true"
                                    className="erp-hub-tab is-active"
                                >
                                    All ({hubTools.length})
                                </button>
                            </div>
                            <label className="erp-hub-search">
                                <Search size={14} aria-hidden="true" />
                                <input
                                    type="search"
                                    placeholder="Search tools..."
                                    value={hubQuery}
                                    onChange={(e) => setHubQuery(e.target.value)}
                                    aria-label="Search platform tools"
                                />
                            </label>
                        </div>
                    </div>

                    {visibleTools.length === 0 ? (
                        <p className="erp-empty">No tools match “{hubQuery}”.</p>
                    ) : (
                        <div className="erp-hub-grid">
                            {visibleTools.map((tool) => {
                                const Icon = tool.icon;
                                const inner = (
                                    <>
                                        <span className={`erp-squircle erp-squircle--sm erp-squircle--${tool.tone}`} aria-hidden="true">
                                            <Icon size={16} />
                                        </span>
                                        <span className="erp-hub-tile__label">{tool.label}</span>
                                    </>
                                );
                                return tool.to ? (
                                    <Link key={tool.id} to={tool.to} className={`erp-hub-tile erp-hub-tile--${tool.tone}`}>
                                        {inner}
                                    </Link>
                                ) : (
                                    <button key={tool.id} type="button" className={`erp-hub-tile erp-hub-tile--${tool.tone}`} onClick={tool.onClick}>
                                        {inner}
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>
            </section>

            {creating && (
                <CreateOrganizationDialog
                    onClose={() => setCreating(false)}
                    onCreated={(created) => {
                        setCreating(false);
                        reload();
                        setSummaryKey((key) => key + 1);
                        if (created?.id) navigate(`/owner/organizations/${created.id}`);
                    }}
                />
            )}
        </div>
    );
}
