import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Plus } from "lucide-react";
import toast from "react-hot-toast";
import {
    authorizePlatformAdmin,
    describePlatformAdminError,
    listEligibleUsers,
    listPlatformAdmins,
} from "../../services/platformAdminService";
import { createUser, extractFieldErrors } from "../../services/userManagementService";
import { count } from "../../utils/count";
import PlatformTeamTabs from "../components/platformAdmins/PlatformTeamTabs";
import StatusBadge from "../components/platformAdmins/StatusBadge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import Dialog from "../../components/ui/Dialog";
import FilterBar from "../../components/ui/FilterBar";
import FormField from "../../components/ui/FormField";
import PageHeader from "../../components/ui/PageHeader";
import { EmptyState } from "../../components/ui/StateViews";
import { formatDateTime } from "../components/platformAdmins/formatDateTime";
import { formatRoleName } from "../components/platformAdmins/formatRoleName";
import { buildUserCreatePayload, validateUserProfileForm } from "../components/users/userFormHelpers";
import "../components/organizations/organizations.css";

/*
 * Platform team: Platform Admin authorizations (Platform Owner only; the route is wrapped in
 * PlatformOwnerRoute and the backend enforces Platform Owner-only access on every call).
 * A Platform Admin with no organization scope sees no customer data.
 */

const PAGE_SIZE = 20;

const STATUS_OPTIONS = [
    { value: "", label: "Active and suspended" },
    { value: "ACTIVE", label: "Active" },
    { value: "SUSPENDED", label: "Suspended" },
    { value: "REVOKED", label: "Revoked" },
    { value: "ALL", label: "All" },
];

const EMPTY_PERSON = { name: "", email: "", phone: "", password: "" };

/**
 * "Add platform admin": pick an existing account or create one (POST /users with no store and no
 * role, as the old Platform Users page did), then authorize it. Scopes and roles follow on the
 * person's page, so nobody gets customer data until a scope is given.
 */
