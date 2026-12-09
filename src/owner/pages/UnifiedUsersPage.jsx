import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, RefreshCw, Search, Shield, Users } from "lucide-react";
import { useAuth } from "../../auth/AuthContext";
import { resolveAuthContextFlags } from "../../utils/navigationResolver";
import StatusBadge from "../components/platformAdmins/StatusBadge";
import UserDetailsDrawer from "../components/users/UserDetailsDrawer";
import CreateUserModal from "../components/users/CreateUserModal";
import {
    extractApiError,
    getUserDirectory,
    listAccessControlStores,
    listOrganizations,
    listRoles,
} from "../../services/userManagementService";
import { formatRoleName } from "../components/platformAdmins/formatRoleName";

const PAGE_SIZE = 20;

const CONTEXT_BADGES = {
    PLATFORM_OWNER: "bg-indigo-50 text-indigo-700 border-indigo-200",
    PLATFORM_ADMIN: "bg-violet-50 text-violet-700 border-violet-200",
    ORGANIZATION: "bg-amber-50 text-amber-800 border-amber-200",
    STORE: "bg-sky-50 text-sky-700 border-sky-200",
};

/**
 * Unified User Management Workspace.
 * Powered strictly by GET /users/directory (server-side pagination + scope filtering)
 * and GET /users/{userId} for the details drawer.
 */
