import { useCallback, useState } from "react";
import toast from "react-hot-toast";
import { useAuth } from "../../../auth/AuthContext";
import api from "../../../services/api";
import { apiError, listPermissionCatalogue } from "../../../services/organizationService";
import { listRoles } from "../../../services/userManagementService";
import Button from "../../../components/ui/Button";
import FormField from "../../../components/ui/FormField";
import useConfirm from "../../../components/ui/useConfirm";
import { EmptyState, ErrorState, TableSkeleton } from "../../../components/ui/StateViews";
import useLoad from "../organizations/useLoad";
import { count } from "../../../utils/count";
import PermissionGrid from "./PermissionGrid";
import RoleFormDrawer from "./RoleFormDrawer";
import { SCOPE_LABELS, isStandardRole, permissionsForScope, words } from "./roleLabels";
import { mayPutInRole } from "./roleRules";
import "./roles.css";

const people = (n) => `${n} ${n === 1 ? "person" : "people"}`;

function RoleBadges({ role }) {
    return (
        <span className="ui-chips">
            {role.templateId
                ? <span className="ui-badge ui-badge--brand">Shared role</span>
                : isStandardRole(role)
                ? <span className="ui-badge ui-badge--brand">Standard</span>
                : <span className="ui-badge ui-badge--neutral">Custom</span>}
            {!role.active && <span className="ui-badge ui-badge--warning">Inactive</span>}
        </span>
    );
}

/**
 * The roles of ONE place: the platform, one organization, or one store. It never mixes levels.
 * canCreate / canUpdate: whether to offer the buttons (the server authorizes every change).
 * managesSensitive: the Platform Owner, or the Organization Owner in their own stores.
 * initialRoleId: the role to open first.
 * heldCodes: set when the person may only hand out permissions they hold themselves.
 * roleActions(role): extra buttons for the open role, for example "Appoint Organization Admin".
 */
