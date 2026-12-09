import { useCallback, useMemo, useState } from "react";
import { Boxes, Building2, History, Store, UserCog, UsersRound, Warehouse } from "lucide-react";
import { useAuth } from "../../auth/AuthContext";
import DashboardHeader from "../components/platform/DashboardHeader";
import { Chip, KpiCard } from "../components/platform/DashboardPrimitives";
import { formatCount } from "../components/platform/format";
import OrganizationsPanel from "../components/platform/OrganizationsPanel";
import QuickActionsPanel from "../components/platform/QuickActionsPanel";
import StoreNetworkPanel from "../components/platform/StoreNetworkPanel";
import { usePlatformOverview } from "../components/platform/usePlatformOverview";
import "../components/platform/PlatformDashboard.css";

/*
 * Platform Owner dashboard. The route is wrapped in PlatformOwnerRoute; links and shortcuts below are
 * additionally filtered by the permissions their target routes require. Every figure comes from an
 * existing backend endpoint; metrics without an endpoint are presented as awaiting data, never
 * estimated.
 */
const AWAITING_DATA = [
    {
        icon: UsersRound,
        accent: "violet",
        title: "Active members",
        text: "A platform-wide count of active members. Per-organization member usage is in the table above.",
        need: "Needs a platform-wide member count endpoint",
    },
    {
        icon: Boxes,
        accent: "teal",
        title: "Global catalogue size",
        text: "Products in the global catalogue. Loading the full product list only to count it would be too heavy.",
        need: "Needs a catalogue count endpoint",
    },
    {
        icon: History,
        accent: "indigo",
        title: "Recent platform activity",
        text: "Organization, store and access changes as they happen, from the audit trail.",
        need: "Needs an audit log or activity API",
    },
];

const pct = (value, total) => (total > 0 ? Math.round((value / total) * 100) : 0);

