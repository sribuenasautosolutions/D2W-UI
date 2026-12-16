import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Plus } from "lucide-react";
import { useAuth } from "../../auth/AuthContext";
import Button from "../../components/ui/Button";
import FormField from "../../components/ui/FormField";
import PageHeader from "../../components/ui/PageHeader";
import { ErrorState, TableSkeleton } from "../../components/ui/StateViews";
import { getPlatformSummary } from "../../services/organizationService";
import { useOwnerStoreSwitch } from "../../utils/ownerWorkspace";
import CreateOrganizationDialog from "../components/organizations/CreateOrganizationDialog";
import { usePlatformOverview } from "../components/platform/usePlatformOverview";
import "../components/organizations/organizations.css";
import "./PlatformHomePage.css";

const QUOTA_PROBLEMS = {
    NOT_CONFIGURED: "limit not set, so nothing new can be added",
    FULL: "limit reached",
    OVER_LIMIT: "over the limit",
};

/** Organizations whose limits block growth. Only the data GET /access-control/organizations returns. */
function attentionItems(organizations) {
    const items = [];
    for (const o of organizations) {
        if (o.isActive === false) continue;
        const problems = [];
        if (QUOTA_PROBLEMS[o.storeQuotaStatus]) problems.push(`Stores: ${QUOTA_PROBLEMS[o.storeQuotaStatus]}`);
        if (QUOTA_PROBLEMS[o.memberQuotaStatus]) problems.push(`Members: ${QUOTA_PROBLEMS[o.memberQuotaStatus]}`);
        if (problems.length) items.push({ id: o.id, name: o.name, text: problems.join(" · ") });
    }
    return items;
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

function Section({ title, hint, action, children }) {
    return (
        <section className="ui-panel home-section">
            <div className="org-bar">
                <span>
                    <h2 className="ui-panel__title">{title}</h2>
                    {hint && <p className="ui-panel__hint">{hint}</p>}
                </span>
                {action}
            </div>
            {children}
        </section>
    );
}

/** Open a store: organization first, then one of its stores. */
function OpenStorePicker({ organizations }) {
    const { accessibleStores, storesLoading } = useAuth();
    const { openStore } = useOwnerStoreSwitch();
    const [organizationId, setOrganizationId] = useState("");
    const [storeId, setStoreId] = useState("");
    const stores = useMemo(
        () => (accessibleStores || []).filter((s) => String(s.organizationId) === String(organizationId)),
        [accessibleStores, organizationId]
    );
    const withStores = organizations.filter((o) => (accessibleStores || []).some((s) => String(s.organizationId) === String(o.id)));

    return (
        <form
            className="home-picker"
            onSubmit={(event) => {
                event.preventDefault();
                if (storeId) openStore(storeId);
            }}
        >
            <FormField
                label="Organization"
                as="select"
                value={organizationId}
                disabled={storesLoading}
                onChange={(e) => {
                    setOrganizationId(e.target.value);
                    setStoreId("");
                }}
            >
                <option value="">{storesLoading ? "Loading…" : "Choose an organization"}</option>
                {withStores.map((o) => (
                    <option key={o.id} value={String(o.id)}>{o.name}</option>
                ))}
            </FormField>
            <FormField label="Store" as="select" value={storeId} disabled={!organizationId} onChange={(e) => setStoreId(e.target.value)}>
                <option value="">Choose a store</option>
                {stores.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                        {s.storeName}
                        {s.storeCode ? ` (${s.storeCode})` : ""}
                    </option>
                ))}
            </FormField>
            <Button type="submit" variant="secondary" disabled={!storeId}>Open store</Button>
        </form>
    );
}

/**
 * Platform Owner home: what needs attention, a plain summary, and "Open a store".
 * Sources (all owner-authorized): GET /access-control/organizations, GET /access-control/platform/summary,
 * GET /stores?size=1, GET /platform-admins?status=…&size=1. Nothing is estimated or invented.
 */
