import { useCallback, useState } from "react";
import toast from "react-hot-toast";
import api from "../../../services/api";
import Button from "../../../components/ui/Button";
import DataTable from "../../../components/ui/DataTable";
import useConfirm from "../../../components/ui/useConfirm";
import { apiError, listOrganizationStores, listPermissionCatalogue } from "../../../services/organizationService";
import StatusBadge from "../platformAdmins/StatusBadge";
import PermissionGrid from "../roles/PermissionGrid";
import RoleFormDrawer from "../roles/RoleFormDrawer";
import { permissionsForScope, words } from "../roles/roleLabels";
import "../roles/roles.css";
import useLoad from "./useLoad";

/** STORE roles of this organization's stores only. Roles of any other store are filtered out. */
export default function RolesTab({ organization, isPlatformOwner, hasPermission }) {
    const canCreate = isPlatformOwner || hasPermission("ROLES.CREATE");
    const canUpdate = isPlatformOwner || hasPermission("ROLES.UPDATE");
    const [confirm, confirmDialog] = useConfirm();
    const [selectedId, setSelectedId] = useState(null);
    const [form, setForm] = useState(null); // { role? }
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        const [stores, roles, permissions] = await Promise.all([
            listOrganizationStores(organization.id),
            api.get("/access-control/roles").then((r) => (Array.isArray(r.data) ? r.data : [])),
            listPermissionCatalogue(),
        ]);
        const storeIds = new Set(stores.map((s) => String(s.id)));
        return {
            stores,
            roles: roles.filter((r) => r.scope === "STORE" && storeIds.has(String(r.storeId))),
            permissions: permissions.filter((p) => p && (p.active ?? p.isActive) !== false),
        };
    }, [organization.id]);
    const { data, loading, error, reload } = useLoad(load, "Unable to load roles");
    const { stores = [], roles = [], permissions = [] } = data || {};

    const storeName = (storeId) => stores.find((s) => String(s.id) === String(storeId))?.storeName || `Store #${storeId}`;
    const selected = roles.find((r) => r.id === selectedId) || null;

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
            toast.error(apiError(requestError, "Unable to update role status"));
        } finally {
            setBusy(false);
        }
    };

    // Everything a store role can hold, plus anything this one holds that the catalogue no longer lists.
    const gridPermissions = (role) => {
        const offered = permissionsForScope(permissions, "STORE");
        const known = new Set(offered.map((p) => p.code));
        return [...offered, ...(role.permissions || []).filter((code) => !known.has(code)).map((code) => ({ code }))];
    };

    const columns = [
        {
            key: "name",
            header: "Role",
            render: (r) => (
                <>
                    <strong>{words(r.name)}</strong>
                    <span className="ui-table__sub">{storeName(r.storeId)}</span>
                </>
            ),
        },
        { key: "permissions", header: "Permissions", render: (r) => r.permissions?.length || 0 },
        { key: "users", header: "Users", render: (r) => r.assignedUserCount ?? 0 },
        { key: "active", header: "Status", render: (r) => <StatusBadge status={r.active ? "ACTIVE" : "INACTIVE"} /> },
        {
            key: "view",
            header: "",
            align: "right",
            render: (r) => (
                <Button
                    small
                    variant="secondary"
                    aria-expanded={r.id === selectedId}
                    onClick={() => setSelectedId(r.id === selectedId ? null : r.id)}
                >
                    {r.id === selectedId ? "Hide" : "View"}
                </Button>
            ),
        },
    ];

    return (
        <div className="org-stack">
            <div className="org-bar">
                <p className="org-muted">Store roles. A role can only use what its store is allowed (Stores tab, Permissions).</p>
                {canCreate && <Button disabled={!stores.length} onClick={() => setForm({})}>Create role</Button>}
            </div>

            <DataTable
                label={`Roles of ${organization.name}`}
                columns={columns}
                rows={roles}
                loading={loading}
                error={error}
                onRetry={reload}
                emptyMessage={stores.length ? "No store roles yet." : "Add a store before creating roles."}
            />

            {selected && (
                <section className="org-stack" aria-label={words(selected.name)}>
                    <div className="org-bar">
                        <strong>{words(selected.name)} · {storeName(selected.storeId)}</strong>
                        {canUpdate && (
                            <span className="org-actions">
                                <Button small variant="secondary" onClick={() => setForm({ role: selected })}>Edit</Button>
                                <Button small variant="secondary" disabled={busy} onClick={() => changeStatus(selected)}>
                                    {selected.active ? "Deactivate" : "Activate"}
                                </Button>
                            </span>
                        )}
                    </div>
                    <PermissionGrid permissions={gridPermissions(selected)} selected={selected.permissions || []} />
                </section>
            )}

            {form && (
                <RoleFormDrawer
                    storeOnly
                    role={form.role}
                    roles={roles}
                    permissions={permissions}
                    stores={stores}
                    organizations={[]}
                    isPlatformOwner={isPlatformOwner}
                    storeLoadError=""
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
