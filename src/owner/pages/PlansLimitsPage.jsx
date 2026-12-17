import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import FilterBar from "../../components/ui/FilterBar";
import PageHeader from "../../components/ui/PageHeader";
import { getQuota, listAllOrganizations } from "../../services/organizationService";
import { QuotaDialog } from "../components/organizations/OverviewTab";
import useBatch from "../components/organizations/useBatch";
import useLoad from "../components/organizations/useLoad";
import "../components/organizations/organizations.css";

const PAGE_SIZE = 25;
const STATUS_TEXT = { NOT_CONFIGURED: "Not set", AVAILABLE: "Room available", FULL: "Limit reached", OVER_LIMIT: "Over limit" };
const STATUS_TONE = { NOT_CONFIGURED: "attention", AVAILABLE: "neutral", FULL: "attention", OVER_LIMIT: "danger" };

function QuotaStatus({ status }) {
    if (!status) return <span className="org-muted">—</span>;
    return <span className={`ui-badge ui-badge--${STATUS_TONE[status] || "neutral"}`}>{STATUS_TEXT[status] || status}</span>;
}

function useDebounced(value, delay = 300) {
    const [debounced, setDebounced] = useState(value);
    useEffect(() => {
        const timer = setTimeout(() => setDebounced(value), delay);
        return () => clearTimeout(timer);
    }, [value, delay]);
    return debounced;
}

/**
 * Store and member limits of every organization (Platform Owner only). Named plan templates are
 * BLOCKED: the server has no plans endpoint, so limits are set per organization with the existing
 * quota API (PUT /access-control/organizations/{id}/quotas).
 */
export default function PlansLimitsPage() {
    const load = useCallback(() => listAllOrganizations(), []);
    const list = useLoad(load, "Unable to load organizations");
    const [searchText, setSearchText] = useState("");
    const search = useDebounced(searchText);
    const [onlyProblems, setOnlyProblems] = useState("ALL");
    const [page, setPage] = useState(0);
    const [editing, setEditing] = useState(null);

    const all = list.data || [];
    const query = search.trim().toLowerCase();
    const filtered = all.filter((o) => {
        if (query && !(o.name || "").toLowerCase().includes(query)) return false;
        if (onlyProblems === "PROBLEMS") return o.storeQuotaStatus !== "AVAILABLE" || o.memberQuotaStatus !== "AVAILABLE";
        return true;
    });
    const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const current = Math.min(page, pages - 1);
    const rows = filtered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);

    // Use counts are read only for the rows on screen.
    const [quotas, refreshQuota] = useBatch(rows.map((o) => String(o.id)), (id) => getQuota(id));
    const used = (o, key) => {
        const q = quotas[o.id];
        if (q === undefined) return "…";
        if (q === null) return "—";
        return q[key];
    };

    const columns = [
        { key: "name", header: "Organization", render: (o) => <Link to={`/owner/organizations/${o.id}/limits`}>{o.name}</Link> },
        { key: "stores", header: "Stores used / limit", align: "right", render: (o) => <span className="ui-num">{used(o, "usedStores")} / {o.maxStores ?? "not set"}</span> },
        { key: "storeStatus", header: "Stores", render: (o) => <QuotaStatus status={o.storeQuotaStatus} /> },
        { key: "members", header: "Members used / limit", align: "right", render: (o) => <span className="ui-num">{used(o, "usedMembers")} / {o.maxMembers ?? "not set"}</span> },
        { key: "memberStatus", header: "Members", render: (o) => <QuotaStatus status={o.memberQuotaStatus} /> },
        {
            key: "actions",
            header: "",
            align: "right",
            render: (o) => (
                <Button small variant="secondary" disabled={!quotas[o.id]} onClick={() => setEditing(o)}>
                    Edit limits
                </Button>
            ),
        },
    ];

    const footer = filtered.length > PAGE_SIZE && (
        <>
            <span className="ui-num">{current * PAGE_SIZE + 1}–{current * PAGE_SIZE + rows.length} of {filtered.length}</span>
            <span className="org-actions">
                <Button small variant="secondary" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</Button>
                <Button small variant="secondary" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Next</Button>
            </span>
        </>
    );

    return (
        <div className="ui-page">
            <PageHeader title="Plans & limits" subtitle="How many stores and members each organization may have" />
            <p className="ui-note">
                Named plans are not available yet: the server has no plans endpoint. Limits are set per organization. Members count active and
                suspended people; stores count active stores. Lowering a limit never removes anything.
            </p>
            <FilterBar
                search={{
                    value: searchText,
                    onChange: (value) => {
                        setSearchText(value);
                        setPage(0);
                    },
                    placeholder: "Search organizations",
                }}
                filters={[
                    {
                        key: "problems",
                        label: "Show",
                        value: onlyProblems,
                        onChange: (value) => {
                            setOnlyProblems(value);
                            setPage(0);
                        },
                        options: [
                            { value: "ALL", label: "All organizations" },
                            { value: "PROBLEMS", label: "Not set or at a limit" },
                        ],
                    },
                ]}
                onReset={() => {
                    setSearchText("");
                    setOnlyProblems("ALL");
                    setPage(0);
                }}
                canReset={Boolean(searchText) || onlyProblems !== "ALL"}
            />
            <DataTable
                label="Organization limits"
                columns={columns}
                rows={rows}
                loading={list.loading}
                error={list.error}
                onRetry={list.reload}
                emptyMessage={all.length ? "No organization matches." : "No organizations yet."}
                footer={footer}
            />
            {editing && quotas[editing.id] && (
                <QuotaDialog
                    organizationId={editing.id}
                    quota={quotas[editing.id]}
                    onClose={() => setEditing(null)}
                    onSaved={() => {
                        refreshQuota(String(editing.id));
                        setEditing(null);
                        list.reload();
                    }}
                />
            )}
        </div>
    );
}
