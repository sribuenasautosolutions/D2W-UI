import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { AlertTriangle, Building2, ChevronRight, GripVertical, LayoutGrid, List, Plus, Store as StoreIcon, UsersRound } from "lucide-react";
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

const DEFAULT_PAGE_SIZE = 9;
const ORDER_STORAGE_KEY = "d2w_org_card_order";

function readSavedOrder() {
    try {
        const parsed = JSON.parse(localStorage.getItem(ORDER_STORAGE_KEY) || "[]");
        return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
        return [];
    }
}

function saveOrder(ids) {
    try {
        localStorage.setItem(ORDER_STORAGE_KEY, JSON.stringify(ids.map(String)));
    } catch {
        // Ignore storage errors
    }
}

function useDebounced(value, delay = 300) {
    const [debounced, setDebounced] = useState(value);
    useEffect(() => {
        const timer = setTimeout(() => setDebounced(value), delay);
        return () => clearTimeout(timer);
    }, [value, delay]);
    return debounced;
}

function OrgCardStat({ icon: Icon, label, quota, used, max }) {
    if (quota === undefined) {
        return (
            <div className="entity-stat">
                <small><Icon size={12} aria-hidden="true" /> {label}</small>
                <b className="org-muted">…</b>
            </div>
        );
    }
    if (quota === null) {
        return (
            <div className="entity-stat">
                <small><Icon size={12} aria-hidden="true" /> {label}</small>
                <b className="org-muted">—</b>
            </div>
        );
    }
    if (quota[max] == null) {
        return (
            <div className="entity-stat">
                <small><Icon size={12} aria-hidden="true" /> {label}</small>
                <b className="entity-stat__warn">No limit set</b>
            </div>
        );
    }
    const u = Number(quota[used]) || 0;
    const m = Math.max(0, Number(quota[max]) || 0);
    const pct = m > 0 ? Math.min(100, Math.round((u / m) * 100)) : 0;
    const full = m > 0 && u >= m;
    return (
        <div className="entity-stat">
            <small><Icon size={12} aria-hidden="true" /> {label}</small>
            <div className="entity-stat__val">
                <b>{u} / {m}</b>
                <span>{pct}%</span>
            </div>
            <div className="entity-meter" aria-hidden="true">
                <span className={full ? "is-full" : undefined} style={{ width: `${pct}%` }} />
            </div>
        </div>
    );
}

