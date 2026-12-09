import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Building2, ChevronLeft, ChevronRight, Plus, Search, SearchX } from "lucide-react";
import { EmptyState, ErrorState, QuotaMeter } from "./DashboardPrimitives";
import { getOrganizationQuota } from "./usePlatformOverview";
import { formatCount } from "./format";

const PAGE_SIZE = 8;
const MARK_ACCENTS = ["indigo", "blue", "violet", "teal"];

const initialsOf = (name) =>
    (name || "")
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0].toUpperCase())
        .join("") || "?";

/**
 * Organizations with their member and store quota usage. The list and the quota limits come from
 * GET /access-control/organizations; the "used" counts and quota statuses come from
 * GET …/{id}/quotas, fetched only for the rows on the current page. Filtering and paging run over
 * the full list, so totals never depend on the page. The page remounts this panel on reload,
 * which clears cached usage.
 */
export default function OrganizationsPanel({ organizations, onRetry, canManage, canCreate }) {
    const [query, setQuery] = useState("");
    const [status, setStatus] = useState("all");
    const [page, setPage] = useState(0);
    const [quotas, setQuotas] = useState({});
    const requested = useRef(new Set());
    const mounted = useRef(false);

    const counts = useMemo(() => {
        const list = organizations.data || [];
        const active = list.filter((org) => org.isActive).length;
        return { all: list.length, active, inactive: list.length - active };
    }, [organizations.data]);

    const rows = useMemo(() => {
        const list = organizations.data || [];
        const needle = query.trim().toLowerCase();
        return list
            .filter((org) => (status === "all" ? true : status === "active" ? org.isActive : !org.isActive))
            .filter((org) => !needle || (org.name || "").toLowerCase().includes(needle))
            .sort((a, b) => Number(b.isActive) - Number(a.isActive) || (a.name || "").localeCompare(b.name || ""));
    }, [organizations.data, query, status]);

    const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    const safePage = Math.min(page, pageCount - 1);
    const visible = rows.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);
    const visibleIds = visible.map((org) => org.id).join(",");

    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
        };
    }, []);

    useEffect(() => {
        // Usage is cached by organization id, so a reply that lands after the page changed is still
        // valid; it is dropped only once the panel has unmounted. Each id is requested once.
        const ids = visibleIds ? visibleIds.split(",").map(Number) : [];
        ids.filter((id) => !requested.current.has(id)).forEach((id) => {
            requested.current.add(id);
            getOrganizationQuota(id)
                .then((quota) => {
                    if (mounted.current) setQuotas((prev) => ({ ...prev, [id]: { status: "ready", data: quota } }));
                })
                .catch(() => {
                    requested.current.delete(id);
                    if (mounted.current) setQuotas((prev) => ({ ...prev, [id]: { status: "error" } }));
                });
        });
    }, [visibleIds]);

    const total = counts.all;
    const first = rows.length ? safePage * PAGE_SIZE + 1 : 0;
    const last = Math.min(rows.length, (safePage + 1) * PAGE_SIZE);

    const usageCell = (quota, render) =>
        quota?.status === "error" ? (
            <span className="pd-meter-muted">Usage unavailable</span>
        ) : quota?.status !== "ready" ? (
            <span className="pd-skeleton" style={{ width: 170, height: 28 }} />
        ) : (
            render(quota.data)
        );

    return (
        <section className="pd-card" aria-labelledby="pd-orgs-title">
            <div className="pd-card-head">
                <div>
                    <h2 className="pd-card-title" id="pd-orgs-title">
                        Organizations
                        {organizations.status === "ready" && <span className="pd-count-badge pd-num">{formatCount(total)}</span>}
                    </h2>
                    <div className="pd-card-caption">
                        Members count active and suspended memberships; stores count active stores
                    </div>
                </div>
                {organizations.status === "ready" && total > 0 && (
                    <div className="pd-toolbar">
                        <div className="pd-filter-input">
                            <Search size={14} strokeWidth={1.75} />
                            <input
                                type="search"
                                placeholder="Filter by name"
                                aria-label="Filter organizations by name"
                                value={query}
                                onChange={(event) => {
                                    setQuery(event.target.value);
                                    setPage(0);
                                }}
                            />
                        </div>
                        <div className="pd-segmented" role="group" aria-label="Organization status">
                            {[
                                ["all", "All", counts.all],
                                ["active", "Active", counts.active],
                                ["inactive", "Inactive", counts.inactive],
                            ].map(([value, label, count]) => (
                                <button
                                    key={value}
                                    type="button"
                                    aria-pressed={status === value}
                                    onClick={() => {
                                        setStatus(value);
                                        setPage(0);
                                    }}
                                >
                                    {label} <span className="pd-num">{formatCount(count)}</span>
                                </button>
                            ))}
                        </div>
                    </div>
                )}
            </div>

            {organizations.status === "error" ? (
                <ErrorState message={organizations.error} onRetry={onRetry} />
            ) : organizations.status === "loading" ? (
                <div className="pd-card-body" aria-label="Loading organizations">
                    {[0, 1, 2, 3, 4].map((i) => (
                        <div key={i} style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 16 }}>
                            <span className="pd-skeleton" style={{ width: 36, height: 36, borderRadius: 9 }} />
                            <span className="pd-skeleton" style={{ flex: 1, height: 16 }} />
                        </div>
                    ))}
                </div>
            ) : total === 0 ? (
                <EmptyState
                    icon={Building2}
                    title="No organizations yet"
                    action={
                        canCreate && (
                            <Link to="/owner/platform-admin" className="pd-cta">
                                <Plus size={15} strokeWidth={2} /> Create organization
                            </Link>
                        )
                    }
                >
                    Create the first organization to start onboarding stores and members.
                </EmptyState>
            ) : rows.length === 0 ? (
                <EmptyState icon={SearchX} title="No matching organizations">
                    Try another name or status filter.
                </EmptyState>
            ) : (
                <>
                    <div className="pd-table-wrap">
                        <table className="pd-table">
                            <thead>
                                <tr>
                                    <th scope="col">Organization</th>
                                    <th scope="col">Status</th>
                                    <th scope="col">Member quota</th>
                                    <th scope="col">Store quota</th>
                                </tr>
                            </thead>
                            <tbody>
                                {visible.map((org) => {
                                    const quota = quotas[org.id];
                                    const accent = MARK_ACCENTS[Math.abs(Number(org.id) || 0) % MARK_ACCENTS.length];
                                    return (
                                        <tr key={org.id}>
                                            <td>
                                                <div className="pd-org">
                                                    <span className={`pd-org-mark acc-${accent}`} aria-hidden="true">
                                                        {initialsOf(org.name)}
                                                    </span>
                                                    <div>
                                                        <div className="pd-org-name">{org.name}</div>
                                                        <div className="pd-org-id pd-num">ID {org.id}</div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td>
                                                <span className={`pd-pill ${org.isActive ? "pd-pill--good" : "pd-pill--idle"}`}>
                                                    <span className="pd-dot" />
                                                    {org.isActive ? "Active" : "Inactive"}
                                                </span>
                                            </td>
                                            <td className="acc-violet">
                                                {usageCell(quota, (usage) => (
                                                    <QuotaMeter
                                                        used={usage.usedMembers}
                                                        max={usage.maxMembers}
                                                        status={usage.memberQuotaStatus}
                                                        unit="members"
                                                    />
                                                ))}
                                            </td>
                                            <td className="acc-blue">
                                                {usageCell(quota, (usage) => (
                                                    <QuotaMeter
                                                        used={usage.usedStores}
                                                        max={usage.maxStores}
                                                        status={usage.storeQuotaStatus}
                                                        unit="active stores"
                                                    />
                                                ))}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                    <div className="pd-table-foot">
                        <span className="pd-num">
                            Showing {formatCount(first)}–{formatCount(last)} of {formatCount(rows.length)}
                            {rows.length !== total && ` (filtered from ${formatCount(total)})`}
                        </span>
                        {canManage && (
                            <Link to="/owner/platform-admin" className="pd-link" style={{ marginLeft: 0 }}>
                                Manage organizations <ArrowRight size={14} strokeWidth={1.75} />
                            </Link>
                        )}
                        {pageCount > 1 && (
                            <div className="pd-pager">
                                <button
                                    type="button"
                                    aria-label="Previous page"
                                    disabled={safePage === 0}
                                    onClick={() => setPage(safePage - 1)}
                                >
                                    <ChevronLeft size={16} strokeWidth={1.75} />
                                </button>
                                <span className="pd-num">
                                    {safePage + 1} / {pageCount}
                                </span>
                                <button
                                    type="button"
                                    aria-label="Next page"
                                    disabled={safePage >= pageCount - 1}
                                    onClick={() => setPage(safePage + 1)}
                                >
                                    <ChevronRight size={16} strokeWidth={1.75} />
                                </button>
                            </div>
                        )}
                    </div>
                </>
            )}
        </section>
    );
}
