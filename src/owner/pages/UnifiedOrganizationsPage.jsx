import { useCallback, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Building2, CircleCheck, Store, UsersRound } from "lucide-react";
import { useAuth } from "../../auth/AuthContext";
import { resolveAuthContextFlags } from "../../utils/navigationResolver";
import Button from "../../components/ui/Button";
import FilterBar from "../../components/ui/FilterBar";
import PageHeader from "../../components/ui/PageHeader";
import { EmptyState, ErrorState, TableSkeleton } from "../../components/ui/StateViews";
import {
    getAppointmentOverview,
    getOrganization,
    getQuota,
    listAllOrganizations,
    listMembers,
    listMyMemberships,
    listVisibleUsers,
} from "../../services/organizationService";
import CreateOrganizationDialog from "../components/organizations/CreateOrganizationDialog";
import OrganizationCards from "../components/organizations/OrganizationCards";
import OrganizationDrawer from "../components/organizations/OrganizationDrawer";
import { resolveOrganizationAccess } from "../components/organizations/organizationAccess";
import useBatch from "../components/organizations/useBatch";
import useLoad from "../components/organizations/useLoad";
import "../components/organizations/organizations.css";

const PAGE_SIZES = [12, 24, 48];
const noUsers = async () => [];

function Kpi({ label, value, hint, tone, icon: Icon }) {
    return (
        <div className="org-kpi">
            <span className={`org-kpi__icon org-tone-${tone}`}>
                <Icon size={18} aria-hidden="true" />
            </span>
            <span className="org-kpi__label">{label}</span>
            <span className="org-kpi__value">{value}</span>
            <span className="org-kpi__hint">{hint}</span>
        </div>
    );
}

/** First, last and the pages around the current one; null marks a gap. */
function pageNumbers(current, count) {
    const shown = [...new Set([0, current - 1, current, current + 1, count - 1])].filter((n) => n >= 0 && n < count);
    return shown.flatMap((n, i) => (i && n - shown[i - 1] > 1 ? [null, n] : [n]));
}

/** A total is shown only when every organization answered, never as a partial number. */
function total(ids, stats, read) {
    if (ids.some((id) => stats[id] === undefined)) return "…";
    const values = ids.map((id) => read(stats[id]));
    return values.some((v) => v === undefined) ? "—" : values.reduce((sum, v) => sum + v, 0);
}

/**
 * Directory of the organizations the caller is authorized for, with one drawer per organization.
 * An id in the URL that is not in the directory is ignored.
 */