function PlatformDashboardPage() {
    const auth = useAuth();
    const { user, permissions, activeStoreId, platformScope, accessibleStores, hasPermission, hasAnyPermission, logoutSession } = auth;
    const { organizations, stores, admins, reload } = usePlatformOverview();
    const [reloadKey, setReloadKey] = useState(0);

    const retry = useCallback(() => {
        reload();
        setReloadKey((key) => key + 1);
    }, [reload]);

    const can = useCallback((code) => hasPermission?.(code) === true, [hasPermission]);
    const canAny = useCallback((codes) => hasAnyPermission?.(codes) === true, [hasAnyPermission]);

    const navAuth = useMemo(
        () => ({ user, permissions, activeStoreId, platformScope, accessibleStores }),
        [user, permissions, activeStoreId, platformScope, accessibleStores]
    );

    const orgCounts = useMemo(() => {
        const list = organizations.data || [];
        const active = list.filter((org) => org.isActive).length;
        return { total: list.length, active, inactive: list.length - active };
    }, [organizations.data]);

    const canViewStores = can("STORES.VIEW");
    const canCreateOrganization = canViewStores && can("STORES.UPDATE");
    const storeData = stores.data;
    const adminData = admins.data;

    // Header summary from loaded figures only; omitted until both sources have answered.
    const summary =
        organizations.status === "ready" && stores.status === "ready" ? (
            <>
                <strong className="pd-num">{formatCount(orgCounts.total)}</strong> organizations ·{" "}
                <strong className="pd-num">{formatCount(storeData.total)}</strong> locations ·{" "}
                <strong className="pd-num">{formatCount(storeData.active)}</strong> active across the platform
            </>
        ) : null;

    return (
        <div className="pd">
            <DashboardHeader
                auth={navAuth}
                // Organization results open /owner/platform-admin, which shows nothing without STORES.VIEW.
                organizations={canViewStores ? organizations.data : null}
                summary={summary}
                onSignOut={logoutSession}
            />

            <section className="pd-kpis" aria-label="Platform overview">
                <KpiCard
                    label="Organizations"
                    icon={Building2}
                    accent="indigo"
                    value={orgCounts.total}
                    status={organizations.status}
                    error={organizations.error}
                    chips={
                        <>
                            <Chip tone="good" dot>
                                <strong className="pd-num">{formatCount(orgCounts.active)}</strong> active
                            </Chip>
                            {orgCounts.inactive > 0 && (
                                <Chip>
                                    <strong className="pd-num">{formatCount(orgCounts.inactive)}</strong> inactive
                                </Chip>
                            )}
                        </>
                    }
                    foot="Tenants on the platform"
                    link={canViewStores ? { to: "/owner/platform-admin", label: "Manage" } : null}
                />
                <KpiCard
                    label="Stores & warehouses"
                    icon={Store}
                    accent="blue"
                    value={storeData?.total}
                    status={stores.status}
                    error={stores.error}
                    chips={
                        storeData && (
                            <>
                                <Chip tone="good" dot>
                                    <strong className="pd-num">{formatCount(storeData.active)}</strong> active
                                </Chip>
                                {storeData.inactive > 0 && (
                                    <Chip>
                                        <strong className="pd-num">{formatCount(storeData.inactive)}</strong> inactive
                                    </Chip>
                                )}
                            </>
                        )
                    }
                    foot={storeData ? `${pct(storeData.active, storeData.total)}% in service` : ""}
                    link={canViewStores ? { to: "/owner/stores", label: "View" } : null}
                />
                <KpiCard
                    label="Active Platform Admins"
                    icon={UserCog}
                    accent="violet"
                    value={adminData?.active}
                    status={admins.status}
                    error={admins.error}
                    chips={
                        adminData &&
                        (adminData.suspended > 0 ? (
                            <Chip tone="warn" dot>
                                <strong className="pd-num">{formatCount(adminData.suspended)}</strong> suspended
                            </Chip>
                        ) : (
                            <Chip>None suspended</Chip>
                        ))
                    }
                    foot="Delegated platform administrators"
                    link={{ to: "/owner/platform-admins", label: "Manage" }}
                />
                <KpiCard
                    label="Warehouses"
                    icon={Warehouse}
                    accent="teal"
                    value={storeData?.warehouses}
                    status={stores.status}
                    error={stores.error}
                    chips={
                        storeData && (
                            <Chip>
                                <strong className="pd-num">{formatCount(storeData.mainStores)}</strong> retail stores
                            </Chip>
                        )
                    }
                    foot={storeData ? `${pct(storeData.warehouses, storeData.total)}% of all locations` : ""}
                    link={canViewStores ? { to: "/owner/stores", label: "View" } : null}
                />
            </section>

            <div className="pd-grid">
                <StoreNetworkPanel stores={stores} canViewStores={canViewStores} onRetry={retry} />
                <QuickActionsPanel hasPermission={can} hasAnyPermission={canAny} />
            </div>

            <div className="pd-section">
                <OrganizationsPanel
                    key={reloadKey}
                    organizations={organizations}
                    onRetry={retry}
                    canManage={canViewStores}
                    canCreate={canCreateOrganization}
                />
            </div>

            <section aria-labelledby="pd-awaiting-title">
                <div className="pd-section-head">
                    <h2 className="pd-section-title" id="pd-awaiting-title">Insights awaiting data</h2>
                    <span className="pd-card-caption">
                        Shown once the backend provides the data. Nothing here is estimated.
                    </span>
                </div>
                <div className="pd-insights">
                    {AWAITING_DATA.map(({ icon: Icon, accent, title, text, need }) => (
                        <article key={title} className={`pd-insight acc-${accent}`}>
                            <span className="pd-icon-tile pd-icon-tile--sm" aria-hidden="true">
                                <Icon size={17} strokeWidth={1.75} />
                            </span>
                            <div>
                                <div className="pd-insight-title">{title}</div>
                                <div className="pd-insight-text">{text}</div>
                            </div>
                            <span className="pd-insight-need">{need}</span>
                        </article>
                    ))}
                </div>
            </section>
        </div>
    );
}

export default PlatformDashboardPage;