function UnifiedUsersPage() {
    const {
        user,
        permissions,
        platformScope,
        accessibleStores,
        activeStoreId,
        hasPermission,
    } = useAuth();

    const flags = useMemo(
        () =>
            resolveAuthContextFlags({
                user,
                permissions,
                activeStoreId,
                platformScope,
                accessibleStores,
            }),
        [user, permissions, activeStoreId, platformScope, accessibleStores]
    );

    const isPlatformOwner = flags.isPlatformOwner;
    const isPlatformAdmin = flags.isPlatformAdmin;
    const isActivePrimaryAdmin = flags.isActivePrimaryAdmin;

    const canCreateUser = isPlatformOwner || hasPermission?.("EMPLOYEES.CREATE") === true;
    const canUpdateUser = isPlatformOwner || isActivePrimaryAdmin || hasPermission?.("EMPLOYEES.UPDATE") === true;
    const canManageStoreAccess =
        isPlatformOwner || isActivePrimaryAdmin || hasPermission?.("STORE_ACCESS.MANAGE") === true;
    const canAssignRoles =
        isPlatformOwner || isActivePrimaryAdmin || hasPermission?.("ROLES.ASSIGN") === true;

    // Filters & server-side pagination state
    const [searchInput, setSearchInput] = useState("");
    const [searchQuery, setSearchQuery] = useState("");
    const [statusFilter, setStatusFilter] = useState("");
    const [contextFilter, setContextFilter] = useState("ALL");
    const [organizationFilter, setOrganizationFilter] = useState("");
    const [storeFilter, setStoreFilter] = useState("");
    const [page, setPage] = useState(0);

    // Directory data
    const [directory, setDirectory] = useState({
        content: [],
        totalElements: 0,
        totalPages: 0,
        number: 0,
        size: PAGE_SIZE,
    });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    // Scoped pickers
    const [scopedOrganizations, setScopedOrganizations] = useState([]);
    const [scopedStores, setScopedStores] = useState([]);
    const [scopedRoles, setScopedRoles] = useState([]);

    const administeredOrganizations = useMemo(() => {
        if (isPlatformOwner) return scopedOrganizations;
        if (!Array.isArray(user?.organizationMemberships)) return [];
        return user.organizationMemberships
            .filter(
                (m) =>
                    m &&
                    m.status === "ACTIVE" &&
                    m.isPrimaryAdmin === true &&
                    m.organizationId != null
            )
            .map((m) => ({
                id: m.organizationId,
                name: m.organizationName || `Organization #${m.organizationId}`,
            }));
    }, [isPlatformOwner, scopedOrganizations, user]);

    // Modals / Drawers
    const [selectedUserId, setSelectedUserId] = useState(null);
    const [createOpen, setCreateOpen] = useState(false);

    const requestSeqRef = useRef(0);

    // Debounce search input
    useEffect(() => {
        const timer = setTimeout(() => {
            setPage(0);
            setSearchQuery(searchInput.trim());
        }, 300);
        return () => clearTimeout(timer);
    }, [searchInput]);

    // Load scoped pickers strictly within caller's authorization
    useEffect(() => {
        let cancelled = false;
        const loadPickers = async () => {
            try {
                if (isPlatformOwner) {
                    const [orgs, stores, roles] = await Promise.all([
                        listOrganizations().catch(() => []),
                        listAccessControlStores().catch(() => []),
                        listRoles().catch(() => []),
                    ]);
                    if (!cancelled) {
                        setScopedOrganizations(orgs);
                        setScopedStores(stores);
                        setScopedRoles(roles);
                    }
                    return;
                }

                if (isPlatformAdmin) {
                    const orgs = Array.isArray(platformScope?.organizations) ? platformScope.organizations : [];
                    const stores = Array.isArray(platformScope?.stores) ? platformScope.stores : [];
                    const roles = await listRoles().catch(() => []);
                    if (!cancelled) {
                        setScopedOrganizations(orgs);
                        setScopedStores(stores);
                        setScopedRoles(roles);
                    }
                    return;
                }

                // Org Admin or Store Admin: use user memberships + accessibleStores from AuthContext
                const orgs = Array.isArray(user?.organizationMemberships)
                    ? user.organizationMemberships
                          .filter((m) => m && m.status === "ACTIVE" && m.organizationId != null)
                          .map((m) => ({ id: m.organizationId, name: m.organizationName || `Organization #${m.organizationId}` }))
                    : [];
                const stores = Array.isArray(accessibleStores) ? accessibleStores : [];
                const roles = canAssignRoles || canCreateUser ? await listRoles().catch(() => []) : [];
                if (!cancelled) {
                    setScopedOrganizations(orgs);
                    setScopedStores(stores);
                    setScopedRoles(roles);
                }
            } catch {
                // Individual pickers fail closed to empty lists
            }
        };
        loadPickers();
        return () => {
            cancelled = true;
        };
    }, [isPlatformOwner, isPlatformAdmin, platformScope, user, accessibleStores, canAssignRoles, canCreateUser]);

    const loadDirectory = useCallback(
        async (targetPage = page) => {
            const seq = ++requestSeqRef.current;
            setLoading(true);
            setError("");
            try {
                const activeParam =
                    statusFilter === "ACTIVE" ? true : statusFilter === "INACTIVE" ? false : null;
                const data = await getUserDirectory({
                    search: searchQuery,
                    active: activeParam,
                    context: contextFilter,
                    organizationId: organizationFilter || null,
                    storeId: storeFilter || null,
                    page: targetPage,
                    size: PAGE_SIZE,
                });
                if (requestSeqRef.current !== seq) return;
                setDirectory({
                    content: Array.isArray(data?.content) ? data.content : [],
                    totalElements: Number(data?.totalElements || 0),
                    totalPages: Number(data?.totalPages || 0),
                    number: Number(data?.number ?? targetPage),
                    size: Number(data?.size || PAGE_SIZE),
                });
            } catch (err) {
                if (requestSeqRef.current !== seq) return;
                setError(extractApiError(err, "Unable to load users directory"));
            } finally {
                if (requestSeqRef.current === seq) {
                    setLoading(false);
                }
            }
        },
        [page, searchQuery, statusFilter, contextFilter, organizationFilter, storeFilter]
    );

    useEffect(() => {
        loadDirectory(page);
    }, [loadDirectory, page]);

    const contextOptions = useMemo(() => {
        const opts = [{ value: "ALL", label: "All Contexts" }];
        if (isPlatformOwner) {
            opts.push({ value: "PLATFORM_ADMIN", label: "Platform Admin" });
        }
        if (isPlatformOwner || flags.hasPlatformOrgScope || flags.hasActiveOrgAdminMembership) {
            opts.push({ value: "ORGANIZATION", label: "Organization" });
        }
        opts.push({ value: "STORE", label: "Store" });
        return opts;
    }, [isPlatformOwner, flags.hasPlatformOrgScope, flags.hasActiveOrgAdminMembership]);

    return (
        <section className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <div className="flex items-center gap-2">
                        <Users className="h-5 w-5 text-indigo-600" />
                        <h1 className="text-xl font-bold text-slate-900">User Management</h1>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                        {isPlatformOwner
                            ? "Global user directory across Platform, Organizations, and Stores."
                            : "Scoped directory of users within your authorized organizations and stores."}
                    </p>
                </div>

                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => loadDirectory(page)}
                        disabled={loading}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                        <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                        Refresh
                    </button>
                    {canCreateUser && (
                        <button
                            type="button"
                            onClick={() => setCreateOpen(true)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                        >
                            <Plus className="h-3.5 w-3.5" />
                            Create User
                        </button>
                    )}
                </div>
            </div>

            {/* Filters */}
            <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
                <div className="relative lg:col-span-2">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                        type="text"
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        placeholder="Search name, email, or phone…"
                        className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                    />
                </div>

                <select
                    value={statusFilter}
                    onChange={(e) => {
                        setPage(0);
                        setStatusFilter(e.target.value);
                    }}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                >
                    <option value="">All Statuses</option>
                    <option value="ACTIVE">Active Accounts</option>
                    <option value="INACTIVE">Inactive Accounts</option>
                </select>

                <select
                    value={contextFilter}
                    onChange={(e) => {
                        setPage(0);
                        setContextFilter(e.target.value);
                    }}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                >
                    {contextOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                            {opt.label}
                        </option>
                    ))}
                </select>

                {scopedStores.length > 0 && (
                    <select
                        value={storeFilter}
                        onChange={(e) => {
                            setPage(0);
                            setStoreFilter(e.target.value);
                        }}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                    >
                        <option value="">All Accessible Stores</option>
                        {scopedStores.map((s) => (
                            <option key={s.id} value={s.id}>
                                {s.storeName}
                            </option>
                        ))}
                    </select>
                )}

                {scopedOrganizations.length > 0 && (
                    <select
                        value={organizationFilter}
                        onChange={(e) => {
                            setPage(0);
                            setOrganizationFilter(e.target.value);
                        }}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none sm:col-span-2 lg:col-span-1"
                    >
                        <option value="">All Organizations</option>
                        {scopedOrganizations.map((org) => (
                            <option key={org.id} value={org.id}>
                                {org.name}
                            </option>
                        ))}
                    </select>
                )}
            </div>

            {/* Directory Table */}
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                {error ? (
                    <div className="flex flex-col items-center justify-center gap-3 p-10 text-center">
                        <p className="text-sm text-red-600">{error}</p>
                        <button
                            type="button"
                            onClick={() => loadDirectory(page)}
                            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                            Retry
                        </button>
                    </div>
                ) : loading ? (
                    <div className="p-10 text-center text-sm text-slate-500">Loading users…</div>
                ) : directory.content.length === 0 ? (
                    <div className="p-10 text-center text-sm text-slate-500">
                        No users match the current filters within your scope.
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                            <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                                <tr>
                                    <th className="px-4 py-3">User</th>
                                    <th className="px-4 py-3">Status</th>
                                    <th className="px-4 py-3">Access Contexts</th>
                                    <th className="px-4 py-3">Primary Assignment</th>
                                    <th className="px-4 py-3 text-right">Orgs</th>
                                    <th className="px-4 py-3 text-right">Stores</th>
                                    <th className="px-4 py-3 text-right">Roles</th>
                                    <th className="px-4 py-3 text-right">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                                {directory.content.map((item) => (
                                    <tr
                                        key={item.id}
                                        onClick={() => setSelectedUserId(item.id)}
                                        className="cursor-pointer hover:bg-slate-50"
                                    >
                                        <td className="px-4 py-3">
                                            <div className="font-semibold text-slate-900">{item.name}</div>
                                            <div className="text-[11px] text-slate-500">
                                                {item.email} {item.phone ? `· ${item.phone}` : ""}
                                            </div>
                                        </td>
                                        <td className="px-4 py-3">
                                            <StatusBadge status={item.active ? "ACTIVE" : "REVOKED"} />
                                        </td>
                                        <td className="px-4 py-3">
                                            <div className="flex flex-wrap gap-1">
                                                {(item.contexts || []).length === 0 ? (
                                                    <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] text-slate-500">
                                                        NONE
                                                    </span>
                                                ) : (
                                                    item.contexts.map((ctx) => (
                                                        <span
                                                            key={ctx}
                                                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                                                CONTEXT_BADGES[ctx] || "bg-slate-100 text-slate-700 border-slate-200"
                                                            }`}
                                                        >
                                                            {ctx === "PLATFORM_ADMIN" && <Shield className="h-2.5 w-2.5" />}
                                                            {ctx.replace("_", " ")}
                                                        </span>
                                                    ))
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-4 py-3 text-slate-600">
                                            {item.roleName ? formatRoleName(item.roleName) : "—"}
                                            {item.storeName ? ` · ${item.storeName}` : ""}
                                        </td>
                                        <td className="px-4 py-3 text-right font-medium text-slate-700">
                                            {item.organizationCount}
                                        </td>
                                        <td className="px-4 py-3 text-right font-medium text-slate-700">
                                            {item.storeCount}
                                        </td>
                                        <td className="px-4 py-3 text-right font-medium text-slate-700">
                                            {item.roleCount}
                                        </td>
                                        <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                                            <button
                                                type="button"
                                                onClick={() => setSelectedUserId(item.id)}
                                                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                                            >
                                                Manage
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                {/* Pagination */}
                {!error && directory.totalElements > 0 && (
                    <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                        <span>
                            Page {directory.number + 1} of {Math.max(1, directory.totalPages)} · {directory.totalElements} user(s)
                        </span>
                        <div className="flex gap-2">
                            <button
                                type="button"
                                disabled={loading || directory.number <= 0}
                                onClick={() => setPage((p) => Math.max(0, p - 1))}
                                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                            >
                                Previous
                            </button>
                            <button
                                type="button"
                                disabled={loading || directory.number + 1 >= directory.totalPages}
                                onClick={() => setPage((p) => p + 1)}
                                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                            >
                                Next
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {selectedUserId && (
                <UserDetailsDrawer
                    userId={selectedUserId}
                    currentUserId={user?.userId ?? user?.id}
                    isPlatformOwner={isPlatformOwner}
                    canUpdateUser={canUpdateUser}
                    canManageStoreAccess={canManageStoreAccess}
                    canAssignRoles={canAssignRoles}
                    scopedStores={scopedStores}
                    scopedOrganizations={scopedOrganizations}
                    administeredOrganizations={administeredOrganizations}
                    scopedRoles={scopedRoles}
                    onUserChanged={() => loadDirectory(page)}
                    onClose={() => setSelectedUserId(null)}
                />
            )}

            {createOpen && (
                <CreateUserModal
                    isPlatformOwner={isPlatformOwner}
                    canCreate={canCreateUser}
                    stores={scopedStores}
                    roles={scopedRoles}
                    onCreated={(created) => {
                        setCreateOpen(false);
                        loadDirectory(0);
                        if (created?.id) setSelectedUserId(created.id);
                    }}
                    onClose={() => setCreateOpen(false)}
                />
            )}
        </section>
    );
}

export default UnifiedUsersPage;
