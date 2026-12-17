import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../../auth/AuthContext";
import { resolveAuthContextFlags } from "../../utils/navigationResolver";
import StatusBadge from "../components/platformAdmins/StatusBadge";
import Avatar from "../../components/ui/Avatar";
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

const count = (n, word) => `${n || 0} ${word}${n === 1 ? "" : "s"}`;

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
        { key: "context", label: "Access type", value: contextFilter, onChange: filterBy(setContextFilter), options: contextOptions },
        scopedStores.length > 0 && {
            key: "store",
            label: "Store",
            value: storeFilter,
            onChange: filterBy(setStoreFilter),
            options: [{ value: "", label: "All stores" }, ...scopedStores.map((s) => ({ value: s.id, label: s.storeName }))],
        },
        scopedOrganizations.length > 0 && {
            key: "organization",
            label: "Organization",
            value: organizationFilter,
            onChange: filterBy(setOrganizationFilter),
            options: [{ value: "", label: "All organizations" }, ...scopedOrganizations.map((o) => ({ value: o.id, label: o.name }))],
        },
    ].filter(Boolean);

    const filtered = Boolean(searchInput || statusFilter || contextFilter !== "ALL" || organizationFilter || storeFilter);
    const resetFilters = () => {
        setPage(0);
        setSearchInput("");
        setSearchQuery("");
        setStatusFilter("");
        setContextFilter("ALL");
        setOrganizationFilter("");
        setStoreFilter("");
    };

    const columns = [
        {
            key: "name",
            header: "User",
            render: (u) => (
                <span className="ui-row">
                    <Avatar name={u.name} />
                    <span>
                        <strong>{u.name}</strong>
                        <span className="ui-table__sub">{[u.email, u.phone].filter(Boolean).join(" · ")}</span>
                    </span>
                </span>
            ),
        },
        {
            key: "access",
            header: "Access",
            render: (u) => (
                <>
                    <span className="ui-chips">
                        {(u.contexts || []).length
                            ? u.contexts.map((c) => <span key={c} className="ui-badge ui-badge--neutral">{ACCESS_LABELS[c] || c}</span>)
                            : <span className="ui-table__sub">None</span>}
                    </span>
                    {u.roleName && (
                        <span className="ui-table__sub">{[formatRoleName(u.roleName), u.storeName].filter(Boolean).join(" · ")}</span>
                    )}
                </>
            ),
        },
        { key: "active", header: "Status", render: (u) => <StatusBadge status={u.active ? "ACTIVE" : "INACTIVE"} /> },
        {
            key: "manage",
            header: "",
            align: "right",
            render: (u) => (
                <Button
                    small
                    variant="secondary"
                    onClick={(event) => {
                        event.stopPropagation();
                        setSelectedUserId(u.id);
                    }}
                >
                    Manage
                </Button>
            ),
        },
    ];

    const pager = directory.totalElements > 0 && (
        <>
            <span>
                Page {directory.number + 1} of {Math.max(1, directory.totalPages)} · {count(directory.totalElements, "user")}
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
        <section className="mx-auto flex max-w-7xl flex-col gap-4">
            <PageHeader
                title="Users"
                subtitle={isPlatformOwner ? "Everyone across organizations and stores" : "People in the organizations and stores you manage"}
                actions={
                    <>
                        <Button variant="secondary" onClick={() => loadDirectory(page)} disabled={loading}>Refresh</Button>
                        {canCreateUser && <Button onClick={() => setCreateOpen(true)}>Add staff</Button>}
                    </>
                }
            />

            <FilterBar
                search={{ value: searchInput, onChange: setSearchInput, placeholder: "Search name, email or phone" }}
                filters={filters}
                onReset={resetFilters}
                canReset={filtered}
            />

            <DataTable
                label="Users"
                columns={columns}
                rows={directory.content}
                loading={loading}
                keepRows
                error={error}
                onRetry={() => loadDirectory(page)}
                emptyMessage={filtered ? "No users match these filters" : "No users yet"}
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
                    classicPagePath={
                        // The old Platform Users page now redirects to Platform team, so the owner has no classic page.
                        isPlatformOwner
                            ? null
                            : !flags.isSystemWorkspace && hasPermission?.("EMPLOYEES.VIEW")
                              ? "/store/users"
                              : null
                    }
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
                    organizations={scopedOrganizations}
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
