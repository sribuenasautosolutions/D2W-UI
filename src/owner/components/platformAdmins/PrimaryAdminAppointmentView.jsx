import { useCallback, useEffect, useState } from "react";
import { Building2, CheckCircle2, Search, ShieldCheck, UserPlus, X } from "lucide-react";
import toast from "react-hot-toast";
import api from "../../../services/api";

/**
 * Appointment-only Organization Admin view for a Platform Admin whose ACTIVE authorization has
 * appointment delegation (canAppointOrgAdmins). Organizations come only from the backend-resolved
 * Platform Admin scope (GET /platform-admins/me/scope, passed in as `organizations`); the page never
 * discovers organizations through memberships and loads no member, store, role or grant data.
 *
 * Every read and the appointment itself are authorized again by the backend (ACTIVE authorization,
 * delegation, organization scope, active organization, one Primary Admin, member quota).
 */

const MIN_SEARCH_LENGTH = 3;

function apiErrorMessage(error, fallback) {
    const data = error?.response?.data;
    if (typeof data === "string" && data.trim()) return data;
    if (data?.message) return data.message;
    if (data?.reason) return data.reason;
    if (Array.isArray(data?.errors) && data.errors.length) return data.errors[0];
    return fallback;
}

// `embedded` drops the page heading and padding when shown inside the Organizations workspace.
function PrimaryAdminAppointmentView({ organizations = [], embedded = false }) {
    const [selectedOrgId, setSelectedOrgId] = useState(
        organizations.length > 0 ? organizations[0].id : null
    );
    const [overview, setOverview] = useState(null);
    const [overviewLoading, setOverviewLoading] = useState(false);
    const [overviewError, setOverviewError] = useState("");

    const [modalOpen, setModalOpen] = useState(false);
    const [search, setSearch] = useState("");
    const [candidates, setCandidates] = useState([]);
    const [searched, setSearched] = useState(false);
    const [searching, setSearching] = useState(false);
    const [searchError, setSearchError] = useState("");
    const [selectedCandidate, setSelectedCandidate] = useState(null);
    const [saving, setSaving] = useState(false);
    const [submitError, setSubmitError] = useState("");

    // Keep the selection inside the current scope list (scope can change between loads).
    useEffect(() => {
        if (!organizations.some((o) => Number(o.id) === Number(selectedOrgId))) {
            setSelectedOrgId(organizations.length > 0 ? organizations[0].id : null);
        }
    }, [organizations, selectedOrgId]);

    const loadOverview = useCallback(async (orgId) => {
        if (orgId == null) {
            setOverview(null);
            return;
        }
        setOverviewLoading(true);
        setOverviewError("");
        try {
            const res = await api.get(`/access-control/organizations/${orgId}/primary-admin-appointment`);
            setOverview(res.data || null);
        } catch (error) {
            setOverview(null);
            setOverviewError(apiErrorMessage(error, "Unable to load the organization."));
        } finally {
            setOverviewLoading(false);
        }
    }, []);

    useEffect(() => {
        loadOverview(selectedOrgId);
    }, [selectedOrgId, loadOverview]);

    const resetModal = () => {
        setSearch("");
        setCandidates([]);
        setSearched(false);
        setSearchError("");
        setSelectedCandidate(null);
        setSubmitError("");
    };

    const openModal = () => {
        resetModal();
        setModalOpen(true);
    };

    const closeModal = () => {
        if (saving) return;
        setModalOpen(false);
        resetModal();
    };

    const runSearch = async (e) => {
        e?.preventDefault();
        const term = search.trim();
        setSelectedCandidate(null);
        setSubmitError("");
        if (term.length < MIN_SEARCH_LENGTH) {
            setSearchError(`Enter at least ${MIN_SEARCH_LENGTH} characters of a name or email.`);
            setCandidates([]);
            setSearched(false);
            return;
        }
        setSearching(true);
        setSearchError("");
        try {
            const res = await api.get(
                `/access-control/organizations/${selectedOrgId}/primary-admin-appointment/candidates`,
                { params: { search: term } }
            );
            setCandidates(Array.isArray(res.data) ? res.data : []);
            setSearched(true);
        } catch (error) {
            setCandidates([]);
            setSearched(false);
            setSearchError(apiErrorMessage(error, "Unable to search users."));
        } finally {
            setSearching(false);
        }
    };

    const submitAppointment = async (e) => {
        e.preventDefault();
        if (!selectedCandidate || !selectedCandidate.appointable || selectedOrgId == null) return;
        // Explicit identifier contract: an existing ACTIVE membership of this organization is
        // appointed by membership id; a user without a membership here is appointed by user id.
        const url = selectedCandidate.membershipId != null
            ? `/access-control/organizations/${selectedOrgId}/members/${selectedCandidate.membershipId}/primary-admin`
            : `/access-control/organizations/${selectedOrgId}/primary-admin/users/${selectedCandidate.userId}`;
        setSaving(true);
        setSubmitError("");
        try {
            await api.put(url);
            toast.success(`${selectedCandidate.name || "User"} is now the Organization Owner.`);
            setModalOpen(false);
            resetModal();
            await loadOverview(selectedOrgId);
        } catch (error) {
            const message = apiErrorMessage(error, "Unable to assign the Organization Owner.");
            setSubmitError(message);
            toast.error(message);
        } finally {
            setSaving(false);
        }
    };

    if (organizations.length === 0) {
        return (
            <div className="p-6">
                <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
                    No organization is currently within your active Platform Admin scope.
                </div>
            </div>
        );
    }

    return (
        <div className={embedded ? "space-y-5" : "p-6 space-y-5"}>
            {!embedded && <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-xl font-semibold text-slate-900">Organization Owner</h1>
                    <p className="text-sm text-slate-500 mt-1">
                        Appoint the Organization Owner of an organization in your Platform Admin scope.
                    </p>
                </div>
                {organizations.length > 1 && (
                    <div>
                        <label htmlFor="appointmentOrg" className="block text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1.5">
                            Organization
                        </label>
                        <select
                            id="appointmentOrg"
                            value={selectedOrgId ?? ""}
                            onChange={(e) => setSelectedOrgId(Number(e.target.value))}
                            className="min-w-[220px] px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900 bg-white cursor-pointer"
                        >
                            {organizations.map((org) => (
                                <option key={org.id} value={org.id}>{org.name}</option>
                            ))}
                        </select>
                    </div>
                )}
            </div>}

            <section className="rounded-2xl border border-slate-200 bg-white">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
                    <Building2 size={18} className="text-slate-500" />
                    <h2 className="text-base font-semibold text-slate-900">Overview</h2>
                </div>

                {overviewLoading && (
                    <div role="status" className="p-5 text-sm text-slate-500">Loading organization…</div>
                )}

                {!overviewLoading && overviewError && (
                    <div className="m-5 p-3 rounded-lg bg-red-50 border border-red-200/80 text-red-700 text-sm">
                        {overviewError}
                    </div>
                )}

                {!overviewLoading && !overviewError && overview && (
                    <dl className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-5">
                        <div>
                            <dt className="text-[11px] uppercase tracking-wider text-slate-500 font-medium">Organization</dt>
                            <dd className="mt-1 text-sm font-medium text-slate-900">{overview.organizationName}</dd>
                        </div>
                        <div>
                            <dt className="text-[11px] uppercase tracking-wider text-slate-500 font-medium">Status</dt>
                            <dd className="mt-1 text-sm">
                                <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${overview.active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                                    {overview.active ? "Active" : "Inactive"}
                                </span>
                            </dd>
                        </div>
                        <div>
                            <dt className="text-[11px] uppercase tracking-wider text-slate-500 font-medium">Organization Owner</dt>
                            <dd className="mt-1 text-sm text-slate-900">
                                {overview.primaryAdminAssigned ? (
                                    <span className="inline-flex items-center gap-1.5">
                                        <CheckCircle2 size={15} className="text-emerald-600" />
                                        {overview.primaryAdminName || "Assigned"}
                                    </span>
                                ) : (
                                    <span className="text-slate-500">Not assigned</span>
                                )}
                            </dd>
                        </div>
                    </dl>
                )}

                {!overviewLoading && !overviewError && overview && !overview.primaryAdminAssigned && overview.active && (
                    <div className="px-5 pb-5">
                        <button
                            type="button"
                            onClick={openModal}
                            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 transition-colors"
                        >
                            <ShieldCheck size={16} />
                            Assign Organization Owner
                        </button>
                    </div>
                )}
            </section>

            {modalOpen && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl w-full max-w-lg mx-auto" role="dialog" aria-modal="true" aria-labelledby="assignPrimaryAdminTitle">
                        <div className="p-5 border-b border-slate-200 flex items-center justify-between">
                            <h3 id="assignPrimaryAdminTitle" className="text-lg font-semibold text-slate-900">Assign Organization Owner</h3>
                            <button type="button" onClick={closeModal} aria-label="Close" className="w-8 h-8 rounded-lg border-0 bg-transparent hover:bg-slate-100 text-slate-500 hover:text-slate-800 inline-flex items-center justify-center transition-colors cursor-pointer">
                                <X size={16} />
                            </button>
                        </div>

                        <div className="p-5 space-y-4">
                            <form onSubmit={runSearch} className="flex gap-2">
                                <div className="relative flex-1">
                                    <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                    <input
                                        type="search"
                                        value={search}
                                        onChange={(e) => setSearch(e.target.value)}
                                        placeholder="Search by name or email"
                                        aria-label="Search users by name or email"
                                        className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900"
                                    />
                                </div>
                                <button
                                    type="submit"
                                    disabled={searching}
                                    className="px-4 py-2.5 rounded-xl text-sm font-medium border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-50"
                                >
                                    {searching ? "Searching…" : "Search"}
                                </button>
                            </form>

                            {searchError && (
                                <div className="p-3 rounded-lg bg-red-50 border border-red-200/80 text-red-700 text-sm">{searchError}</div>
                            )}

                            {searched && candidates.length === 0 && !searchError && (
                                <p className="text-sm text-slate-500">No eligible users match this search.</p>
                            )}

                            {candidates.length > 0 && (
                                <ul className="max-h-64 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200">
                                    {candidates.map((candidate) => {
                                        const isSelected = selectedCandidate?.userId === candidate.userId;
                                        return (
                                            <li key={candidate.userId}>
                                                <button
                                                    type="button"
                                                    disabled={!candidate.appointable}
                                                    onClick={() => setSelectedCandidate(candidate)}
                                                    aria-pressed={isSelected}
                                                    className={`w-full text-left px-4 py-3 text-sm transition-colors ${isSelected ? "bg-indigo-50" : "bg-white hover:bg-slate-50"} disabled:cursor-not-allowed disabled:hover:bg-white`}
                                                >
                                                    <span className={`block font-medium ${candidate.appointable ? "text-slate-900" : "text-slate-400"}`}>
                                                        {candidate.name || `User #${candidate.userId}`}
                                                    </span>
                                                    <span className={`block ${candidate.appointable ? "text-slate-500" : "text-slate-400"}`}>{candidate.email}</span>
                                                    {candidate.membershipStatus === "ACTIVE" && candidate.appointable && (
                                                        <span className="block mt-0.5 text-xs text-slate-500">Already a member of this organization</span>
                                                    )}
                                                    {!candidate.appointable && candidate.reason && (
                                                        <span className="block mt-0.5 text-xs text-amber-700">{candidate.reason}</span>
                                                    )}
                                                </button>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}

                            {submitError && (
                                <div className="p-3 rounded-lg bg-red-50 border border-red-200/80 text-red-700 text-sm">{submitError}</div>
                            )}

                            <form onSubmit={submitAppointment}>
                                <button
                                    type="submit"
                                    disabled={saving || !selectedCandidate || !selectedCandidate.appointable}
                                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl border border-transparent text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                                >
                                    <UserPlus size={16} />
                                    {saving
                                        ? "Assigning…"
                                        : selectedCandidate
                                        ? `Assign ${selectedCandidate.name || "selected user"} as Organization Owner`
                                        : "Select a user to assign"}
                                </button>
                            </form>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

export default PrimaryAdminAppointmentView;
