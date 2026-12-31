import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { resolveAuthContextFlags } from "../../utils/navigationResolver";
import StatusBadge from "../components/platformAdmins/StatusBadge";
import { ChevronRight, Plus } from "lucide-react";
const initials = (name) =>
    String(name || "?").trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase();
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import FilterBar from "../../components/ui/FilterBar";
import PageHeader from "../../components/ui/PageHeader";
import UserDetailsDrawer from "../components/users/UserDetailsDrawer";
import CreateUserModal from "../components/users/CreateUserModal";
import {
    extractApiError,
    getUserDirectory,
    listOrganizations,
    listRoles,
} from "../../services/userManagementService";
import { formatRoleName } from "../components/platformAdmins/formatRoleName";

const PAGE_SIZE = 20;

// How the backend's access contexts are named on screen.
const ACCESS_LABELS = {
    PLATFORM_OWNER: "Platform owner",
    PLATFORM_ADMIN: "Platform access",
    ORGANIZATION: "Organization",
    STORE: "Store",
};

const count = (n, one, many = `${one}s`) => `${n || 0} ${n === 1 ? one : many}`;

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
        hasAnyPermission,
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

    const location = useLocation();
    const isStoreView = new URLSearchParams(location.search).get("view") === "store";
    const isPlatformOwner = flags.isPlatformOwner;
    const isPlatformAdmin = flags.isPlatformAdmin;
    const isActivePrimaryAdmin = flags.isActivePrimaryAdmin;
    const activeStoreObj = useMemo(
        () =>
            activeStoreId != null
                ? (Array.isArray(accessibleStores) ? accessibleStores : []).find(
                      (s) => Number(s.id) === Number(activeStoreId)
                  ) || null
                : null,
        [activeStoreId, accessibleStores]
    );
    const inSingleStore =
        !isPlatformOwner && !isPlatformAdmin && Boolean(activeStoreObj) && (isStoreView || !flags.canViewOrganizationWorkspace);

    const canCreateUser = isPlatformOwner || hasPermission?.("EMPLOYEES.CREATE") === true;
    const canUpdateUser = isPlatformOwner || isActivePrimaryAdmin || hasPermission?.("EMPLOYEES.UPDATE") === true;
    const canManageStoreAccess =
        isPlatformOwner || isActivePrimaryAdmin || hasAnyPermission(["STORE_ACCESS.MANAGE", "ORG_STORE_ACCESS.MANAGE"]);
    const canAssignRoles =
        isPlatformOwner || isActivePrimaryAdmin || hasAnyPermission(["ROLES.ASSIGN", "ORG_ROLES.ASSIGN"]);

    // Filters & server-side pagination state
    const [searchInput, setSearchInput] = useState("");
    const [searchQuery, setSearchQuery] = useState("");
    const [statusFilter, setStatusFilter] = useState("");
    const [contextFilter, setContextFilter] = useState("ALL");
    const [organizationFilter, setOrganizationFilter] = useState("");
    const [storeFilter, setStoreFilter] = useState(() =>
        inSingleStore && activeStoreId != null ? String(activeStoreId) : ""
    );
    const [roleFilter, setRoleFilter] = useState("");
    const [page, setPage] = useState(0);

    const prevContextRef = useRef({ activeStoreId, inSingleStore });
    useEffect(() => {
        if (
            prevContextRef.current.activeStoreId !== activeStoreId ||
            prevContextRef.current.inSingleStore !== inSingleStore
        ) {
            prevContextRef.current = { activeStoreId, inSingleStore };
            setPage(0);
            setStoreFilter(inSingleStore && activeStoreId != null ? String(activeStoreId) : "");
        }
    }, [activeStoreId, inSingleStore]);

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
                    const [orgs, roles] = await Promise.all([
                        listOrganizations().catch(() => []),
                        listRoles().catch(() => []),
                    ]);
                    if (!cancelled) {
                        setScopedOrganizations(orgs);
                        setScopedStores(Array.isArray(accessibleStores) ? accessibleStores : []);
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
        const opts = [{ value: "ALL", label: "All access types" }];
        if (isPlatformOwner) {
            opts.push({ value: "PLATFORM_ADMIN", label: ACCESS_LABELS.PLATFORM_ADMIN });
        }
        if (isPlatformOwner || flags.hasPlatformOrgScope || flags.hasActiveOrgAdminMembership) {
            opts.push({ value: "ORGANIZATION", label: ACCESS_LABELS.ORGANIZATION });
        }
        opts.push({ value: "STORE", label: ACCESS_LABELS.STORE });
        return opts;
    }, [isPlatformOwner, flags.hasPlatformOrgScope, flags.hasActiveOrgAdminMembership]);

    // Every filter change goes back to the first page.
    const filterBy = (setter) => (value) => {
        setPage(0);
        setter(value);
    };

    const roleOptions = useMemo(() => {
        const names = new Set();
        scopedRoles.forEach((r) => {
            if (!r?.name) return;
            if (inSingleStore) {
                if (r.scope !== "STORE" || String(r.storeId) !== String(activeStoreObj.id)) return;
            }
            names.add(formatRoleName(r.name));
        });
        if (!inSingleStore) {
            directory.content.forEach((u) => {
                if (u?.roleName) names.add(formatRoleName(u.roleName));
                if (Array.isArray(u?.roleNames)) u.roleNames.forEach((n) => n && names.add(formatRoleName(n)));
            });
        }
        return [{ value: "", label: "All roles" }, ...[...names].sort().map((n) => ({ value: n, label: n }))];
    }, [scopedRoles, directory.content, inSingleStore, activeStoreObj]);

    const filters = [
        {
            key: "status",
            label: "Account status",
            value: statusFilter,
            onChange: filterBy(setStatusFilter),
            options: [
                { value: "", label: "All statuses" },
                { value: "ACTIVE", label: "Active" },
                { value: "INACTIVE", label: "Inactive" },
            ],
        },
        roleOptions.length > 1 && {
            key: "role",
            more: true,
            label: "Role",
            value: roleFilter,
            onChange: filterBy(setRoleFilter),
            options: roleOptions,
        },
        !inSingleStore && { key: "context", more: true, label: "Access type", value: contextFilter, onChange: filterBy(setContextFilter), options: contextOptions },
        !inSingleStore && scopedStores.length > 0 && {
            key: "store",
            more: true,
            label: "Store",
            value: storeFilter,
            onChange: filterBy(setStoreFilter),
            options: [{ value: "", label: "All stores" }, ...scopedStores.map((s) => ({ value: s.id, label: s.storeName }))],
        },
        !inSingleStore && scopedOrganizations.length > 1 && {
            key: "organization",
            label: "Organization",
            value: organizationFilter,
            onChange: filterBy(setOrganizationFilter),
            options: [{ value: "", label: "All organizations" }, ...scopedOrganizations.map((o) => ({ value: o.id, label: o.name }))],
        },
    ].filter(Boolean);

    const filtered = Boolean(
        searchInput ||
        statusFilter ||
        roleFilter ||
        (!inSingleStore && (contextFilter !== "ALL" || organizationFilter || storeFilter))
    );
    const resetFilters = () => {
        setPage(0);
        setSearchInput("");
        setSearchQuery("");
        setStatusFilter("");
        setRoleFilter("");
        setContextFilter("ALL");
        setOrganizationFilter("");
        setStoreFilter(inSingleStore ? String(activeStoreObj.id) : "");
    };

    const getUserRoleLabels = (u) => {
        const list = [];
        if (Array.isArray(u.roleNames) && u.roleNames.length) {
            u.roleNames.forEach((n) => n && list.push(formatRoleName(n)));
        } else if (Array.isArray(u.roles) && u.roles.length) {
            u.roles.forEach((r) => {
                const name = typeof r === "string" ? r : r?.name || r?.roleName;
                if (name) list.push(formatRoleName(name));
            });
        } else if (u.roleName) {
            list.push(formatRoleName(u.roleName));
        }
        return [...new Set(list)];
    };

    const visibleRows = useMemo(() => {
        if (!roleFilter) return directory.content;
        return directory.content.filter((u) => getUserRoleLabels(u).includes(roleFilter));
    }, [directory.content, roleFilter]);

    const columns = [
        {
            key: "name",
            header: "Person",
            render: (u) => {
                return (
                    <span className="who">
                        <i className="mono tint--blue" aria-hidden="true">{initials(u.name)}</i>
                        <span><b>{u.name}</b><small>{u.email || u.phone}</small></span>
                    </span>
                );
            },
        },
        {
            key: "store",
            header: "Works at",
            render: (u) => {
                const more = Number(u.storeCount || 0) - 1;
                if (u.storeName) {
                    return <>{u.storeName}{more > 0 && <span className="ui-table__sub">and {count(more, "more store")}</span>}</>;
                }
                const isOrgMember = (u.contexts || []).includes("ORGANIZATION");
                return <span className="org-muted">{isOrgMember ? "Organization-wide" : "No store"}</span>;
            },
        },
        {
            key: "access",
            header: "Role",
            render: (u) => {
                const roleLabels = getUserRoleLabels(u);
                if (roleLabels.length > 0) {
                    return (
                        <span className="ui-chips">
                            {roleLabels.map((role) => (
                                <span key={role} className="ui-badge ui-badge--neutral">{role}</span>
                            ))}
                        </span>
                    );
                }
                return (
                    <span className="ui-chips">
                        {(u.contexts || []).length
                            ? u.contexts.map((c) => <span key={c} className="ui-badge ui-badge--neutral">{ACCESS_LABELS[c] || c}</span>)
                            : <span className="ui-table__sub">None</span>}
                    </span>
                );
            },
        },
        { key: "active", header: "Status", render: (u) => <StatusBadge status={u.active ? "ACTIVE" : "INACTIVE"} /> },
        {
            key: "manage",
            header: "",
            align: "right",
            render: (u) => (
                <button
                    type="button"
                    className="row-go"
                    aria-label={`Open ${u.name}`}
                    onClick={(event) => {
                        event.stopPropagation();
                        setSelectedUserId(u.id);
                    }}
                >
                    <ChevronRight size={18} aria-hidden="true" />
                </button>
            ),
        },
    ];

    const pager = directory.totalElements > 0 && (
        <>
            <span>
                Page {directory.number + 1} of {Math.max(1, directory.totalPages)} · {count(directory.totalElements, "person", "people")}
            </span>
            <span className="ui-page-header__actions">
                <Button small variant="secondary" disabled={loading || directory.number <= 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>
                    Previous
                </Button>
                <Button small variant="secondary" disabled={loading || directory.number + 1 >= directory.totalPages} onClick={() => setPage((p) => p + 1)}>
                    Next
                </Button>
            </span>
        </>
    );

    return (
        <section className="ui-page">
            <PageHeader
                title={inSingleStore ? `Staff — ${activeStoreObj.storeName}` : "Users"}
                subtitle={
                    inSingleStore
                        ? `People working in ${activeStoreObj.storeName}`
                        : isPlatformOwner
                        ? "Everyone in every organization and store"
                        : "People in the organizations and stores you manage"
                }
                actions={
                    canCreateUser && (
                        <Button onClick={() => setCreateOpen(true)}>
                            <Plus size={16} aria-hidden="true" /> {inSingleStore ? "Add staff" : "Add person"}
                        </Button>
                    )
                }
            />

            <FilterBar
                search={{ value: searchInput, onChange: setSearchInput, placeholder: "Search name, email or phone" }}
                filters={filters}
                onReset={resetFilters}
                canReset={filtered}
            />

            <DataTable
                label="People"
                stack
                columns={columns}
                rows={visibleRows}
                loading={loading}
                keepRows
                error={error}
                onRetry={() => loadDirectory(page)}
                emptyMessage={filtered ? "No one matches your search" : "No people yet"}
                onRowClick={(u) => setSelectedUserId(u.id)}
                footer={pager}
            />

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
                    stores={inSingleStore ? [activeStoreObj] : scopedStores}
                    organizations={scopedOrganizations}
                    roles={
                        inSingleStore
                            ? scopedRoles.filter((r) => r.scope === "STORE" && String(r.storeId) === String(activeStoreObj.id))
                            : scopedRoles
                    }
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
