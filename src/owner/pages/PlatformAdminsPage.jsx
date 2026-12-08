import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ChevronLeft, ChevronRight, Plus, Search, ShieldCheck, X } from "lucide-react";
import toast from "react-hot-toast";
import {
    authorizePlatformAdmin,
    describePlatformAdminError,
    listEligibleUsers,
    listPlatformAdmins,
} from "../../services/platformAdminService";
import StatusBadge from "../components/platformAdmins/StatusBadge";
import { formatDateTime } from "../components/platformAdmins/formatDateTime";
import { formatRoleName } from "../components/platformAdmins/formatRoleName";

/*
 * P1 §11.2 / §11.3 — Platform Admin authorizations (Platform Owner only; the route is wrapped in
 * PlatformOwnerRoute and the backend enforces Platform Owner-only access on every call).
 */

const PAGE_SIZE = 20;

const STATUS_OPTIONS = [
    { value: "", label: "Active & suspended" },
    { value: "ACTIVE", label: "Active" },
    { value: "SUSPENDED", label: "Suspended" },
    { value: "REVOKED", label: "Revoked" },
    { value: "ALL", label: "All" },
];

function AuthorizeWizard({ onClose, onAuthorized, initialUser = null }) {
    const navigate = useNavigate();
    const [search, setSearch] = useState(initialUser?.email || "");
    const [page, setPage] = useState(0);
    const [result, setResult] = useState(null);
    const [loading, setLoading] = useState(false);
    const [loadError, setLoadError] = useState("");
    const [selected, setSelected] = useState(initialUser);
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
        const timer = setTimeout(load, 250);
        return () => clearTimeout(timer);
    }, [load]);

    const submit = async () => {
        if (!selected || submitting) return;
        setSubmitting(true);
        setSubmitError("");
        try {
            const detail = await authorizePlatformAdmin(selected.userId, canAppoint);
            toast.success("Platform Admin authorized. Next: assign SYSTEM roles and scopes.");
            onAuthorized();
            navigate(`/owner/platform-admins/${detail.summary.id}?setup=1`);
        } catch (error) {
            setSubmitError(describePlatformAdminError(error).message);
        } finally {
            setSubmitting(false);
        }
    };

    const users = result?.content || [];

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-labelledby="authorize-title">
            <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] flex flex-col">
                <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
                    <h2 id="authorize-title" className="text-base font-semibold text-slate-900">Authorize Platform Admin</h2>
                    <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600" aria-label="Close">
                        <X size={18} />
                    </button>
                </div>

                <div className="px-5 py-4 overflow-y-auto space-y-4">
                    <div>
                        <p className="text-xs font-semibold text-slate-500 mb-2">Step 1 — Select an eligible user</p>
                        <div className="relative">
                            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => { setSearch(e.target.value); setPage(0); }}
                                placeholder="Search by name or email..."
                                className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-indigo-500"
                            />
                        </div>
                        <div className="mt-2 border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-64 overflow-y-auto">
                            {loading && <div role="status" className="p-3 text-xs text-slate-500">Loading eligible users…</div>}
                            {!loading && loadError && (
                                <div className="p-3 text-xs text-red-600 flex items-center justify-between">
                                    <span>{loadError}</span>
                                    <button type="button" className="underline" onClick={load}>Retry</button>
                                </div>
                            )}
                            {!loading && !loadError && users.length === 0 && (
                                <div className="p-3 text-xs text-slate-500">No eligible users found.</div>
                            )}
                            {!loading && !loadError && users.map((u) => (
                                <label key={u.userId} className={`flex items-center gap-3 p-3 cursor-pointer text-xs ${selected?.userId === u.userId ? "bg-indigo-50" : "hover:bg-slate-50"}`}>
                                    <input type="radio" name="eligible-user" checked={selected?.userId === u.userId} onChange={() => setSelected(u)} />
                                    <span className="font-medium text-slate-900">{u.name || "—"}</span>
                                    <span className="text-slate-500">{u.email}</span>
                                </label>
                            ))}
                        </div>
                        {result && result.totalPages > 1 && (
                            <div className="flex items-center justify-end gap-2 mt-2 text-xs text-slate-600">
                                <button type="button" disabled={page === 0 || loading} onClick={() => setPage((p) => p - 1)} className="disabled:opacity-40" aria-label="Previous page"><ChevronLeft size={16} /></button>
                                <span>Page {result.number + 1} of {result.totalPages}</span>
                                <button type="button" disabled={page + 1 >= result.totalPages || loading} onClick={() => setPage((p) => p + 1)} className="disabled:opacity-40" aria-label="Next page"><ChevronRight size={16} /></button>
                            </div>
                        )}
                    </div>

                    <div>
                        <p className="text-xs font-semibold text-slate-500 mb-2">Step 2 — Authorize</p>
                        <label className="flex items-start gap-2 text-xs text-slate-700">
                            <input type="checkbox" checked={canAppoint} onChange={(e) => setCanAppoint(e.target.checked)} className="mt-0.5" />
                            <span>
                                Allow this Platform Admin to appoint Organization Admins
                                <span className="block text-slate-500">Only within organizations they are scoped to. Off by default.</span>
                            </span>
                        </label>
                    </div>

                    <p className="text-xs text-slate-500">
                        After authorizing, you continue on the detail page to assign SYSTEM roles and scopes. Each step is saved separately.
                    </p>

                    {submitError && <p className="text-xs text-red-600" role="alert">{submitError}</p>}
                </div>

                <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-200">
                    <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-medium rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50">Cancel</button>
                    <button
                        type="button"
                        onClick={submit}
                        disabled={!selected || submitting}
                        className="px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                        {submitting ? "Authorizing…" : "Authorize"}
                    </button>
                </div>
            </div>
        </div>
    );
}

