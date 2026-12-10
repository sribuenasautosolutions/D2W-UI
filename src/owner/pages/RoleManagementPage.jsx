import { useCallback, useState } from "react";
import toast from "react-hot-toast";
import api from "../../services/api";
import { useAuth } from "../../auth/AuthContext";
import Avatar from "../../components/ui/Avatar";
import Button from "../../components/ui/Button";
import FilterBar from "../../components/ui/FilterBar";
import PageHeader from "../../components/ui/PageHeader";
import useConfirm from "../../components/ui/useConfirm";
import { EmptyState, ErrorState, TableSkeleton } from "../../components/ui/StateViews";
import useLoad from "../components/organizations/useLoad";
import StatusBadge from "../components/platformAdmins/StatusBadge";
import PermissionCatalogue from "../components/roles/PermissionCatalogue";
import PermissionGrid from "../components/roles/PermissionGrid";
import RoleFormDrawer from "../components/roles/RoleFormDrawer";
import { SCOPE_LABELS, permissionsForScope, words } from "../components/roles/roleLabels";
import "../components/roles/roles.css";

const asList = (data) => (Array.isArray(data) ? data : Array.isArray(data?.content) ? data.content : []);

function RoleManagementPage() {
    const { user, hasPermission, hasAnyPermission, activeStoreId } = useAuth();
    // P1: identity comes only from user.platformOwner; a role name grants nothing.
    const isPlatformOwner = user?.platformOwner === true;
    const canViewRoles = isPlatformOwner || hasAnyPermission?.(["ROLES.VIEW", "PERMISSIONS.VIEW"]);
    const canCreateRole = isPlatformOwner || hasPermission?.("ROLES.CREATE");
    const canUpdateRole = isPlatformOwner || hasPermission?.("ROLES.UPDATE");
    // P1 §11.8: reading the catalogue follows PERMISSIONS.VIEW; changing it is Platform Owner only.
    const canViewCatalogue = isPlatformOwner || hasPermission?.("PERMISSIONS.VIEW");

    const [confirm, confirmDialog] = useConfirm();
    const [view, setView] = useState("ROLES");
    const [scope, setScope] = useState("ALL");
    const [status, setStatus] = useState("ALL");
    const [search, setSearch] = useState("");
    const [selectedId, setSelectedId] = useState(null);
    const [form, setForm] = useState(null); // { role? }
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        let storeError = "";
        const organizationRequest = isPlatformOwner
            ? api.get("/access-control/organizations").then((r) => asList(r.data))
            : api.get("/access-control/organizations/my-memberships").then((r) =>
                  asList(r.data).map((m) => ({ id: m.organizationId, name: m.organizationName }))
              );
        const [roles, permissions, stores, organizations] = await Promise.all([
            api.get("/access-control/roles").then((r) => asList(r.data)),
            api.get("/access-control/permissions").then((r) => asList(r.data)),
            api.get("/access-control/stores").then(
                (r) => asList(r.data),
                (error) => {
                    storeError = error?.response?.data?.message || "Unable to load authorized stores.";
                    return [];
                }
            ),
            organizationRequest.catch(() => []),
        ]);
        return {
            roles,
            permissions: permissions.filter((p) => p && (p.active ?? p.isActive) !== false),
            stores,
            organizations: organizations.filter((o) => o && o.id != null),
            storeError,
        };
    }, [isPlatformOwner]);
    const { data, loading, error, reload } = useLoad(load, "Unable to load role management data.");

    if (!canViewRoles) {
        return <EmptyState title="Access restricted" message="You do not have access to role management." />;
    }

    const { roles = [], permissions = [], stores = [], organizations = [], storeError = "" } = data || {};

    const where = (role) => {
        if (role.scope === "STORE") return stores.find((s) => String(s.id) === String(role.storeId))?.storeName || `Store #${role.storeId}`;
        if (role.scope === "ORGANIZATION") {
            return organizations.find((o) => String(o.id) === String(role.organizationId))?.name || `Organization #${role.organizationId}`;
        }
        return "Whole platform";
    };

    // Only the scopes the backend actually returned to this caller get a tab.
    const scopeTabs = ["SYSTEM", "ORGANIZATION", "STORE"].filter((value) => roles.some((r) => r.scope === value));
    const activeScope = scopeTabs.includes(scope) ? scope : "ALL";

    const query = search.trim().toLowerCase();
    const filtered = roles.filter(
        (role) =>
            (activeScope === "ALL" || role.scope === activeScope) &&
            (status === "ALL" || (status === "ACTIVE") === Boolean(role.active)) &&
            (!query ||
                role.name?.toLowerCase().includes(query) ||
                where(role).toLowerCase().includes(query) ||
                role.permissions?.some((code) => code.toLowerCase().includes(query)))
    );
    const selected = filtered.find((r) => r.id === selectedId) || filtered[0] || null;

    const countText = (role) => {
        const total = permissionsForScope(permissions, role.scope).length;
        const granted = role.permissions?.length || 0;
        return total >= granted && total > 0 ? `${granted} / ${total} permissions` : `${granted} permissions`;
    };

    // Everything the scope offers, plus anything the role holds that the catalogue no longer lists.
    const detailPermissions = (role) => {
        const offered = permissionsForScope(permissions, role.scope);
        const known = new Set(offered.map((p) => p.code));
        return [...offered, ...(role.permissions || []).filter((code) => !known.has(code)).map((code) => ({ code }))];
    };

    const changeStatus = async (role) => {
        const action = role.active ? "deactivate" : "activate";
        const yes = await confirm({
            title: `${role.active ? "Deactivate" : "Activate"} ${words(role.name)}?`,
            confirmLabel: role.active ? "Deactivate" : "Activate",
            danger: role.active,
        });
        if (!yes) return;
        setBusy(true);
        try {
            await api.put(`/access-control/roles/${role.id}/${action}`);
            toast.success(`Role ${action}d`);
            reload();
        } catch (requestError) {
            toast.error(requestError?.response?.data?.message || "Unable to update role status.");
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="role-page ui-stack">
            <PageHeader
                title="Roles & Permissions"
                subtitle="A role is a named set of permissions you give to people"
                actions={
                    view === "ROLES" && canCreateRole && data && <Button onClick={() => setForm({})}>+ Create role</Button>
                }
            />

            {canViewCatalogue && (
                <div className="ui-tabs" role="tablist">
                    <button type="button" role="tab" aria-selected={view === "ROLES"} onClick={() => setView("ROLES")}>Roles</button>
                    <button type="button" role="tab" aria-selected={view === "CATALOGUE"} onClick={() => setView("CATALOGUE")}>All permissions</button>
                </div>
            )}

            {view === "CATALOGUE" && canViewCatalogue ? (
                <PermissionCatalogue canEdit={isPlatformOwner} onChanged={reload} />
            ) : loading ? (
                <TableSkeleton />
            ) : error ? (
                <ErrorState message={error} onRetry={reload} />
            ) : (
                <>
                    {scopeTabs.length > 1 && (
                        <div className="ui-chips" role="group" aria-label="Scope">
                            {["ALL", ...scopeTabs].map((value) => (
                                <Button key={value} small variant={activeScope === value ? "primary" : "secondary"} aria-pressed={activeScope === value} onClick={() => setScope(value)}>
                                    {value === "ALL" ? "All" : SCOPE_LABELS[value]} ({value === "ALL" ? roles.length : roles.filter((r) => r.scope === value).length})
                                </Button>
                            ))}
                        </div>
                    )}

                    <FilterBar
                        search={{ value: search, onChange: setSearch, placeholder: "Search roles" }}
                        filters={[
                            {
                                key: "status",
                                label: "Status",
                                value: status,
                                onChange: setStatus,
                                options: [
                                    { value: "ALL", label: "All statuses" },
                                    { value: "ACTIVE", label: "Active" },
                                    { value: "INACTIVE", label: "Inactive" },
                                ],
                            },
                        ]}
                        onReset={() => {
                            setSearch("");
                            setStatus("ALL");
                            setScope("ALL");
                        }}
                        canReset={Boolean(search) || status !== "ALL" || activeScope !== "ALL"}
                    />

                    {!selected ? (
                        <EmptyState title="No roles found" message={roles.length ? "Change the search or filters." : "No roles are visible to you yet."} />
                    ) : (
                        <div className="role-layout">
                            <ul className="role-list" aria-label="Roles">
                                {filtered.map((role) => (
                                    <li key={role.id}>
                                        <button type="button" className="role-item" aria-current={role.id === selected.id || undefined} onClick={() => setSelectedId(role.id)}>
                                            <Avatar name={words(role.name)} />
                                            <span className="ui-row__grow">
                                                <strong>{words(role.name)}</strong>
                                                <span className="ui-table__sub">{SCOPE_LABELS[role.scope] || role.scope} · {where(role)}</span>
                                                <span className="ui-table__sub">{countText(role)}{role.active ? "" : " · Inactive"}</span>
                                            </span>
                                        </button>
                                    </li>
                                ))}
                            </ul>

                            <section className="role-detail" aria-label={words(selected.name)}>
                                <div className="ui-row">
                                    <div className="ui-row__grow">
                                        <div className="ui-row">
                                            <h2>{words(selected.name)}</h2>
                                            <StatusBadge status={selected.active ? "ACTIVE" : "INACTIVE"} />
                                        </div>
                                        <p className="role-muted">
                                            {SCOPE_LABELS[selected.scope] || selected.scope} role · {where(selected)} · {selected.assignedUserCount ?? 0} user(s) · {countText(selected)}
                                        </p>
                                    </div>
                                    {canUpdateRole && (
                                        <>
                                            <Button variant="secondary" onClick={() => setForm({ role: selected })}>Edit</Button>
                                            <Button variant="secondary" disabled={busy} onClick={() => changeStatus(selected)}>
                                                {selected.active ? "Deactivate" : "Activate"}
                                            </Button>
                                        </>
                                    )}
                                </div>
                                <p className="role-muted">Filled items are allowed by this role</p>
                                <PermissionGrid permissions={detailPermissions(selected)} selected={selected.permissions || []} />
                            </section>
                        </div>
                    )}
                </>
            )}

            {form && (
                <RoleFormDrawer
                    role={form.role}
                    roles={roles}
                    permissions={permissions}
                    stores={stores}
                    organizations={organizations}
                    isPlatformOwner={isPlatformOwner}
                    activeStoreId={activeStoreId}
                    storeLoadError={storeError}
                    onClose={() => setForm(null)}
                    onSaved={() => {
                        setForm(null);
                        reload();
                    }}
                />
            )}
            {confirmDialog}
        </div>
    );
}

export default RoleManagementPage;