const CARD_TONES = ["blue", "teal", "indigo", "green"];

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
function useOwnerOrganizationPage(enabled, { page, pageSize, search, status }) {
    const [state, setState] = useState({ loading: true, error: "", data: null, unsupported: false });
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        if (!enabled) return undefined;
        let live = true;
        setState((current) => ({ ...current, loading: true, error: "" }));
        listOrganizationPage({ page, size: pageSize, search, status })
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
    }, [enabled, page, pageSize, search, status, reloadKey]);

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
    const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
    const [viewMode, setViewMode] = useState("cards");
    const [savedOrder, setSavedOrder] = useState(() => readSavedOrder());
    const [dragId, setDragId] = useState(null);
    const [dragOverId, setDragOverId] = useState(null);
    const [creating, setCreating] = useState(false);

    const serverPaged = isPlatformOwner;
    const server = useOwnerOrganizationPage(serverPaged, { page, pageSize, search: search.trim(), status });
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
        usingServer ? Number(server.data?.totalPages) || 1 : Math.ceil(filtered.length / pageSize)
    );
    const current = Math.min(page, pages - 1);
    const rawRows = usingServer ? server.data?.content || [] : filtered.slice(current * pageSize, (current + 1) * pageSize);
    const rowIds = usingServer ? [] : rawRows.map((o) => String(o.id));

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
              rawRows.map((o) => [
                  o.id,
                  { usedStores: o.storesUsed, maxStores: o.maxStores, usedMembers: o.membersUsed, maxMembers: o.maxMembers },
              ])
          )
        : batchStats;
    const admins = usingServer ? Object.fromEntries(rawRows.map((o) => [o.id, { name: o.primaryAdminName || null }])) : batchAdmins;

    // Apply saved drag-and-drop order to the current page rows.
    const rows = [...rawRows].sort((a, b) => {
        const ia = savedOrder.indexOf(String(a.id));
        const ib = savedOrder.indexOf(String(b.id));
        if (ia === -1 && ib === -1) return 0;
        if (ia === -1) return 1;
        if (ib === -1) return -1;
        return ia - ib;
    });

    const handleDropCard = (targetId) => {
        if (!dragId || String(dragId) === String(targetId)) {
            setDragId(null);
            setDragOverId(null);
            return;
        }
        const currentIds = rows.map((r) => String(r.id));
        const fromIdx = currentIds.indexOf(String(dragId));
        const toIdx = currentIds.indexOf(String(targetId));
        if (fromIdx === -1 || toIdx === -1) {
            setDragId(null);
            setDragOverId(null);
            return;
        }
        const reordered = [...currentIds];
        const [moved] = reordered.splice(fromIdx, 1);
        reordered.splice(toIdx, 0, moved);
        const merged = [...reordered, ...savedOrder.filter((id) => !reordered.includes(id))];
        setSavedOrder(merged);
        saveOrder(merged);
        setDragId(null);
        setDragOverId(null);
    };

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

    const footer = total > 0 && (
        <>
            <span>
                {current * pageSize + 1}–{Math.min(total, current * pageSize + rawRows.length)} of {total}
            </span>
            <span className="org-actions">
                <label className="entity-pagesize">
                    <span>Per page</span>
                    <select
                        aria-label="Organizations per page"
                        value={pageSize}
                        onChange={(e) => {
                            setPageSize(Number(e.target.value));
                            setPage(0);
                        }}
                    >
                        {[9, 12, 24, 48].map((n) => (
                            <option key={n} value={n}>{n}</option>
                        ))}
                    </select>
                </label>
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
                    <span className="org-actions">
                        <span className="view-toggle" role="group" aria-label="View mode">
                            <button
                                type="button"
                                title="Card view"
                                aria-label="Card view"
                                aria-pressed={viewMode === "cards"}
                                onClick={() => setViewMode("cards")}
                            >
                                <LayoutGrid size={16} aria-hidden="true" />
                            </button>
                            <button
                                type="button"
                                title="Table view"
                                aria-label="Table view"
                                aria-pressed={viewMode === "table"}
                                onClick={() => setViewMode("table")}
                            >
                                <List size={16} aria-hidden="true" />
                            </button>
                        </span>
                        {canCreate && (
                            <Button onClick={() => setCreating(true)}>
                                <Plus size={16} aria-hidden="true" /> New organization
                            </Button>
                        )}
                    </span>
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
                    {canCreate && <Button onClick={() => setCreating(true)}>New organization</Button>}
                </EmptyState>
            ) : (
                <>
                    {(() => {
                        const activeCount = rows.filter((o) => statusOf(o) === "ACTIVE").length;
                        const needsAdminCount = rows.filter((o) => admins[o.id] && !admins[o.id].name).length;
                        return (
                            <div className="org-summary-strip" aria-label="Organizations summary">
                                <div className="org-summary-card">
                                    <div>
                                        <small>Total Organizations</small>
                                        <b>{usingServer ? total : organizations.length}</b>
                                    </div>
                                    <span className="tint tint--blue" aria-hidden="true"><Building2 size={18} /></span>
                                </div>
                                <div className="org-summary-card">
                                    <div>
                                        <small>Active on page</small>
                                        <b>{activeCount}</b>
                                    </div>
                                    <span className="org-pill org-pill--ok">Active</span>
                                </div>
                                <div className="org-summary-card">
                                    <div>
                                        <small>Needs Admin</small>
                                        <b>{needsAdminCount}</b>
                                    </div>
                                    <span className={`org-pill ${needsAdminCount > 0 ? "org-pill--warn" : "org-pill--ok"}`}>
                                        {needsAdminCount > 0 ? <AlertTriangle size={14} aria-hidden="true" /> : "All set"}
                                    </span>
                                </div>
                            </div>
                        );
                    })()}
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
                    {viewMode === "cards" ? (
                        rows.length === 0 ? (
                            <EmptyState title="No matches" message="No organization matches your search." />
                        ) : (
                            <>
                                <ul className="entity-grid entity-grid--4" aria-label="Organizations">
                                    {rows.map((o, idx) => {
                                        const st = statusOf(o);
                                        const admin = admins[o.id];
                                        const missingAdmin = admin !== undefined && admin !== null && !admin.name;
                                        const tone = CARD_TONES[idx % CARD_TONES.length];
                                        const isDragging = String(dragId) === String(o.id);
                                        const isDropTarget = String(dragOverId) === String(o.id) && !isDragging;
                                        return (
                                            <li
                                                key={o.id}
                                                draggable
                                                onDragStart={() => setDragId(o.id)}
                                                onDragOver={(e) => {
                                                    e.preventDefault();
                                                    if (String(dragOverId) !== String(o.id)) setDragOverId(o.id);
                                                }}
                                                onDragLeave={() => {
                                                    if (String(dragOverId) === String(o.id)) setDragOverId(null);
                                                }}
                                                onDrop={(e) => {
                                                    e.preventDefault();
                                                    handleDropCard(o.id);
                                                }}
                                                onDragEnd={() => {
                                                    setDragId(null);
                                                    setDragOverId(null);
                                                }}
                                                className={`entity-card entity-card--clickable entity-card--tone-${tone}${isDragging ? " is-dragging" : ""}${isDropTarget ? " is-drop-target" : ""}`}
                                                onClick={() => navigate(pathOf(o))}
                                            >
                                                <div className="entity-card__head">
                                                    <div className="entity-card__title">
                                                        <span className="entity-drag-handle" title="Drag to reorder" aria-hidden="true">
                                                            <GripVertical size={15} />
                                                        </span>
                                                        <i className={`mono mono--${tone}`} aria-hidden="true">{initials(o.name)}</i>
                                                        <span>
                                                            <strong title={o.name}>{o.name}</strong>
                                                            {missingAdmin ? (
                                                                <span className="entity-admin-warn">
                                                                    {isPlatformAdmin ? "None visible" : "No admin assigned"}
                                                                </span>
                                                            ) : (
                                                                <small>{adminOf(o)}</small>
                                                            )}
                                                        </span>
                                                    </div>
                                                    {st ? <StatusBadge status={st} /> : <span className="org-muted">…</span>}
                                                </div>
                                                <div className="entity-card__stats">
                                                    <OrgCardStat icon={StoreIcon} label="Stores" quota={stats[o.id]} used="usedStores" max="maxStores" />
                                                    <OrgCardStat icon={UsersRound} label="Members" quota={stats[o.id]} used="usedMembers" max="maxMembers" />
                                                </div>
                                            </li>
                                        );
                                    })}
                                </ul>
                                {footer && <div className="entity-grid-foot">{footer}</div>}
                            </>
                        )
                    ) : (
                        <DataTable
                            label="Organizations"
                            stack
                            columns={columns}
                            rows={rows}
                            emptyMessage="No organization matches your search."
                            onRowClick={(o) => navigate(pathOf(o))}
                            footer={footer}
                        />
                    )}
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