function PlatformAdminsPage() {
    const location = useLocation();
    const navigate = useNavigate();
    // Arriving from user creation (PlatformUsersPage): open the authorize step for that user.
    const [initialUser] = useState(() => location.state?.authorizeUser || null);
    const [search, setSearch] = useState("");
    const [status, setStatus] = useState("");
    const [page, setPage] = useState(0);
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [wizardOpen, setWizardOpen] = useState(Boolean(initialUser));

    useEffect(() => {
        // Drop the navigation state so a refresh does not reopen the wizard.
        if (location.state?.authorizeUser) {
            navigate(location.pathname, { replace: true, state: null });
        }
    }, [location.pathname, location.state, navigate]);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            setData(await listPlatformAdmins({ search, status, page, size: PAGE_SIZE }));
        } catch (err) {
            const described = describePlatformAdminError(err);
            setError(described);
            if (described.kind === "network" || described.kind === "server") {
                toast.error(described.message);
            }
        } finally {
            setLoading(false);
        }
    }, [search, status, page]);

    useEffect(() => {
        const timer = setTimeout(load, 250);
        return () => clearTimeout(timer);
    }, [load]);

    const rows = data?.content || [];
    const filtersActive = search.trim() !== "" || status !== "";
    const clearFilters = () => { setSearch(""); setStatus(""); setPage(0); };

    return (
        <div className="w-full max-w-[1580px] mx-auto px-4 sm:px-6 py-6 font-sans text-slate-800 antialiased bg-white min-h-screen">
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
                <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block mb-0.5">Platform Owner</span>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900">Platform Admins</h1>
                    <p className="text-xs text-slate-500 mt-1">Authorizations, SYSTEM roles and organization/store scopes of Platform Admins.</p>
                </div>
                <button type="button" className="create-role-btn" onClick={() => setWizardOpen(true)}>
                    <Plus size={15} /> Authorize Platform Admin
                </button>
            </header>

            <section className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
                <div className="p-4 sm:px-6 sm:py-3.5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-center gap-2.5">
                        <h2 className="text-base font-semibold text-slate-900 tracking-tight">Authorizations</h2>
                        {data && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200/70">
                                {data.totalElements}
                            </span>
                        )}
                    </div>
                    <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
                        <div className="relative w-full sm:w-80">
                            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => { setSearch(e.target.value); setPage(0); }}
                                placeholder="Search by name or email..."
                                className="w-full pl-9 pr-3.5 py-2 bg-white border border-slate-200 hover:border-slate-300 rounded-xl text-xs focus:outline-none focus:border-indigo-500"
                            />
                        </div>
                        <select
                            aria-label="Filter by status"
                            value={status}
                            onChange={(e) => { setStatus(e.target.value); setPage(0); }}
                            className="bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-700 px-3 py-2 focus:outline-none focus:border-indigo-500"
                        >
                            {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </select>
                    </div>
                </div>

                {loading && !data && <div role="status" className="p-8 text-center text-sm text-slate-500">Loading Platform Admins…</div>}

                {error && (
                    <div className="p-6 text-sm text-red-600 flex items-center gap-3" role="alert">
                        <span>{error.message}</span>
                        <button type="button" className="underline text-xs" onClick={load}>Retry</button>
                    </div>
                )}

                {!error && data && rows.length === 0 && (
                    <div className="p-10 text-center">
                        {filtersActive ? (
                            <>
                                <p className="text-sm text-slate-600 mb-3">No matches.</p>
                                <button type="button" className="text-xs underline text-indigo-600" onClick={clearFilters}>Clear filters</button>
                            </>
                        ) : (
                            <>
                                <ShieldCheck size={28} className="mx-auto text-slate-300 mb-2" />
                                <p className="text-sm text-slate-600 mb-3">No Platform Admins yet.</p>
                                <button type="button" className="create-role-btn" onClick={() => setWizardOpen(true)}>
                                    <Plus size={15} /> Authorize Platform Admin
                                </button>
                            </>
                        )}
                    </div>
                )}

                {!error && rows.length > 0 && (
                    <div className={`overflow-x-auto ${loading ? "opacity-60" : ""}`} aria-busy={loading}>
                        <table className="w-full text-left border-collapse text-xs">
                            <thead>
                                <tr className="border-b-2 border-slate-200 text-black font-bold uppercase tracking-wider">
                                    <th className="py-3 px-5">User</th>
                                    <th className="py-3 px-4">Status</th>
                                    <th className="py-3 px-4">Granted</th>
                                    <th className="py-3 px-4">Last status change</th>
                                    <th className="py-3 px-4">SYSTEM roles</th>
                                    <th className="py-3 px-4">Scopes</th>
                                    <th className="py-3 px-4">Appoints org admins</th>
                                    <th className="py-3 px-4"><span className="sr-only">Actions</span></th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map((row) => (
                                    <tr key={row.id} className="border-b border-slate-100 hover:bg-slate-50/60 align-top">
                                        <td className="py-3 px-5">
                                            <div className="font-semibold text-slate-900">{row.user?.name || "—"}</div>
                                            <div className="text-slate-500">{row.user?.email}</div>
                                        </td>
                                        <td className="py-3 px-4"><StatusBadge status={row.status} /></td>
                                        <td className="py-3 px-4">
                                            <div>{row.grantedBy?.name || "—"}</div>
                                            <div className="text-slate-500">{formatDateTime(row.grantedAt)}</div>
                                        </td>
                                        <td className="py-3 px-4">
                                            {row.lastStatusChange ? (
                                                <>
                                                    <div>{row.lastStatusChange} by {row.lastStatusChangeBy?.name || "—"}</div>
                                                    <div className="text-slate-500">{formatDateTime(row.lastStatusChangeAt)}</div>
                                                </>
                                            ) : "—"}
                                        </td>
                                        <td className="py-3 px-4">
                                            {row.systemRoles?.length ? row.systemRoles.map((r) => formatRoleName(r.name)).join(", ") : <span className="text-slate-400">None</span>}
                                        </td>
                                        <td className="py-3 px-4">
                                            {row.organizationScopeCount} org · {row.storeScopeCount} store
                                        </td>
                                        <td className="py-3 px-4">{row.canAppointOrgAdmins === true ? "Yes" : "No"}</td>
                                        <td className="py-3 px-4 text-right">
                                            <Link to={`/owner/platform-admins/${row.id}`} className="text-indigo-600 font-semibold hover:underline">
                                                View
                                            </Link>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                {data && data.totalPages > 1 && (
                    <div className="flex items-center justify-between px-5 py-3 border-t border-slate-200 text-xs text-slate-600">
                        <span>
                            Page {data.number + 1} of {data.totalPages} · {data.totalElements} total
                        </span>
                        <div className="flex items-center gap-2">
                            <button type="button" disabled={page === 0 || loading} onClick={() => setPage((p) => p - 1)} className="p-1 rounded border border-slate-200 disabled:opacity-40" aria-label="Previous page">
                                <ChevronLeft size={16} />
                            </button>
                            <button type="button" disabled={page + 1 >= data.totalPages || loading} onClick={() => setPage((p) => p + 1)} className="p-1 rounded border border-slate-200 disabled:opacity-40" aria-label="Next page">
                                <ChevronRight size={16} />
                            </button>
                        </div>
                    </div>
                )}
            </section>

            {wizardOpen && (
                <AuthorizeWizard
                    initialUser={initialUser}
                    onClose={() => setWizardOpen(false)}
                    onAuthorized={load}
                />
            )}
        </div>
    );
}

export default PlatformAdminsPage;
