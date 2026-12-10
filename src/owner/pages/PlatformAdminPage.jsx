import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, Search, Trash2, X, Eye, Building2 } from "lucide-react";
import { useAuth } from "../../auth/AuthContext";
import api from "../../services/api";
import toast from "react-hot-toast";
import useConfirm from "../../components/ui/useConfirm";

const emptyOrg = { name: "" };

function PlatformAdminPage() {
    const [confirm, confirmDialog] = useConfirm();
    const { user: currentUser, hasPermission } = useAuth();
    const isPlatformOwner = currentUser?.platformOwner === true;

    const [organizations, setOrganizations] = useState([]);
    const [selectedId, setSelectedId] = useState(null);
    const [detailsDrawerOpen, setDetailsDrawerOpen] = useState(false);
    const [form, setForm] = useState(emptyOrg);
    const [editForm, setEditForm] = useState(null);
    const [editOrg, setEditOrg] = useState(null);

    const [search, setSearch] = useState("");
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(5);
    const [totalElements, setTotalElements] = useState(0);
    const [totalPages, setTotalPages] = useState(1);
    const [statusFilter, setStatusFilter] = useState("ALL");

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    const [createOpen, setCreateOpen] = useState(false);
    const [createError, setCreateError] = useState("");
    const [createFieldErrors, setCreateFieldErrors] = useState({});

    const [editError, setEditError] = useState("");
    const [editFieldErrors, setEditFieldErrors] = useState({});

    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    // Check permissions - Platform Owner or Platform Super Admin with STORES.VIEW
    const canView = isPlatformOwner && hasPermission?.("STORES.VIEW");
    const canCreate = isPlatformOwner && hasPermission?.("STORES.UPDATE");
    const canUpdate = isPlatformOwner && hasPermission?.("STORES.UPDATE");
    const canDelete = isPlatformOwner && hasPermission?.("STORES.UPDATE");

    // Action menu state
    const [actionMenuOrgId, setActionMenuOrgId] = useState(null);

    // Close 3-dots menu on window click
    useEffect(() => {
        const handleOutsideClick = () => setActionMenuOrgId(null);
        window.addEventListener("click", handleOutsideClick);
        return () => window.removeEventListener("click", handleOutsideClick);
    }, []);

    const loadOrganizations = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            const response = await api.get("/access-control/organizations");
            const data = Array.isArray(response.data) ? response.data : [];
            setOrganizations(data);
            setTotalElements(data.length);
            setTotalPages(Math.max(1, Math.ceil(data.length / pageSize)));
        } catch (requestError) {
            const msg = requestError.response?.data?.message || "Unable to load organizations";
            setError(msg);
            toast.error(msg);
        } finally {
            setLoading(false);
        }
    }, [pageSize]);

    useEffect(() => {
        if (canView) {
            loadOrganizations();
        }
    }, [loadOrganizations, canView]);

    const filteredOrganizations = useMemo(() => {
        const query = search.trim().toLowerCase();
        return organizations.filter((org) => {
            const matchesSearch = !query || (org.name?.toLowerCase().includes(query));
            const matchesStatus = statusFilter === "ALL" || (statusFilter === "ACTIVE" ? org.isActive : !org.isActive);
            return matchesSearch && matchesStatus;
        });
    }, [organizations, search, statusFilter]);

    const totalFiltered = filteredOrganizations.length;
    const totalPagesFiltered = Math.max(1, Math.ceil(totalFiltered / pageSize));
    const currentPage = Math.min(page, totalPagesFiltered);
    const visibleOrganizations = filteredOrganizations.slice(
        (currentPage - 1) * pageSize,
        currentPage * pageSize
    );

    const selectedOrg = organizations.find((o) => o.id === selectedId) || null;

    const openDetails = (org) => {
        setSelectedId(org.id);
        setDetailsDrawerOpen(true);
    };

    const openCreate = () => {
        setForm(emptyOrg);
        setCreateError("");
        setCreateFieldErrors({});
        setSuccess("");
        setCreateOpen(true);
    };

    const closeCreate = () => {
        if (saving) return;
        setCreateOpen(false);
        setCreateError("");
        setCreateFieldErrors({});
    };

    const saveOrganization = async (event) => {
        event.preventDefault();
        setCreateError("");
        setCreateFieldErrors({});
        setSuccess("");

        const payload = { name: form.name.trim() };

        setSaving(true);
        try {
            await api.post("/access-control/organizations", payload);
            setForm(emptyOrg);
            setCreateOpen(false);
            toast.success("Organization created successfully");
            await loadOrganizations();
        } catch (requestError) {
            setCreateFieldErrors(requestError.response?.data?.fieldErrors || {});
            const msg = requestError.response?.data?.message || "Unable to create organization";
            setCreateError(msg);
            toast.error(msg);
        } finally {
            setSaving(false);
        }
    };

    const openEdit = (org) => {
        setEditOrg(org);
        setEditForm({ name: org.name || "" });
        setEditError("");
        setEditFieldErrors({});
    };

    const closeEdit = () => {
        if (saving) return;
        setEditOrg(null);
        setEditForm(null);
        setEditError("");
        setEditFieldErrors({});
    };

    const saveEdit = async (event) => {
        event.preventDefault();
        if (!editOrg || !editForm) return;
        setEditError("");
        setEditFieldErrors({});

        const payload = { name: editForm.name.trim() };
        setSaving(true);
        try {
            await api.put(`/access-control/organizations/${editOrg.id}`, payload);
            setEditOrg(null);
            setEditForm(null);
            toast.success("Organization updated successfully");
            await loadOrganizations();
        } catch (requestError) {
            setEditFieldErrors(requestError.response?.data?.fieldErrors || {});
            const msg = requestError.response?.data?.message || "Unable to update organization";
            setEditError(msg);
            toast.error(msg);
        } finally {
            setSaving(false);
        }
    };

    const deleteOrganization = async (org) => {
        const confirmed = await confirm({
            title: "Delete Organization permanently",
            message: `Delete organization "${org.name}"? This action cannot be undone.`,
            confirmLabel: "Delete Organization",
            danger: true,
            requireText: org.name,
        });
        if (!confirmed) return;
        try {
            await api.delete(`/access-control/organizations/${org.id}`);
            toast.success("Organization deleted");
            await loadOrganizations();
        } catch (requestError) {
            toast.error(requestError.response?.data?.message || "Unable to delete organization");
        }
    };


    return (
        <div className="w-full max-w-[1580px] mx-auto px-4 sm:px-6 py-6 font-sans text-slate-800 antialiased bg-white min-h-screen">
            {/* HEADER */}
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
                <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block mb-0.5">
                        Platform Administration
                    </span>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                        Organizations
                    </h1>
                </div>

                {canCreate && (
                    <div className="shrink-0">
                        <button type="button" className="create-role-btn" onClick={openCreate}>
                            <Plus size={16} />
                            <span>Add Organization</span>
                        </button>
                    </div>
                )}
            </header>

            {/* FEEDBACK BANNER */}
            {(error || success) && !createOpen && !editOrg && (
                <div className={`mb-4 px-4 py-3 rounded-xl border text-sm font-medium flex items-center justify-between ${
                    error ? "bg-rose-50 text-rose-800 border-rose-200" : "bg-emerald-50 text-emerald-800 border-emerald-200"
                }`}>
                    <span>{error || success}</span>
                    <button type="button" onClick={() => { setError(""); setSuccess(""); }} className="text-slate-400 hover:text-slate-600 ml-3">
                        <X size={16} />
                    </button>
                </div>
            )}

            {/* MAIN SECTION */}
            <section className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
                {/* TOOLBAR */}
                <div className="p-4 sm:px-6 sm:py-3.5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white">
                    <div className="flex items-center gap-2.5">
                        <h2 className="text-base font-semibold text-slate-900 tracking-tight">All Organizations</h2>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200/70">
                            {filteredOrganizations.length} of {organizations.length} organizations
                        </span>
                    </div>

                    <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
                        <div className="relative w-full sm:w-80">
                            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                            <input type="text" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search by name..." className="w-full pl-9 pr-3.5 py-2 bg-white border border-slate-200 hover:border-slate-300 rounded-xl text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 transition-colors shadow-2xs" />
                        </div>
                        <select aria-label="Filter by status" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl text-xs font-medium text-slate-700 px-3 py-2 focus:outline-none focus:border-indigo-500 transition-colors cursor-pointer shadow-2xs">
                            <option value="ALL">All status</option>
                            <option value="ACTIVE">Active</option>
                            <option value="INACTIVE">Inactive</option>
                        </select>
                    </div>
                </div>

                {/* TABLE */}
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="border-b-2 border-slate-200 bg-white text-black text-xs font-bold uppercase tracking-wider">
                                <th className="py-3 px-5 sm:px-6 text-black border-r border-slate-200/80">Organization & Status</th>
                                <th className="py-3 px-4 text-black border-r border-slate-200/80">ID</th>
                                <th className="py-3 px-5 sm:px-6 text-black text-right">Action</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/70 text-sm">
                            {loading ? (
                                <tr><td colSpan={3} className="py-12 text-center text-slate-400 text-sm font-medium"><div className="flex items-center justify-center gap-2"><svg className="animate-spin h-5 w-5 text-indigo-600" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"/></svg><span>Loading organizations...</span></div></td></tr>
                            ) : visibleOrganizations.length === 0 ? (
                                <tr><td colSpan={3} className="py-12 text-center text-slate-400 text-sm font-medium">No organizations found matching your criteria.</td></tr>
                            ) : (
                                visibleOrganizations.map((org) => {
                                    const isSelected = selectedId === org.id && detailsDrawerOpen;
                                    const isMenuOpen = actionMenuOrgId === org.id;
                                    return (
                                        <tr key={org.id} onClick={() => openDetails(org)} className={`transition-colors cursor-pointer group ${isSelected ? "bg-slate-50" : "hover:bg-slate-50/80"}`}>
                                            <td className="py-3.5 px-5 sm:px-6 border-r border-slate-200/60">
                                                <div className="flex items-center gap-3">
                                                    <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-blue-600 text-white font-bold text-xs flex items-center justify-center shrink-0 tracking-wide"><Building2 size={16} /></div>
                                                    <div className="min-w-0">
                                                        <div className="font-semibold text-slate-900 text-sm">{org.name}</div>
                                                        <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                                                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${org.isActive ? "bg-emerald-50 text-emerald-700 border border-emerald-200/80" : "bg-slate-100 text-slate-600 border border-slate-200/80"}`}>
                                                                <span className={`w-1.5 h-1.5 rounded-full ${org.isActive ? "bg-emerald-500" : "bg-slate-400"}`} />
                                                                {org.isActive ? "Active" : "Inactive"}
                                                            </span>
                                                        </div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="py-3.5 px-4 border-r border-slate-200/60">
                                                <span className="font-mono text-xs font-medium text-slate-600 bg-slate-50 px-2 py-0.5 rounded border border-slate-200/70 tracking-tight">{org.id}</span>
                                            </td>
                                            <td className="py-3.5 px-4 sm:px-6 text-right relative" onClick={(e) => e.stopPropagation()}>
                                                <button type="button" title="Organization options" onClick={(e) => { e.stopPropagation(); setActionMenuOrgId((prev) => prev === org.id ? null : org.id); }} className="w-8 h-8 rounded-lg border-0 bg-transparent hover:bg-slate-100 text-slate-500 hover:text-slate-800 inline-flex items-center justify-center transition-colors cursor-pointer"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="1"/></svg></button>
                                                {isMenuOpen && (
                                                    <div className="user-action-menu absolute right-4 top-11 z-30 text-left animate-in fade-in zoom-in-95 duration-150" onClick={(e) => e.stopPropagation()}>
                                                        <button type="button" onClick={() => { setActionMenuOrgId(null); openDetails(org); }} className="user-action-item text-slate-700"><Eye size={15} className="text-slate-400" /><span>View Details</span></button>
                                                        {canUpdate && <button type="button" onClick={() => { setActionMenuOrgId(null); openEdit(org); }} className="user-action-item text-blue-600 hover:text-blue-700"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg><span>Edit Organization</span></button>}
                                                        {canDelete && <button type="button" onClick={() => { setActionMenuOrgId(null); deleteOrganization(org); }} className="user-action-item text-rose-600 hover:text-rose-700"><Trash2 size={15} /><span>Delete Organization</span></button>}
                                                    </div>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>

                {/* PAGINATION */}
                <div className="p-4 sm:px-6 border-t border-slate-200 bg-white flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
                    <div>{totalFiltered ? `${(currentPage - 1) * pageSize + 1}-${Math.min(currentPage * pageSize, totalFiltered)} of ${totalFiltered} organizations` : "0 organizations"}</div>
                    <div className="flex items-center gap-3">
                        <select aria-label="Rows per page" value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }} className="bg-white border border-slate-200 hover:border-slate-300 rounded-lg px-2.5 py-1 text-xs text-slate-700 focus:outline-none focus:border-indigo-500 cursor-pointer shadow-2xs">
                            <option value={5}>5 / page</option><option value={10}>10 / page</option><option value={20}>20 / page</option><option value={50}>50 / page</option>
                        </select>
                        <div className="flex items-center gap-1">
                            <button type="button" disabled={currentPage === 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center text-slate-600 transition-colors cursor-pointer"><ChevronLeft size={14} /></button>
                            <span className="px-2 font-semibold text-slate-800">{currentPage}</span>
                            <button type="button" disabled={currentPage === totalPagesFiltered} onClick={() => setPage((p) => Math.min(totalPagesFiltered, p + 1))} className="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center text-slate-600 transition-colors cursor-pointer"><ChevronRight size={14} /></button>
                        </div>
                    </div>
                </div>
            </section>

            {/* DETAILS DRAWER */}
            {detailsDrawerOpen && selectedOrg && (
                <div role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setDetailsDrawerOpen(false); }} className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs transition-opacity duration-300">
                    <div role="dialog" aria-modal="true" className="w-full max-w-xl lg:max-w-2xl h-full bg-white shadow-2xl flex flex-col border-l border-slate-200 transition-all duration-300">
                        <header className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-white shrink-0">
                            <div className="flex items-center gap-3.5">
                                <div className="w-11 h-11 rounded-full bg-slate-100 border border-slate-200 text-slate-800 font-bold text-sm flex items-center justify-center shrink-0"><Building2 size={16} /></div>
                                <div>
                                    <div className="flex items-center gap-2.5"><h2 className="text-lg font-semibold text-slate-900">{selectedOrg.name}</h2><span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${selectedOrg.isActive ? "text-emerald-600" : "text-slate-500"}`}><span className={`w-2 h-2 rounded-full ${selectedOrg.isActive ? "bg-emerald-500" : "bg-slate-400"}`} />{selectedOrg.isActive ? "Active" : "Inactive"}</span></div>
                                    <span className="text-xs text-slate-500 mt-0.5 block">ID: {selectedOrg.id}</span>
                                </div>
                            </div>
                            <button type="button" onClick={() => setDetailsDrawerOpen(false)} className="drawer-close-btn" aria-label="Close drawer"><X size={18} /></button>
                        </header>
                        <div className="flex-1 overflow-y-auto p-6 space-y-5 bg-white">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="p-4 rounded-xl border border-slate-200/90 bg-white shadow-2xs"><span className="text-[11px] uppercase tracking-wider text-slate-400 font-bold block mb-1">Organization ID</span><span className="text-sm font-semibold text-slate-900 block font-mono">{selectedOrg.id}</span></div>
                                <div className="p-4 rounded-xl border border-slate-200/90 bg-white shadow-2xs"><span className="text-[11px] uppercase tracking-wider text-slate-400 font-bold block mb-1">Status</span><span className="text-sm font-semibold text-slate-900 block">{selectedOrg.isActive ? "Active" : "Inactive"}</span></div>
                            </div>
                            <div className="p-5 rounded-2xl border border-slate-200/90 bg-white space-y-3">
                                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Management Actions</h3>
                                <div className="flex flex-wrap gap-2.5">
                                    {canUpdate && <button type="button" onClick={() => { setDetailsDrawerOpen(false); openEdit(selectedOrg); }} className="create-role-btn-secondary"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg><span>Edit Organization</span></button>}
                                    {canDelete && <button type="button" onClick={() => deleteOrganization(selectedOrg)} className="px-4 py-2 rounded-full text-xs font-semibold border border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100 transition-colors"><Trash2 size={14} className="inline mr-1.5" /><span>Delete Organization</span></button>}
                                    <button type="button" onClick={() => setDetailsDrawerOpen(false)} className="create-role-btn-secondary">Close</button>
                                </div>
                            </div>
                        </div>
                        <footer className="sticky bottom-0 bg-white border-t border-slate-200 px-6 py-4 flex items-center justify-end shrink-0"><button type="button" onClick={() => setDetailsDrawerOpen(false)} className="create-role-btn-secondary">Close</button></footer>
                    </div>
                </div>
            )}

            {/* CREATE DRAWER */}
            {createOpen && (
                <div role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) closeCreate(); }} className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs transition-opacity duration-300">
                    <div role="dialog" aria-modal="true" className="w-full max-w-2xl lg:max-w-3xl h-full bg-white shadow-2xl flex flex-col border-l border-slate-200 transition-all duration-300">
                        <header className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-white shrink-0">
                            <div><h2 className="text-lg font-semibold text-slate-900">Add Organization</h2><p className="text-xs text-slate-500 mt-0.5">Create a new organization.</p></div>
                            <button type="button" onClick={closeCreate} className="drawer-close-btn" aria-label="Close drawer"><X size={18} /></button>
                        </header>
                        <form onSubmit={saveOrganization} className="flex-1 flex flex-col overflow-hidden bg-white" noValidate>
                            <div className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-5 bg-white">
                                {createError && <div className="p-3.5 rounded-xl border text-xs font-medium bg-rose-50 text-rose-800 border-rose-200">{createError}</div>}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div><label className="block text-sm font-semibold text-black mb-1.5">Organization Name *</label><input required minLength={2} maxLength={160} placeholder="Example: Acme Corporation" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={`store-input w-full bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 ${createFieldErrors.name ? "border-rose-500! bg-rose-50/20" : ""}`} />{createFieldErrors.name && <p className="text-xs text-rose-600 mt-1">{createFieldErrors.name}</p>}</div>
                                </div>
                            </div>
                            <footer className="sticky bottom-0 bg-white border-t border-slate-200 px-6 py-4 flex items-center justify-end gap-3 shrink-0 shadow-[0_-4px_12px_rgba(0,0,0,0.05)]"><button type="button" onClick={closeCreate} disabled={saving} className="create-role-btn-secondary">Cancel</button><button type="submit" disabled={saving} className="create-role-btn">{saving ? (<><svg className="animate-spin h-4 w-4 mr-2" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"/></svg>Creating...</>) : (<><Plus size={15} className="mr-1.5" />Create Organization</>)}</button></footer>
                        </form>
                    </div>
                </div>
            )}

            {/* EDIT DRAWER */}
            {editOrg && (
                <div role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) closeEdit(); }} className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs transition-opacity duration-300">
                    <div role="dialog" aria-modal="true" className="w-full max-w-2xl lg:max-w-3xl h-full bg-white shadow-2xl flex flex-col border-l border-slate-200 transition-all duration-300">
                        <header className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-white shrink-0"><div><h2 className="text-lg font-semibold text-slate-900">Edit Organization</h2><p className="text-xs text-slate-500 mt-0.5">Update organization details.</p></div><button type="button" onClick={closeEdit} className="drawer-close-btn" aria-label="Close drawer"><X size={18} /></button></header>
                        <form onSubmit={saveEdit} className="flex-1 flex flex-col overflow-hidden bg-white" noValidate>
                            <div className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-5 bg-white">
                                {editError && <div className="p-3.5 rounded-xl border text-xs font-medium bg-rose-50 text-rose-800 border-rose-200">{editError}</div>}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4"><div><label className="block text-sm font-semibold text-black mb-1.5">Organization Name *</label><input required minLength={2} maxLength={160} placeholder="Example: Acme Corporation" value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} className={`store-input w-full bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 ${editFieldErrors.name ? "border-rose-500! bg-rose-50/20" : ""}`} />{editFieldErrors.name && <p className="text-xs text-rose-600 mt-1">{editFieldErrors.name}</p>}</div></div>
                                <footer className="sticky bottom-0 bg-white border-t border-slate-200 px-6 py-4 flex items-center justify-end gap-3 shrink-0 shadow-[0_-4px_12px_rgba(0,0,0,0.05)]"><button type="button" onClick={closeEdit} disabled={saving} className="create-role-btn-secondary">Cancel</button><button type="submit" disabled={saving} className="create-role-btn">{saving ? (<><svg className="animate-spin h-4 w-4 mr-2" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"/></svg>Updating...</>) : (<><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg><span>Update Organization</span></>)}</button></footer>
                            </div>
                        </form>
                    </div>
                </div>
            )}
            {confirmDialog}
        </div>
    );
}

export default PlatformAdminPage;