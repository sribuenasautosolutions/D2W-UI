import { useCallback, useState } from "react";
import toast from "react-hot-toast";
import Button from "../../../components/ui/Button";
import FormField from "../../../components/ui/FormField";
import SlideOverDrawer from "../../../components/ui/SlideOverDrawer";
import { ErrorState, LoadingState } from "../../../components/ui/StateViews";
import useConfirm from "../../../components/ui/useConfirm";
import { useAuthState } from "../../../auth/AuthContext";
import api from "../../../services/api";
import { apiError, listOrganizationStores, listPermissionCatalogue } from "../../../services/organizationService";
import { listStoreRoles, setUpStore } from "../../../services/peopleSetupService";
import {
    assignRole,
    deactivateAssignment,
    getUserAssignments,
    getUserStoreAccess,
    giveRoleError,
    grantUserStoreAccess,
    listRoles,
    revokeUserStoreAccess,
} from "../../../services/userManagementService";
import { formatRoleName } from "../platformAdmins/formatRoleName";
import { formatDate } from "../../../utils/formatDate";
import { initials } from "../simple/initials";
import { endedRoles } from "./memberAccess";
import { accessWithoutOldRoles, removeStoreAccessQuestion } from "./storeAccessQuestion";
import PermissionGrid from "../roles/PermissionGrid";
import useLoad from "./useLoad";
import "../roles/roles.css";
import "./organizations.css";

const NEW_STORE_ROLE = "__new__";

/** Simple "+ Add role" picker for one store card. */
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
    if (!offered.length) return <p className="org-muted">All roles in this store are already added.</p>;
    return (
        <div className="store-access-card__add">
            <FormField label="Add role" as="select" value={roleId} onChange={(e) => setRoleId(e.target.value)}>
                <option value="">Choose a role</option>
                {offered.map((r) => (
                    <option key={r.id} value={String(r.id)}>{formatRoleName(r.name)}</option>
                ))}
            </FormField>
            <Button small variant="secondary" disabled={!roleId || busy} onClick={() => onAdd(roleId, () => setRoleId(""))}>
                Add
            </Button>
        </div>
    );
}

/**
 * Clean slide-over drawer matching the reference template:
 * - Company role (organization-wide)
 * - Stores & roles (one simple card per store)
 * - Assign to a store
 */
