import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { ChevronRight, Plus } from "lucide-react";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import FilterBar from "../../components/ui/FilterBar";
import PageHeader from "../../components/ui/PageHeader";
import { EmptyState, ErrorState, TableSkeleton } from "../../components/ui/StateViews";
import { apiError, getAppointmentOverview, getOrganization, getQuota, listMembers, listOrganizationPage } from "../../services/organizationService";
import CreateOrganizationDialog from "../components/organizations/CreateOrganizationDialog";
import StatusBadge from "../components/platformAdmins/StatusBadge";
import { initials } from "../components/simple/initials";
import Meter from "../components/simple/Meter";
import useBatch from "../components/organizations/useBatch";
import useOrganizationDirectory from "../components/organizations/useOrganizationDirectory";
import "../components/organizations/organizations.css";

const PAGE_SIZE = 25;

function useDebounced(value, delay = 300) {
    const [debounced, setDebounced] = useState(value);
    useEffect(() => {
        const timer = setTimeout(() => setDebounced(value), delay);
        return () => clearTimeout(timer);
    }, [value, delay]);
    return debounced;
}

function Usage({ quota, used, max }) {
    if (quota === undefined) return <span className="org-muted">…</span>;
    if (quota === null) return <span className="org-muted">—</span>;
    return quota[max] == null ? <span className="org-attention">No limit set</span> : <Meter used={Number(quota[used]) || 0} max={Number(quota[max])} />;
}

/**
 * Platform Owner: one page at a time from GET /access-control/organizations/page (search, status,
 * usage and Primary Admin come from the server). If that endpoint is missing (older backend), the
 * page falls back to the full list.
 */
function useOwnerOrganizationPage(enabled, { page, search, status }) {
    const [state, setState] = useState({ loading: true, error: "", data: null, unsupported: false });
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        if (!enabled) return undefined;
        let live = true;
        setState((current) => ({ ...current, loading: true, error: "" }));
        listOrganizationPage({ page, size: PAGE_SIZE, search, status })
            .then((data) => live && setState({ loading: false, error: "", data, unsupported: false }))
            .catch((error) => {
                if (!live) return;
                const missing = [404, 405].includes(error?.response?.status);
                setState({
                    loading: false,
                    error: missing ? "" : apiError(error, "Organizations could not be loaded"),
                    data: null,
                    unsupported: missing,
                });
            });
        return () => {
            live = false;
        };
    }, [enabled, page, search, status, reloadKey]);

    return { ...state, reload: () => setReloadKey((key) => key + 1) };
}

/**
 * Organizations the caller is authorized for, as a searchable table. Each row opens the
 * organization's own page. Usage and Primary Admin are read only for the rows on screen.
 */
