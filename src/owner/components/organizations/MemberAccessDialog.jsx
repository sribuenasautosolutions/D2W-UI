import { useCallback, useState } from "react";
import toast from "react-hot-toast";
import Button from "../../../components/ui/Button";
import Dialog from "../../../components/ui/Dialog";
import FormField from "../../../components/ui/FormField";
import { ErrorState, LoadingState } from "../../../components/ui/StateViews";
import { apiError, listOrganizationStores } from "../../../services/organizationService";
import { listStoreRoles, setUpStore } from "../../../services/peopleSetupService";
import {
    assignRole,
    deactivateAssignment,
    getUserAssignments,
    getUserStoreAccess,
    grantUserStoreAccess,
    listRoles,
} from "../../../services/userManagementService";
import { formatRoleName } from "../platformAdmins/formatRoleName";
import useLoad from "./useLoad";

/** Store roles the caller may hand out in one store: the owner's visit also creates Manager/Employee. */
function StoreRoleAdder({ organization, store, isPlatformOwner, taken, busy, onAdd }) {
    const load = useCallback(
        () => (isPlatformOwner ? setUpStore(organization.id, store.id) : listStoreRoles(store.id)),
        [isPlatformOwner, organization.id, store.id]
    );
    const roles = useLoad(load, "Unable to load roles");
    const [roleId, setRoleId] = useState("");
    const offered = (roles.data || []).filter((r) => !taken.has(String(r.id)));

    if (roles.loading) return <p className="org-muted">Loading roles…</p>;
    if (roles.error) return <p className="org-error">{roles.error}</p>;
    if (!offered.length) return <p className="org-muted">No other role to give in {store.name}.</p>;
    return (
        <div className="org-actions">
            <FormField label={`Add a role in ${store.name}`} as="select" value={roleId} onChange={(e) => setRoleId(e.target.value)}>
                <option value="">Choose a role</option>
                {offered.map((r) => (
                    <option key={r.id} value={String(r.id)}>{formatRoleName(r.name)}</option>
                ))}
            </FormField>
            <Button small variant="secondary" disabled={!roleId || busy} onClick={() => onAdd(roleId, () => setRoleId(""))}>
                Add role
            </Button>
        </div>
    );
}

/**
 * A member's stores and roles inside this organization, and (when allowed) changing them:
 * give store access, add a store role, remove a role. Uses only existing endpoints:
 * POST /access-control/users/{id}/stores/{storeId}, POST /access-control/assignments,
 * PUT /access-control/assignments/{id}/deactivate. The backend still checks every change.
 * Anything outside this organization is left out.
 */
export default function MemberAccessDialog({ organization, member, onClose, canManage = false, isPlatformOwner = false, onChanged }) {
    const [busy, setBusy] = useState(false);
    const [grantStoreId, setGrantStoreId] = useState("");

    const load = useCallback(async () => {
        const [stores, access, assignments, roles] = await Promise.all([
            listOrganizationStores(organization.id),
            getUserStoreAccess(member.userId),
            getUserAssignments(member.userId),
            listRoles(),
        ]);
        const activeStores = stores.filter((s) => s.isActive !== false);
        const storeNames = new Map(stores.map((s) => [String(s.id), s.storeName]));
        const roleById = new Map(roles.map((r) => [String(r.id), r]));
        const accessStores = access
            .filter((a) => a.active && storeNames.has(String(a.storeId)))
            .map((a) => ({ id: a.storeId, name: storeNames.get(String(a.storeId)) }));
        return {
            stores: accessStores,
            storesWithoutAccess: activeStores
                .filter((s) => !accessStores.some((a) => String(a.id) === String(s.id)))
                .map((s) => ({ id: s.id, name: s.storeName })),
            roles: assignments
                .filter((a) => a.active)
                .map((a) => ({ ...a, role: roleById.get(String(a.roleId)) }))
                .filter(
                    (a) =>
                        storeNames.has(String(a.storeId)) ||
                        (a.role?.scope === "ORGANIZATION" && String(a.role.organizationId) === String(organization.id))
                )
                .map((a) => ({
                    id: a.id,
                    roleId: a.roleId,
                    storeId: a.storeId,
                    name: formatRoleName(a.role?.name || `Role #${a.roleId}`),
                    where: storeNames.get(String(a.storeId)) || "Whole organization",
                })),
        };
    }, [organization.id, member.userId]);
    const { data, loading, error, reload } = useLoad(load, "Unable to load this member's access");

    const run = async (action, success) => {
        setBusy(true);
        try {
            await action();
            toast.success(success);
            reload();
            onChanged?.();
        } catch (e) {
            toast.error(apiError(e, "That change was not saved"));
        } finally {
            setBusy(false);
        }
    };

    const orgActive = organization.isActive !== false;
    const editable = canManage && orgActive && member.status === "ACTIVE";

    return (
        <Dialog
            title={`Access of ${member.userName}`}
            onClose={onClose}
            wide
            footer={<Button variant="secondary" onClick={onClose}>Close</Button>}
        >
            {loading ? (
                <LoadingState message="Loading access…" />
            ) : error ? (
                <ErrorState message={error} onRetry={reload} />
            ) : (
                <>
                    <strong>Store access</strong>
                    {data.stores.length ? (
                        <ul className="org-list">{data.stores.map((s) => <li key={s.id}>{s.name}</li>)}</ul>
                    ) : (
                        <p className="org-muted">No store in this organization</p>
                    )}
                    {editable && data.storesWithoutAccess.length > 0 && (
                        <div className="org-actions">
                            <FormField label="Give access to a store" as="select" value={grantStoreId} onChange={(e) => setGrantStoreId(e.target.value)}>
                                <option value="">Choose a store</option>
                                {data.storesWithoutAccess.map((s) => (
                                    <option key={s.id} value={String(s.id)}>{s.name}</option>
                                ))}
                            </FormField>
                            <Button
                                small
                                variant="secondary"
                                disabled={!grantStoreId || busy}
                                onClick={() =>
                                    run(() => grantUserStoreAccess(member.userId, Number(grantStoreId)), "Store access given").then(() =>
                                        setGrantStoreId("")
                                    )
                                }
                            >
                                Give access
                            </Button>
                        </div>
                    )}

                    <strong>Roles</strong>
                    {data.roles.length ? (
                        <ul className="org-list">
                            {data.roles.map((r) => (
                                <li key={r.id}>
                                    <span>{r.name}</span>
                                    <span className="org-actions">
                                        <span className="org-muted">{r.where}</span>
                                        {editable && (
                                            <Button
                                                small
                                                variant="secondary"
                                                disabled={busy}
                                                onClick={() => run(() => deactivateAssignment(r.id), `${r.name} removed`)}
                                            >
                                                Remove
                                            </Button>
                                        )}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p className="org-muted">No role in this organization</p>
                    )}

                    {editable &&
                        data.stores.map((store) => (
                            <StoreRoleAdder
                                key={store.id}
                                organization={organization}
                                store={store}
                                isPlatformOwner={isPlatformOwner}
                                busy={busy}
                                taken={new Set(data.roles.filter((r) => String(r.storeId) === String(store.id)).map((r) => String(r.roleId)))}
                                onAdd={(roleId, done) =>
                                    run(() => assignRole({ userId: member.userId, roleId: Number(roleId), storeId: Number(store.id) }), "Role added").then(done)
                                }
                            />
                        ))}
                    {editable && !data.stores.length && (
                        <p className="org-muted">Give access to a store first, then add a role in it.</p>
                    )}
                </>
            )}
        </Dialog>
    );
}