export default function MemberAccessDialog({
    organization,
    member,
    onClose,
    canGiveStores = false,
    canGiveRoles = false,
    canManageOrganizationRoles = false,
    isPlatformOwner = false,
    onChanged,
}) {
    const { user } = useAuthState();
    const [busy, setBusy] = useState(false);
    const [grantStoreId, setGrantStoreId] = useState("");
    const [grantRoleId, setGrantRoleId] = useState("");
    const [newRoleName, setNewRoleName] = useState("");
    const [newRolePerms, setNewRolePerms] = useState(() => new Set());
    const [orgRoleId, setOrgRoleId] = useState("");
    const [confirm, confirmDialog] = useConfirm();

    const load = useCallback(async () => {
        const [stores, access, assignments, roles, catalogue] = await Promise.all([
            listOrganizationStores(organization.id),
            getUserStoreAccess(member.userId),
            getUserAssignments(member.userId),
            listRoles(),
            listPermissionCatalogue().catch(() => []),
        ]);
        const activeStores = stores.filter((s) => s.isActive !== false);
        const storePermList = (Array.isArray(catalogue) ? catalogue : []).filter(
            (p) => p && (p.active ?? p.isActive) !== false && p.scope === "STORE"
        );
        const storeNames = new Map(stores.map((s) => [String(s.id), s.storeName]));
        const roleById = new Map(roles.map((r) => [String(r.id), r]));
        const orgRoleList = roles
            .filter((r) => r.active && r.scope === "ORGANIZATION" && String(r.organizationId) === String(organization.id))
            .sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
        const storeRolesMap = new Map();
        for (const r of roles) {
            if (!r.active || r.scope !== "STORE" || r.storeId == null) continue;
            const key = String(r.storeId);
            if (!storeRolesMap.has(key)) storeRolesMap.set(key, []);
            storeRolesMap.get(key).push(r);
        }
        const accessStores = access
            .filter((a) => a.active && storeNames.has(String(a.storeId)))
            .map((a) => ({ id: a.storeId, name: storeNames.get(String(a.storeId)) }));
        return {
            orgRoleList,
            storeRolesMap,
            storePermList,
            stores: accessStores,
            storesWithoutAccess: activeStores
                .filter((s) => !accessStores.some((a) => String(a.id) === String(s.id)))
                .map((s) => ({
                    id: s.id,
                    name: s.storeName,
                    hadAccess: access.some((a) => !a.active && String(a.storeId) === String(s.id)),
                })),
            allStores: activeStores.map((s) => ({ id: s.id, name: s.storeName })),
            roles: assignments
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
                    where: storeNames.get(String(a.storeId)) || organization.name,
                    active: a.active,
                    revokedAt: a.revokedAt,
                })),
        };
    }, [organization.id, organization.name, member.userId]);
    const { data, loading, error, reload } = useLoad(load, "Unable to load this person's roles");

    const run = async (action, success, describe = (e) => apiError(e, "That change was not saved")) => {
        setBusy(true);
        try {
            await action();
            toast.success(success);
            reload();
            onChanged?.();
        } catch (e) {
            toast.error(describe(e));
        } finally {
            setBusy(false);
        }
    };

    const removeStore = async (store) => {
        if (await confirm(removeStoreAccessQuestion(member.userName, store.name))) {
            run(() => revokeUserStoreAccess(member.userId, store.id), "Removed from store");
        }
    };

    const orgActive = organization.isActive !== false;
    const editable = orgActive && member.status === "ACTIVE";
    const storesEditable = editable && canGiveStores;
    const rolesEditable = editable && canGiveRoles;
    const isOwner = member.isPrimaryAdmin === true;
    const held = (data?.roles || []).filter((r) => r.active);
    const organizationRoles = held.filter((r) => !r.storeId);
    const ended = endedRoles(data?.roles || []);
    const rolesIn = (storeId) => held.filter((r) => String(r.storeId) === String(storeId));
    const hasRecord = (storeId) => data.stores.some((s) => String(s.id) === String(storeId));
    const shownStores = !data
        ? []
        : isOwner
          ? data.allStores
          : [
                ...data.stores,
                ...[...new Map(held.filter((r) => r.storeId && !hasRecord(r.storeId)).map((r) => [String(r.storeId), { id: r.storeId, name: r.where }])).values()],
            ];
    const ownAdmin = member.isPrimaryAdmin === true && String(member.userId) === String(user?.userId);
    const canRemove = (r) => !ownAdmin && (r.storeId ? rolesEditable : editable && canManageOrganizationRoles);

    const roleChip = (r, brand = false) => (
        <span key={r.id} className={`people-chip${brand ? " people-chip--brand" : ""}`}>
            {r.name}
            {canRemove(r) && (
                <button
                    type="button"
                    className="people-chip__remove"
                    aria-label={`Remove ${r.name}`}
                    disabled={busy}
                    onClick={() => run(() => deactivateAssignment(r.id), `${r.name} removed`)}
                >
                    ×
                </button>
            )}
        </span>
    );

    return (
        <SlideOverDrawer
            title={member.userName}
            subtitle={member.email || organization.name}
            onClose={onClose}
            footer={<Button variant="secondary" onClick={onClose}>Done</Button>}
        >
            {loading ? (
                <LoadingState message="Loading…" />
            ) : error ? (
                <ErrorState message={error} onRetry={reload} />
            ) : (
                <div className="ui-stack">
                    {ownAdmin && (
                        <p className="org-note">You are the Owner. Ask the Platform Owner to transfer ownership before removing your own access.</p>
                    )}

                    {/* Section 1: Company role */}
                    <section className="store-access-card" aria-label="Company role">
                        <div className="store-access-card__head">
                            <strong>Company role</strong>
                            {isOwner && <span className="people-chip people-chip--brand">Owner</span>}
                        </div>
                        {isOwner && (
                            <p className="org-muted">Manages {organization.name} and can open every store.</p>
                        )}
                        {organizationRoles.length ? (
                            <div className="store-access-card__roles">
                                {organizationRoles.map((r) => roleChip(r, true))}
                            </div>
                        ) : (
                            !isOwner && <p className="org-muted">No company role assigned.</p>
                        )}
                        {editable && canManageOrganizationRoles && !isOwner && (() => {
                            const takenOrg = new Set(organizationRoles.map((r) => String(r.roleId)));
                            const availableOrg = (data.orgRoleList || []).filter((r) => !takenOrg.has(String(r.id)));
                            if (!availableOrg.length) return null;
                            return (
                                <div className="store-access-card__add">
                                    <FormField label="Add company role" as="select" value={orgRoleId} onChange={(e) => setOrgRoleId(e.target.value)}>
                                        <option value="">Choose a role</option>
                                        {availableOrg.map((r) => (
                                            <option key={r.id} value={String(r.id)}>{formatRoleName(r.name)}</option>
                                        ))}
                                    </FormField>
                                    <Button
                                        small
                                        variant="secondary"
                                        disabled={!orgRoleId || busy}
                                        onClick={() =>
                                            run(
                                                () => assignRole({ userId: member.userId, roleId: Number(orgRoleId), storeId: null }),
                                                "Company role added",
                                                giveRoleError
                                            ).then(() => setOrgRoleId(""))
                                        }
                                    >
                                        Add
                                    </Button>
                                </div>
                            );
                        })()}
                    </section>

                    {/* Section 2: Stores & roles */}
                    <section className="ui-stack" aria-label="Stores and roles">
                        <strong>Stores &amp; roles</strong>
                        {!shownStores.length && <p className="org-muted">Not assigned to any store yet.</p>}
                        {shownStores.map((store) => {
                            const roles = rolesIn(store.id);
                            return (
                                <div key={store.id} className="store-access-card">
                                    <div className="store-access-card__head">
                                        <div className="people-identity">
                                            <span className="people-avatar people-avatar--store" aria-hidden="true">
                                                {initials(store.name)}
                                            </span>
                                            <span className="people-name">
                                                <strong>{store.name}</strong>
                                                {isOwner ? (
                                                    <small>All stores included</small>
                                                ) : !hasRecord(store.id) ? (
                                                    <small>Removed from store</small>
                                                ) : null}
                                            </span>
                                        </div>
                                        {hasRecord(store.id) && storesEditable && !ownAdmin && (
                                            <Button small variant="secondary" disabled={busy} onClick={() => removeStore(store)}>
                                                Remove from store
                                            </Button>
                                        )}
                                    </div>

                                    <div className="store-access-card__roles">
                                        {roles.length ? (
                                            roles.map((r) => roleChip(r))
                                        ) : (
                                            !isOwner && <span className="org-muted">No role in this store yet.</span>
                                        )}
                                    </div>

                                    {rolesEditable && hasRecord(store.id) && !roles.some((r) => String(r.name || "").trim().toLowerCase() === "store owner") && (
                                        <StoreRoleAdder
                                            organization={organization}
                                            store={store}
                                            isPlatformOwner={isPlatformOwner}
                                            busy={busy}
                                            taken={new Set(roles.map((r) => String(r.roleId)))}
                                            onAdd={(roleId, done) =>
                                                run(
                                                    () => assignRole({ userId: member.userId, roleId: Number(roleId), storeId: Number(store.id) }),
                                                    "Role added",
                                                    giveRoleError
                                                ).then(done)
                                            }
                                        />
                                    )}
                                </div>
                            );
                        })}

                        {!isOwner && storesEditable && data.storesWithoutAccess.length > 0 && (() => {
                            const rolesForSelectedStore = grantStoreId ? (data.storeRolesMap?.get(String(grantStoreId)) || []) : [];
                            const creatingNewRole = grantRoleId === NEW_STORE_ROLE;
                            const storePermList = data.storePermList || [];
                            const setNewPerms = (codes, on) => {
                                setNewRolePerms((prev) => {
                                    const next = new Set(prev);
                                    for (const c of codes) {
                                        if (on) next.add(c);
                                        else next.delete(c);
                                    }
                                    return next;
                                });
                            };
                            const canSubmitAssign =
                                Boolean(grantStoreId) &&
                                !busy &&
                                (rolesEditable
                                    ? creatingNewRole
                                        ? newRoleName.trim().length >= 2
                                        : Boolean(grantRoleId)
                                    : true);
                            return (
                                <div className="store-access-card">
                                    <strong>Assign to a store</strong>
                                    <div className="store-access-card__add" style={{ borderTop: "none", paddingTop: 0 }}>
                                        <FormField
                                            label="Store"
                                            as="select"
                                            value={grantStoreId}
                                            onChange={(e) => {
                                                setGrantStoreId(e.target.value);
                                                setGrantRoleId("");
                                                setNewRoleName("");
                                                setNewRolePerms(new Set());
                                            }}
                                        >
                                            <option value="">Choose a store</option>
                                            {data.storesWithoutAccess.map((s) => (
                                                <option key={s.id} value={String(s.id)}>{s.name}</option>
                                            ))}
                                        </FormField>
                                        {rolesEditable && grantStoreId && (
                                            <FormField
                                                label="Role"
                                                as="select"
                                                value={grantRoleId}
                                                onChange={(e) => {
                                                    setGrantRoleId(e.target.value);
                                                    if (e.target.value === NEW_STORE_ROLE) {
                                                        setNewRolePerms(new Set());
                                                    }
                                                }}
                                            >
                                                <option value="">Choose a role</option>
                                                {rolesForSelectedStore.map((r) => (
                                                    <option key={r.id} value={String(r.id)}>{formatRoleName(r.name)}</option>
                                                ))}
                                                <option value={NEW_STORE_ROLE}>+ Create new role</option>
                                            </FormField>
                                        )}
                                        {!creatingNewRole && (
                                            <Button
                                                small
                                                disabled={!canSubmitAssign}
                                                onClick={() =>
                                                    run(async () => {
                                                        await grantUserStoreAccess(member.userId, Number(grantStoreId));
                                                        if (grantRoleId) {
                                                            await assignRole({
                                                                userId: member.userId,
                                                                roleId: Number(grantRoleId),
                                                                storeId: Number(grantStoreId),
                                                            });
                                                        }
                                                    }, grantRoleId ? "Assigned to store with role" : "Assigned to store", giveRoleError).then(() => {
                                                        setGrantStoreId("");
                                                        setGrantRoleId("");
                                                    })
                                                }
                                            >
                                                Assign
                                            </Button>
                                        )}
                                    </div>
                                    {rolesEditable && grantStoreId && creatingNewRole && (
                                        <div className="ui-stack" style={{ paddingTop: 8, borderTop: "1px solid #f1f5f9" }}>
                                            <FormField
                                                label="New role name"
                                                value={newRoleName}
                                                maxLength={80}
                                                disabled={busy}
                                                placeholder="For example, Cashier or Store Owner"
                                                onChange={(e) => setNewRoleName(e.target.value)}
                                            />
                                            {storePermList.length > 0 && (
                                                <>
                                                    <div className="drawer-perms__bar">
                                                        <span className="role-muted">{newRolePerms.size} / {storePermList.length} permissions</span>
                                                        <div className="ui-row">
                                                            <Button small variant="secondary" disabled={busy} onClick={() => setNewPerms(storePermList.map((p) => p.code), true)}>
                                                                Select all
                                                            </Button>
                                                            <Button small variant="secondary" disabled={busy} onClick={() => setNewRolePerms(new Set())}>
                                                                Clear all
                                                            </Button>
                                                        </div>
                                                    </div>
                                                    <PermissionGrid
                                                        permissions={storePermList}
                                                        selected={[...newRolePerms]}
                                                        onToggle={(code) => setNewPerms([code], !newRolePerms.has(code))}
                                                        onToggleModule={setNewPerms}
                                                        showCodes={false}
                                                    />
                                                </>
                                            )}
                                            <div className="ui-row" style={{ justifyContent: "flex-end" }}>
                                                <Button
                                                    small
                                                    disabled={!canSubmitAssign}
                                                    onClick={() =>
                                                        run(async () => {
                                                            await grantUserStoreAccess(member.userId, Number(grantStoreId));
                                                            const createdRole = await api.post("/access-control/roles", {
                                                                name: newRoleName.trim(),
                                                                scope: "STORE",
                                                                organizationId: null,
                                                                storeId: Number(grantStoreId),
                                                                permissions: [...newRolePerms],
                                                            });
                                                            const createdRoleId = createdRole.data?.id;
                                                            if (createdRoleId) {
                                                                await assignRole({
                                                                    userId: member.userId,
                                                                    roleId: Number(createdRoleId),
                                                                    storeId: Number(grantStoreId),
                                                                });
                                                            }
                                                        }, `Created ${newRoleName.trim()} and assigned to store`, giveRoleError).then(() => {
                                                            setGrantStoreId("");
                                                            setGrantRoleId("");
                                                            setNewRoleName("");
                                                            setNewRolePerms(new Set());
                                                        })
                                                    }
                                                >
                                                    Create role &amp; Assign
                                                </Button>
                                            </div>
                                        </div>
                                    )}
                                    {data.storesWithoutAccess.some((s) => s.hadAccess && String(s.id) === grantStoreId) && (
                                        <p className="org-note">{accessWithoutOldRoles(member.userName)}</p>
                                    )}
                                </div>
                            );
                        })()}
                    </section>

                    {ended.length > 0 && (
                        <details>
                            <summary className="ui-link">Past roles ({ended.length})</summary>
                            <p className="org-muted">History only. These do not give access now.</p>
                            <ul className="org-list">
                                {ended.map((r) => (
                                    <li key={r.id}>
                                        <span>{r.name}</span>
                                        <span className="org-muted">{r.where}{r.revokedAt && `, ended ${formatDate(r.revokedAt)}`}</span>
                                    </li>
                                ))}
                            </ul>
                        </details>
                    )}
                </div>
            )}
            {confirmDialog}
        </SlideOverDrawer>
    );
}