export default function UnifiedOrganizationsPage() {
    const { list, organizations, accessFor, flags, hasPermission } = useOrganizationDirectory();
    const { isPlatformOwner, isPlatformAdmin } = flags;
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const [searchText, setSearchText] = useState("");
    const search = useDebounced(searchText);
    const [status, setStatus] = useState("ALL");
    const [page, setPage] = useState(0);
    const [creating, setCreating] = useState(false);

    const serverPaged = isPlatformOwner;
    const server = useOwnerOrganizationPage(serverPaged, { page, search: search.trim(), status });
    const usingServer = serverPaged && !server.unsupported;

    const query = search.trim().toLowerCase();
    const filtered = usingServer
        ? []
        : organizations.filter(
              (o) =>
                  (!query || (o.name || "").toLowerCase().includes(query)) &&
                  (status === "ALL" || (o.isActive !== false) === (status === "ACTIVE"))
          );
    const total = usingServer ? Number(server.data?.totalElements) || 0 : filtered.length;
    const pages = Math.max(
        1,
        usingServer ? Number(server.data?.totalPages) || 1 : Math.ceil(filtered.length / PAGE_SIZE)
    );
    const current = Math.min(page, pages - 1);
    const rows = usingServer ? server.data?.content || [] : filtered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
    const rowIds = usingServer ? [] : rows.map((o) => String(o.id));

    const [batchStats] = useBatch(rowIds, async (id) => {
        if (accessFor(id).appointmentOnly) return null;
        const [quota, organization] = await Promise.all([getQuota(id), isPlatformOwner ? null : getOrganization(id)]);
        return { ...quota, isActive: organization?.isActive };
    });

    const [batchAdmins] = useBatch(rowIds, async (id) => {
        const access = accessFor(id);
        if (access.canReadMembers) {
            const primary = (await listMembers(id)).find((m) => m.isPrimaryAdmin);
            return primary ? { name: primary.userName } : {};
        }
        if (access.canAppointAsPlatformAdmin) {
            const overview = await getAppointmentOverview(id);
            return overview.primaryAdminAssigned ? { name: overview.primaryAdminName || "Assigned" } : {};
        }
        return null;
    });

    // Server rows already carry usage and Primary Admin.
    const stats = usingServer
        ? Object.fromEntries(
              rows.map((o) => [
                  o.id,
                  { usedStores: o.storesUsed, maxStores: o.maxStores, usedMembers: o.membersUsed, maxMembers: o.maxMembers },
              ])
          )
        : batchStats;
    const admins = usingServer ? Object.fromEntries(rows.map((o) => [o.id, { name: o.primaryAdminName || null }])) : batchAdmins;
    const filtering = Boolean(search.trim()) || status !== "ALL";
    const loading = usingServer ? server.loading && !server.data : serverPaged && server.loading ? true : list.loading;
    const loadError = usingServer ? server.error : list.error;
    const hasNone = usingServer ? !filtering && Boolean(server.data) && total === 0 : !organizations.length;

    // Old links (?org=ID&tab=X) open the organization's page.
    const legacyId = params.get("org");
    if (legacyId) {
        const tab = params.get("tab");
        const mapped = tab === "members" || tab === "roles" || tab === "stores" ? `/${tab}` : "";
        return <Navigate to={`/owner/organizations/${encodeURIComponent(legacyId)}${mapped}`} replace />;
    }

    const canCreate = isPlatformOwner && hasPermission("STORES.UPDATE");
    const pathOf = (o) => `/owner/organizations/${o.id}`;

    const statusOf = (o) => {
        if (isPlatformOwner) return o.isActive === false ? "INACTIVE" : "ACTIVE";
        const known = stats[o.id]?.isActive;
        return typeof known === "boolean" ? (known ? "ACTIVE" : "INACTIVE") : null;
    };

    const adminOf = (o) => {
        const admin = admins[o.id];
        if (admin === undefined) return <span className="org-muted">…</span>;
        if (admin === null) return <span className="org-muted">Not visible</span>;
        if (!admin.name) return <span className="org-attention">{isPlatformAdmin ? "None visible" : "No Organization Admin yet"}</span>;
        return admin.name;
    };

    const columns = [
        { key: "name", header: "Organization", render: (o) => (
            <span className="who">
                <i className="mono tint--blue" aria-hidden="true">{initials(o.name)}</i>
                <span><Link to={pathOf(o)} onClick={(e) => e.stopPropagation()}>{o.name}</Link><small>{adminOf(o)}</small></span>
            </span>
        ) },
        { key: "stores", header: "Stores", render: (o) => <Usage quota={stats[o.id]} used="usedStores" max="maxStores" /> },
        { key: "members", header: "People", render: (o) => <Usage quota={stats[o.id]} used="usedMembers" max="maxMembers" /> },
        { key: "status", header: "Status", render: (o) => (statusOf(o) ? <StatusBadge status={statusOf(o)} /> : <span className="org-muted">…</span>) },
        { key: "go", header: "", align: "right", render: () => <ChevronRight size={18} className="row-go" aria-hidden="true" /> },
    ];

    const footer = total > PAGE_SIZE && (
        <>
            <span>
                {current * PAGE_SIZE + 1}–{current * PAGE_SIZE + rows.length} of {total}
            </span>
            <span className="org-actions">
                <Button small variant="secondary" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</Button>
                <span className="ui-num">Page {current + 1} of {pages}</span>
                <Button small variant="secondary" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Next</Button>
            </span>
        </>
    );

    return (
        <div className="ui-page">
            <PageHeader
                title="Organizations"
                subtitle={
                    isPlatformOwner
                        ? filtering && usingServer
                            ? `${total} matching organizations`
                            : loading ? "Your customers" : `${usingServer ? total : organizations.length} customer organizations`
                        : "Organizations you can manage"
                }
                actions={
                    canCreate && (
                        <Button onClick={() => navigate("/owner/organizations/new")}>
                            <Plus size={16} aria-hidden="true" /> New organization
                        </Button>
                    )
                }
            />

            {loading ? (
                <TableSkeleton />
            ) : loadError ? (
                <ErrorState message={loadError} onRetry={usingServer ? server.reload : list.reload} />
            ) : hasNone ? (
                <EmptyState
                    title="No organizations yet"
                    message={canCreate ? "Add the first customer organization to start." : "No organization is assigned to your account."}
                >
                    {canCreate && <Button onClick={() => navigate("/owner/organizations/new")}>New organization</Button>}
                </EmptyState>
            ) : (
                <>
                    <FilterBar
                        search={{
                            value: searchText,
                            onChange: (value) => {
                                setSearchText(value);
                                setPage(0);
                            },
                            placeholder: "Search organizations",
                        }}
                        filters={
                            isPlatformOwner
                                ? [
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
                                  ]
                                : []
                        }
                        onReset={() => {
                            setSearchText("");
                            setStatus("ALL");
                            setPage(0);
                        }}
                        canReset={Boolean(searchText) || status !== "ALL"}
                    />
                    <DataTable
                        label="Organizations"
                        stack
                        columns={columns}
                        rows={rows}
                        emptyMessage="No organization matches your search."
                        onRowClick={(o) => navigate(pathOf(o))}
                        footer={footer}
                    />
                </>
            )}

            {creating && (
                <CreateOrganizationDialog
                    onClose={() => setCreating(false)}
                    onCreated={(created) => {
                        setCreating(false);
                        list.reload();
                        if (usingServer) server.reload();
                        if (created?.id) navigate(`/owner/organizations/${created.id}`);
                    }}
                />
            )}
        </div>
    );
}