export default function PlatformHomePage() {
    const { hasPermission } = useAuth();
    const navigate = useNavigate();
    const { organizations, stores, admins, reload } = usePlatformOverview();
    const [creating, setCreating] = useState(false);
    const [summaryKey, setSummaryKey] = useState(0);
    const summary = usePlatformSummary(summaryKey);
    const canCreate = hasPermission("STORES.UPDATE");

    const orgList = organizations.data || [];
    const attention = attentionItems(orgList);
    const withoutAdmin = summary ? summary.organizationsWithoutPrimaryAdmin || [] : [];
    const moreWithoutAdmin = summary ? Math.max(0, (summary.organizationsWithoutPrimaryAdminCount || 0) - withoutAdmin.length) : 0;
    const activeOrgs = orgList.filter((o) => o.isActive !== false).length;

    return (
        <div className="ui-page">
            <PageHeader
                title="Home"
                subtitle="What needs your attention on the platform"
                actions={
                    canCreate && (
                        <Button onClick={() => setCreating(true)}>
                            <Plus size={16} aria-hidden="true" /> Add organization
                        </Button>
                    )
                }
            />

            <Section title="Needs attention" hint="Active organizations that cannot grow or have no one in charge yet.">
                {withoutAdmin.length > 0 && (
                    <ul className="ui-rows">
                        {withoutAdmin.map((item) => (
                            <li key={`admin-${item.id}`}>
                                <span className="ui-badge ui-badge--attention">No admin</span>
                                <span className="ui-row__grow">
                                    <Link to={`/owner/organizations/${item.id}/members`}>{item.name}</Link>
                                    <span className="ui-table__sub">No active Primary Admin</span>
                                </span>
                            </li>
                        ))}
                        {moreWithoutAdmin > 0 && (
                            <li>
                                <span className="org-muted">and {moreWithoutAdmin} more without a Primary Admin</span>
                            </li>
                        )}
                    </ul>
                )}
                {organizations.status === "loading" ? (
                    <TableSkeleton rows={3} />
                ) : organizations.status === "error" ? (
                    <ErrorState message={organizations.error} onRetry={reload} />
                ) : attention.length === 0 ? (
                    withoutAdmin.length === 0 && <p className="org-muted">Nothing needs attention right now.</p>
                ) : (
                    <ul className="ui-rows">
                        {attention.map((item) => (
                            <li key={item.id}>
                                <span className="ui-badge ui-badge--attention">Limit</span>
                                <span className="ui-row__grow">
                                    <Link to={`/owner/organizations/${item.id}/limits`}>{item.name}</Link>
                                    <span className="ui-table__sub">{item.text}</span>
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </Section>

            <div className="home-grid">
                <Section title="Platform summary">
                    <dl className="ui-dl">
                        <dt>Organizations</dt>
                        <dd className="ui-num">
                            {organizations.status === "ready" ? `${activeOrgs} active of ${orgList.length}` : organizations.status === "error" ? "Not available" : "…"}
                        </dd>
                        <dt>Stores</dt>
                        <dd className="ui-num">
                            {stores.status === "ready"
                                ? `${stores.data.active} active, ${stores.data.inactive} inactive`
                                : stores.status === "error"
                                  ? "Not available"
                                  : "…"}
                        </dd>
                        <dt>People in organizations</dt>
                        <dd className="ui-num">
                            {summary
                                ? `${summary.peopleWithActiveMembership} people · ${summary.membershipsActive} active, ${summary.membershipsSuspended} suspended memberships`
                                : summary === false
                                  ? "Not available"
                                  : "…"}
                        </dd>
                        <dt>Platform admins</dt>
                        <dd className="ui-num">
                            {admins.status === "ready"
                                ? `${admins.data.active} active, ${admins.data.suspended} suspended`
                                : admins.status === "error"
                                  ? "Not available"
                                  : "…"}
                        </dd>
                    </dl>
                    <p className="org-muted">
                        <Link to="/owner/organizations">All organizations</Link> · <Link to="/owner/platform-team">Platform team</Link>
                    </p>
                </Section>

                <Section title="Open a store" hint="Work inside one store. Use Back to Platform to return.">
                    <OpenStorePicker organizations={orgList} />
                </Section>
            </div>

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