function AddPlatformAdminDialog({ onClose, onAuthorized, initialUser = null }) {
    const navigate = useNavigate();
    const [mode, setMode] = useState("existing");
    const [search, setSearch] = useState(initialUser?.email || "");
    const [page, setPage] = useState(0);
    const [result, setResult] = useState(null);
    const [loading, setLoading] = useState(false);
    const [loadError, setLoadError] = useState("");
    const [selected, setSelected] = useState(initialUser);
    const [person, setPerson] = useState(EMPTY_PERSON);
    const [personErrors, setPersonErrors] = useState({});
    const [canAppoint, setCanAppoint] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState("");

    const load = useCallback(async () => {
        setLoading(true);
        setLoadError("");
        try {
            setResult(await listEligibleUsers({ search, page, size: 10 }));
        } catch (error) {
            setLoadError(describePlatformAdminError(error).message);
        } finally {
            setLoading(false);
        }
    }, [search, page]);

    useEffect(() => {
        if (mode !== "existing") return undefined;
        const timer = setTimeout(load, 300);
        return () => clearTimeout(timer);
    }, [load, mode]);

    const authorize = async (userId) => {
        const detail = await authorizePlatformAdmin(userId, canAppoint);
        toast.success("Platform admin added. Next: give roles and scopes.");
        onAuthorized();
        navigate(`/owner/platform-team/${detail.summary.id}?setup=1`);
    };

    const submit = async () => {
        if (submitting) return;
        setSubmitError("");
        if (mode === "new") {
            const found = validateUserProfileForm(person, { requirePassword: true });
            setPersonErrors(found);
            if (Object.keys(found).length) return;
        } else if (!selected) {
            setSubmitError("Choose a person.");
            return;
        }
        setSubmitting(true);
        try {
            if (mode === "new") {
                let created;
                try {
                    created = await createUser(buildUserCreatePayload(person, { roleId: null, storeId: null }));
                } catch (error) {
                    setPersonErrors(extractFieldErrors(error));
                    throw error;
                }
                try {
                    await authorize(created.id);
                } catch (error) {
                    // The account exists now; it can be picked from "Existing account" and authorized again.
                    setMode("existing");
                    setSearch(created.email || person.email);
                    throw error;
                }
            } else {
                await authorize(selected.userId);
            }
        } catch (error) {
            setSubmitError(describePlatformAdminError(error).message);
        } finally {
            setSubmitting(false);
        }
    };

    const users = result?.content || [];
    const set = (key) => (event) => setPerson((p) => ({ ...p, [key]: event.target.value }));

    return (
        <Dialog
            title="Add platform admin"
            wide
            full
            onClose={submitting ? undefined : onClose}
            footer={
                <>
                    <Button variant="secondary" onClick={onClose} disabled={submitting}>Cancel</Button>
                    <Button onClick={submit} loading={submitting} loadingText="Adding…">Add platform admin</Button>
                </>
            }
        >
            <div className="ui-tabs ui-tabs--page" role="tablist" aria-label="Account">
                <button type="button" role="tab" aria-selected={mode === "existing"} onClick={() => setMode("existing")}>Existing account</button>
                <button type="button" role="tab" aria-selected={mode === "new"} onClick={() => setMode("new")}>New account</button>
            </div>

            {mode === "existing" ? (
                <div className="org-stack">
                    <FormField
                        label="Search by name or email"
                        type="search"
                        value={search}
                        onChange={(e) => {
                            setSearch(e.target.value);
                            setPage(0);
                        }}
                    />
                    {loading && <p className="org-muted" role="status">Loading people…</p>}
                    {!loading && loadError && (
                        <p className="org-error" role="alert">
                            {loadError} <Button small variant="secondary" onClick={load}>Try again</Button>
                        </p>
                    )}
                    {!loading && !loadError && users.length === 0 && <p className="org-muted">No eligible account found. Use "New account".</p>}
                    {!loading && !loadError && users.length > 0 && (
                        <ul className="org-list">
                            {users.map((u) => (
                                <li key={u.userId}>
                                    <label className="ui-check">
                                        <input type="radio" name="eligible-user" checked={selected?.userId === u.userId} onChange={() => setSelected(u)} />
                                        <span>
                                            {u.name || "—"} <span className="org-muted">{u.email}</span>
                                        </span>
                                    </label>
                                </li>
                            ))}
                        </ul>
                    )}
                    {result && result.totalPages > 1 && (
                        <span className="org-actions">
                            <Button small variant="secondary" disabled={page === 0 || loading} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                            <span className="org-muted ui-num">Page {result.number + 1} of {result.totalPages}</span>
                            <Button small variant="secondary" disabled={page + 1 >= result.totalPages || loading} onClick={() => setPage((p) => p + 1)}>Next</Button>
                        </span>
                    )}
                </div>
            ) : (
                <div className="org-form org-form--two">
                    <FormField label="Full name" value={person.name} onChange={set("name")} error={personErrors.name} />
                    <FormField label="Email" type="email" value={person.email} onChange={set("email")} error={personErrors.email} />
                    <FormField label="Phone (10 digits)" inputMode="numeric" value={person.phone} onChange={set("phone")} error={personErrors.phone} />
                    <FormField label="Temporary password" type="password" autoComplete="new-password" value={person.password} onChange={set("password")} error={personErrors.password} />
                </div>
            )}

            <label className="ui-check">
                <input type="checkbox" checked={canAppoint} onChange={(e) => setCanAppoint(e.target.checked)} />
                Allow this person to appoint Organization Admins (only inside organizations you give them)
            </label>
            <p className="org-muted">Without a scope, a platform admin sees no customer data. You give roles and scopes on the next page.</p>
            {submitError && <p className="org-error" role="alert">{submitError}</p>}
        </Dialog>
    );
}