export default function UnifiedOrganizationsPage() {
    const { user, permissions, platformScope, hasPermission } = useAuth();
    const flags = useMemo(() => resolveAuthContextFlags({ user, permissions, platformScope }), [user, permissions, platformScope]);
    const { isPlatformOwner, isPlatformAdmin } = flags;
    const seesOwnMemberships = hasPermission("EMPLOYEES.VIEW");
    const [params, setParams] = useSearchParams();
    const [search, setSearch] = useState("");
    const [status, setStatus] = useState("ALL");
    const [page, setPage] = useState(0);
    const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
    const [creating, setCreating] = useState(false);

    const loadList = useCallback(async () => {
        if (isPlatformOwner) return { organizations: await listAllOrganizations(), memberships: [] };
        if (isPlatformAdmin) return { organizations: platformScope?.organizations || [], memberships: [] };
        const memberships = await listMyMemberships();
        return {
            memberships,
            organizations: memberships
                .filter((m) => m.status === "ACTIVE" && (m.isPrimaryAdmin === true || seesOwnMemberships))
                .map((m) => ({ id: m.organizationId, name: m.organizationName })),
        };
    }, [isPlatformOwner, isPlatformAdmin, platformScope, seesOwnMemberships]);
    const list = useLoad(loadList, "Unable to load organizations");

    const organizations = list.data?.organizations || [];
    const memberships = list.data?.memberships;
    const accessFor = (id) => resolveOrganizationAccess({ organizationId: id, flags, platformScope, memberships, hasPermission });
    const ids = organizations.map((o) => String(o.id));

    // The list has no usage counts, so they are read per organization. Only the owner's list has a status.
    const [stats, refreshStats] = useBatch(ids, async (id) => {
        if (accessFor(id).appointmentOnly) return null;
        const [quota, organization] = await Promise.all([getQuota(id), isPlatformOwner ? null : getOrganization(id)]);
        return { ...quota, isActive: organization?.isActive };
    });

    const activeOf = (o) => {
        if (isPlatformOwner) return o.isActive !== false;
        const known = stats[o.id]?.isActive;
        return typeof known === "boolean" ? known : undefined;
    };

    const query = search.trim().toLowerCase();
    const filtered = organizations.filter(
        (o) =>
            (!query || (o.name || "").toLowerCase().includes(query)) &&
            (status === "ALL" || activeOf(o) === (status === "ACTIVE"))
    );
    const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
    const current = Math.min(page, pages - 1);
    const rows = filtered.slice(current * pageSize, (current + 1) * pageSize);

    // Primary Admin names are read only for the cards on screen.
    const [admins, refreshAdmin] = useBatch(rows.map((o) => String(o.id)), async (id) => {
        const access = accessFor(id);
        if (access.canReadMembers) {
            const primary = (await listMembers(id)).find((m) => m.isPrimaryAdmin);
            return primary ? { name: primary.userName, userId: primary.userId } : {};
        }
        if (access.canAppointAsPlatformAdmin) {
            const overview = await getAppointmentOverview(id);
            return overview.primaryAdminAssigned ? { name: overview.primaryAdminName || "Assigned" } : {};
        }
        return null;
    });

    // Member records carry no email; the user directory does, for the users the caller may see.
    const needsEmails = Object.values(admins).some((a) => a?.userId);
    const users = useLoad(needsEmails ? listVisibleUsers : noUsers, "Unable to load users");
    const emailOf = (userId) => users.data?.find((u) => String(u.id) === String(userId))?.email;

    const selected = organizations.find((o) => String(o.id) === params.get("org")) || null;
    const open = (id) => setParams({ org: String(id) });
    const close = () => {
        refreshStats(String(selected.id));
        refreshAdmin(String(selected.id));
        setParams({});
    };
    const canCreate = isPlatformOwner && hasPermission("STORES.UPDATE");

    const adminOf = (organization) => {
        const admin = admins[organization.id];
        if (admin === undefined) return "…";
        if (admin === null) return "Primary Admin not visible";
        if (!admin.name) return isPlatformAdmin ? "No Primary Admin visible" : "No Primary Admin";
        return <span title={emailOf(admin.userId)}>Admin: {admin.name}</span>;
    };

    const activeTotal = isPlatformOwner
        ? organizations.filter((o) => o.isActive !== false).length
        : total(ids, stats, (s) => (typeof s?.isActive === "boolean" ? Number(s.isActive) : undefined));

    return (
        <div className="org-page org-stack">
            <PageHeader
                title="Organizations"
                subtitle="Stores, members, roles and limits for each organization"
                actions={canCreate && <Button onClick={() => setCreating(true)}>+ Add organization</Button>}
            />

            {list.loading ? (
                <TableSkeleton />
            ) : list.error ? (
                <ErrorState message={list.error} onRetry={list.reload} />
            ) : !organizations.length ? (
                <EmptyState title="No organizations" message="No organization is assigned to your account." />
            ) : (
                <>
                    <div className="org-kpis">
                        <Kpi tone="violet" icon={Building2} label="Total organizations" value={organizations.length} hint="Visible to you" />
                        <Kpi tone="green" icon={CircleCheck} label="Active organizations" value={activeTotal} hint="Visible to you" />
                        <Kpi tone="blue" icon={Store} label="Total stores" value={total(ids, stats, (s) => s?.usedStores)} hint="Active stores" />
                        <Kpi tone="amber" icon={UsersRound} label="Total members" value={total(ids, stats, (s) => s?.usedMembers)} hint="Active and suspended" />
                    </div>

                    <FilterBar
                        search={{
                            value: search,
                            onChange: (value) => {
                                setSearch(value);
                                setPage(0);
                            },
                            placeholder: "Search organization name",
                        }}
                        filters={[
                            {
                                key: "status",
                                label: "Status",
                                value: status,
                                onChange: (value) => {
                                    setStatus(value);
                                    setPage(0);
                                },
                                options: [
                                    { value: "ALL", label: "All statuses" },
                                    { value: "ACTIVE", label: "Active" },
                                    { value: "INACTIVE", label: "Inactive" },
                                ],
                            },
                        ]}
                        onReset={() => {
                            setSearch("");
                            setStatus("ALL");
                            setPage(0);
                        }}
                        canReset={Boolean(search) || status !== "ALL"}
                    />

                    {!rows.length ? (
                        <EmptyState title="No organization matches." />
                    ) : (
                        <OrganizationCards organizations={rows} stats={stats} adminOf={adminOf} activeOf={activeOf} onOpen={open} />
                    )}

                    <div className="org-pager">
                        <span>
                            Showing {filtered.length ? current * pageSize + 1 : 0}–{current * pageSize + rows.length} of {filtered.length}
                        </span>
                        <label>
                            Per page
                            <select
                                value={pageSize}
                                onChange={(e) => {
                                    setPageSize(Number(e.target.value));
                                    setPage(0);
                                }}
                            >
                                {PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
                            </select>
                        </label>
                        <nav className="org-actions" aria-label="Pages">
                            <Button small variant="secondary" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</Button>
                            {pageNumbers(current, pages).map((n, i) =>
                                n === null ? (
                                    <span key={`gap-${i}`}>…</span>
                                ) : (
                                    <Button
                                        key={n}
                                        small
                                        variant={n === current ? "primary" : "secondary"}
                                        aria-current={n === current ? "page" : undefined}
                                        onClick={() => setPage(n)}
                                    >
                                        {n + 1}
                                    </Button>
                                )
                            )}
                            <Button small variant="secondary" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Next</Button>
                        </nav>
                    </div>
                </>
            )}

            {selected && (
                <OrganizationDrawer
                    key={selected.id}
                    summary={selected}
                    access={accessFor(selected.id)}
                    tab={params.get("tab")}
                    onTabChange={(tab) => setParams({ org: String(selected.id), tab }, { replace: true })}
                    onClose={close}
                    onOrganizationChanged={() => {
                        list.reload();
                        refreshStats(String(selected.id));
                    }}
                    hasPermission={hasPermission}
                    isPlatformOwner={isPlatformOwner}
                />
            )}

            {creating && (
                <CreateOrganizationDialog
                    onClose={() => setCreating(false)}
                    onCreated={(created) => {
                        setCreating(false);
                        list.reload();
                        if (created?.id) open(created.id);
                    }}
                />
            )}
        </div>
    );
}