export default function RolesPanel({
    scope,
    organizationId = null,
    storeId = null,
    place,
    isPlatformOwner = false,
    managesSensitive = isPlatformOwner,
    initialRoleId = null,
    canCreate = false,
    canUpdate = false,
    heldCodes = null,
    intro,
    emptyMessage = "No roles yet.",
    roleActions,
    version = 0,
}) {
    const { refreshPermissions } = useAuth();
    const [confirm, confirmDialog] = useConfirm();
    const [selectedId, setSelectedId] = useState(initialRoleId);
    const [search, setSearch] = useState("");
    const [form, setForm] = useState(null); // { role? }
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        const [roles, catalogue] = await Promise.all([
            listRoles(),
            // A store role may hold only what is switched on for that store.
            (scope === "STORE"
                ? api.get(`/access-control/stores/${storeId}/delegated-permissions`).then((r) => (Array.isArray(r.data) ? r.data : []))
                : listPermissionCatalogue()
            ).then(
                (list) => ({ list: permissionsForScope(list, scope), error: "" }),
                (error) => ({ list: [], error: apiError(error, "Unable to load permissions.") })
            ),
        ]);
        const here = (r) =>
            r.scope === scope &&
            (scope !== "ORGANIZATION" || String(r.organizationId) === String(organizationId)) &&
            (scope !== "STORE" || String(r.storeId) === String(storeId));
        return { version, roles: roles.filter(here), permissions: catalogue.list, permissionsError: catalogue.error };
    }, [scope, organizationId, storeId, version]);
    const { data, loading, error, reload } = useLoad(load, "Unable to load roles");

    if (loading) return <TableSkeleton />;
    if (error) return <ErrorState message={error} onRetry={reload} />;

    const { roles, permissions, permissionsError } = data;
    const sensitive = new Set(permissions.filter((p) => p.sensitive).map((p) => p.code));
    const hasSensitive = (role) => (role.permissions || []).some((code) => sensitive.has(code));

    const mayGive = (p) => mayPutInRole(p, { scope, managesSensitive, heldCodes });
    // While editing, a permission already in the role may stay even if this person could not add it.
    const offeredFor = (role) => permissions.filter((p) => mayGive(p) || (role?.permissions || []).includes(p.code));

    const query = search.trim().toLowerCase();
    const filtered = roles.filter((r) => !query || words(r.name).toLowerCase().includes(query));
    const selected = filtered.find((r) => r.id === selectedId) || filtered[0] || null;
    // The server keeps platform permissions out of the list for people who may only read platform roles.
    // Show the ones in each role by their code then, without a total.
    const listHidden = !permissionsError && scope === "SYSTEM" && !permissions.length;
    const shownFor = (role) => (listHidden ? (role.permissions || []).map((code) => ({ code, scope })) : permissions);
    const known = new Set(permissions.map((p) => p.code));
    const countOf = (role) => {
        const held = (role.permissions || []).filter((code) => known.has(code)).length;
        return permissionsError || listHidden ? count(role.permissions?.length || 0, "permission") : `${held} / ${permissions.length} permissions`;
    };
    const pctOf = (role) => {
        if (permissionsError || listHidden || !permissions.length) return 0;
        const held = (role.permissions || []).filter((code) => known.has(code)).length;
        return Math.min(100, Math.round((held / permissions.length) * 100));
    };
    const lockedReason =
        selected && canUpdate && !managesSensitive && scope === "STORE" && hasSensitive(selected)
            ? "This role includes sensitive permissions, so only the Organization Owner or the Platform Owner can change it. You can create your own role without them."
            : "";
    const formReady = !permissionsError;

    const changeStatus = async (role) => {
        const action = role.active ? "deactivate" : "activate";
        const affected = role.assignedUserCount || 0;
        const yes = await confirm({
            title: `${role.active ? "Deactivate" : "Activate"} ${words(role.name)}?`,
            message: affected
                ? role.active
                    ? `${people(affected)} will lose the access this role gives.`
                    : `${people(affected)} will get the access this role gives.`
                : undefined,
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
            toast.error(apiError(requestError, "Unable to update role status."));
        } finally {
            setBusy(false);
        }
    };

    const nothingToGive = canCreate && formReady && offeredFor(null).length === 0;
    const createButton = canCreate && <Button disabled={!formReady || nothingToGive} onClick={() => setForm({})}>Create role</Button>;

    return (
        <div className="ui-stack">
            <div className="ui-row">
                <p className="ui-row__grow ui-block__hint">{intro}</p>
                {roles.length > 0 && createButton}
            </div>
            {permissionsError && <p className="ui-field__error" role="alert">{permissionsError}</p>}
            {nothingToGive && <p className="ui-note ui-note--attention">There are no permissions to put in a role here yet, so a role cannot be created.</p>}

            {!roles.length ? (
                <EmptyState title={`No ${SCOPE_LABELS[scope].toLowerCase()} roles`} message={emptyMessage}>{createButton}</EmptyState>
            ) : (
                <div className="role-layout">
                    <div className="ui-stack">
                        {roles.length > 6 && <FormField label="Find a role" value={search} onChange={(e) => setSearch(e.target.value)} />}
                        {filtered.length ? (
                            <ul className="role-list role-card" aria-label="Roles">
                                {filtered.map((role) => {
                                    const pct = pctOf(role);
                                    return (
                                        <li key={role.id}>
                                            <button type="button" className="role-item" aria-current={role.id === selected.id || undefined} onClick={() => setSelectedId(role.id)}>
                                                <span className="role-item__body">
                                                    <span className="role-item__name-row">
                                                        <strong>{words(role.name)}</strong>
                                                        {!role.active && <span className="ui-badge ui-badge--warning">Inactive</span>}
                                                    </span>
                                                    <span className="ui-table__sub">{countOf(role)} · {people(role.assignedUserCount || 0)}</span>
                                                </span>
                                                {!permissionsError && !listHidden && (
                                                    <span className="role-item__meter" aria-hidden="true">
                                                        <span style={{ width: `${pct}%` }} />
                                                    </span>
                                                )}
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        ) : (
                            <p className="ui-block__hint">No role matches your search</p>
                        )}
                    </div>

                    {selected && (
                        <section className="role-detail role-card" aria-label={words(selected.name)}>
                            <div className="ui-row">
                                <div className="ui-row__grow">
                                    <div className="ui-row">
                                        <h2>{words(selected.name)}</h2>
                                        <RoleBadges role={selected} />
                                    </div>
                                    <p className="ui-block__hint">{place} · {people(selected.assignedUserCount || 0)} · {countOf(selected)}</p>
                                </div>
                                <span className="ui-page-header__actions">
                                    {roleActions?.(selected)}
                                    {canUpdate && !lockedReason && (
                                        <>
                                            <Button variant="secondary" disabled={!formReady} onClick={() => setForm({ role: selected })}>Edit</Button>
                                            <Button variant="secondary" disabled={busy} onClick={() => changeStatus(selected)}>
                                                {selected.active ? "Deactivate" : "Activate"}
                                            </Button>
                                        </>
                                    )}
                                </span>
                            </div>
                            {selected.templateId && (
                                <p className="ui-note">
                                    Made from the shared role {words(selected.templateName)}. Changes here apply only to {place}. Other stores keep their own permissions.
                                </p>
                            )}
                            {lockedReason && <p className="ui-note">{lockedReason}</p>}
                            <PermissionGrid key={selected.id} permissions={shownFor(selected)} selected={selected.permissions || []} showCodes={false} />
                        </section>
                    )}
                </div>
            )}

            {form && (
                <RoleFormDrawer
                    role={form.role}
                    scope={scope}
                    organizationId={organizationId}
                    storeId={storeId}
                    place={`${SCOPE_LABELS[scope]} role · ${place}`}
                    roles={roles}
                    permissions={offeredFor(form.role)}
                    nameLocked={Boolean(form.role?.templateId)}
                    note={form.role?.templateId ? `Changes apply only to ${place}. Other stores keep their own permissions.` : undefined}
                    onClose={() => setForm(null)}
                    onSaved={() => {
                        setForm(null);
                        reload();
                        refreshPermissions?.().catch(() => {});
                    }}
                />
            )}
            {confirmDialog}
        </div>
    );
}