function PlatformAdminsPage() {
    const location = useLocation();
    const navigate = useNavigate();
    // Arriving with a user to authorize (old Platform Users flow): open the dialog for that user.
    const [initialUser] = useState(() => location.state?.authorizeUser || null);
    const [search, setSearch] = useState("");
    const [status, setStatus] = useState("");
    const [page, setPage] = useState(0);
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [dialogOpen, setDialogOpen] = useState(Boolean(initialUser));

    useEffect(() => {
        // Drop the navigation state so a refresh does not reopen the dialog.
        if (location.state?.authorizeUser) navigate(location.pathname, { replace: true, state: null });
    }, [location.pathname, location.state, navigate]);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            setData(await listPlatformAdmins({ search, status, page, size: PAGE_SIZE }));
        } catch (err) {
            setError(describePlatformAdminError(err));
        } finally {
            setLoading(false);
        }
    }, [search, status, page]);

    useEffect(() => {
        const timer = setTimeout(load, 300);
        return () => clearTimeout(timer);
    }, [load]);

    const rows = data?.content || [];
    const filtersActive = search.trim() !== "" || status !== "";
    const clearFilters = () => {
        setSearch("");
        setStatus("");
        setPage(0);
    };
    const pathOf = (row) => `/owner/platform-team/${row.id}`;

    const columns = [
        {
            key: "user",
            header: "Person",
            render: (row) => (
                <>
                    <Link to={pathOf(row)} onClick={(e) => e.stopPropagation()}>{row.user?.name || "—"}</Link>
                    <span className="ui-table__sub">{row.user?.email}</span>
                </>
            ),
        },
        { key: "status", header: "Status", render: (row) => <StatusBadge status={row.status} /> },
        {
            key: "roles",
            header: "Platform roles",
            render: (row) => (row.systemRoles?.length ? row.systemRoles.map((r) => formatRoleName(r.name)).join(", ") : <span className="org-muted">None</span>),
        },
        {
            key: "scopes",
            header: "Scope",
            render: (row) =>
                row.organizationScopeCount || row.storeScopeCount ? (
                    <span className="ui-num">
                        {count(row.organizationScopeCount, "organization")} · {count(row.storeScopeCount, "store")}
                    </span>
                ) : (
                    <span className="org-attention">No scope: no customer data</span>
                ),
        },
        { key: "appoint", header: "Appoints admins", render: (row) => (row.canAppointOrgAdmins === true ? "Yes" : "No") },
        {
            key: "granted",
            header: "Added",
            render: (row) => (
                <>
                    {formatDateTime(row.grantedAt)}
                    <span className="ui-table__sub">by {row.grantedBy?.name || "—"}</span>
                </>
            ),
        },
    ];

    const footer = data && data.totalPages > 1 && (
        <>
            <span className="ui-num">
                Page {data.number + 1} of {data.totalPages} · {count(data.totalElements, "person", "people")}
            </span>
            <span className="org-actions">
                <Button small variant="secondary" disabled={page === 0 || loading} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                <Button small variant="secondary" disabled={page + 1 >= data.totalPages || loading} onClick={() => setPage((p) => p + 1)}>Next</Button>
            </span>
        </>
    );

    return (
        <div className="ui-page">
            <PageHeader
                title="Platform team"
                subtitle="People who help run the platform, and the organizations and stores they cover"
                actions={
                    <Button onClick={() => setDialogOpen(true)}>
                        <Plus size={16} aria-hidden="true" /> Add platform admin
                    </Button>
                }
            />
            <PlatformTeamTabs />

            <FilterBar
                search={{
                    value: search,
                    onChange: (value) => {
                        setSearch(value);
                        setPage(0);
                    },
                    placeholder: "Search by name or email",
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
                        options: STATUS_OPTIONS,
                    },
                ]}
                onReset={clearFilters}
                canReset={filtersActive}
            />

            {!loading && !error && data && rows.length === 0 && !filtersActive ? (
                <EmptyState title="Nobody is on the platform team yet" message="Add a platform admin, then give them a scope.">
                    <Button onClick={() => setDialogOpen(true)}>Add platform admin</Button>
                </EmptyState>
            ) : (
                <DataTable
                    label="Platform team"
                    columns={columns}
                    rows={rows}
                    loading={loading}
                    keepRows
                    error={error?.message || ""}
                    onRetry={load}
                    emptyMessage="No one matches these filters."
                    onRowClick={(row) => navigate(pathOf(row))}
                    footer={footer}
                />
            )}

            {dialogOpen && <AddPlatformAdminDialog initialUser={initialUser} onClose={() => setDialogOpen(false)} onAuthorized={load} />}
        </div>
    );
}

export default PlatformAdminsPage;
