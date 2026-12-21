import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { formatRoleName } from "../owner/components/platformAdmins/formatRoleName";
import useLoad from "../owner/components/organizations/useLoad";
import { listStoreRoles } from "../services/peopleSetupService";
import { assignRole, giveRoleError } from "../services/userManagementService";
import { NEEDS_ROLE_EVENT, storeHomePath, useOwnerStoreSwitch } from "../utils/ownerWorkspace";
import Button from "./ui/Button";
import Dialog from "./ui/Dialog";
import { ErrorState, LoadingState } from "./ui/StateViews";

// The server never lets the Platform Owner take a store role that holds one of these
// (ConfigurablePermissionService.isAdministrativePermission).
const ADMIN_CODES = new Set([
    "STORES.VIEW", "STORES.CREATE", "STORES.UPDATE",
    "ROLES.VIEW", "ROLES.CREATE", "ROLES.UPDATE", "ROLES.ASSIGN",
    "PERMISSIONS.VIEW", "PERMISSIONS.MANAGE",
    "EMPLOYEES.VIEW", "EMPLOYEES.CREATE", "EMPLOYEES.UPDATE",
    "STORE_ACCESS.MANAGE", "STORE_PERMISSIONS.DELEGATE",
]);

function unavailableReason(role) {
    const codes = role.permissions || [];
    if (codes.some((code) => ADMIN_CODES.has(code))) return "It manages staff or roles, so you cannot give it to yourself.";
    if (!storeHomePath(codes)) return "It has no daily work page to open.";
    return "";
}

function NeedsRole({ store, onClose }) {
    const { user } = useAuth();
    const navigate = useNavigate();
    const { openStore } = useOwnerStoreSwitch();
    const load = useCallback(() => listStoreRoles(store.id), [store.id]);
    const roles = useLoad(load, "Unable to load this store's roles");
    const [picked, setPicked] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const all = (roles.data || []).map((role) => ({ ...role, reason: unavailableReason(role) }));
    const usable = all.filter((role) => !role.reason);
    const roleId = picked || (usable.length === 1 ? String(usable[0].id) : "");
    const name = store.storeName || "this store";

    const goTo = (view) => {
        onClose();
        navigate(`/owner/organizations/${store.organizationId}/stores?store=${store.id}&view=${view}`);
    };

    const give = async () => {
        setBusy(true);
        setError("");
        try {
            await assignRole({ userId: user.userId, roleId, storeId: store.id });
        } catch (e) {
            setError(giveRoleError(e));
            setBusy(false);
            return;
        }
        if (await openStore(store.id, { askForRole: false })) {
            onClose();
            return;
        }
        setError(`You have the role now, but ${name} did not open. The store may not be allowed to use the role's permissions. Check Store permissions.`);
        setBusy(false);
    };

    return (
        <Dialog
            title={`You have no role in ${name} yet`}
            onClose={busy ? undefined : onClose}
            footer={
                <>
                    <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
                    {usable.length > 0 && (
                        <Button onClick={give} disabled={!roleId} loading={busy}>Give me this role and open store</Button>
                    )}
                </>
            }
        >
            <p>
                Running the platform does not include daily work in a store, such as sales or stock.
                Give yourself a role in {name} to work there.
            </p>
            {roles.loading ? (
                <LoadingState message="Loading roles…" />
            ) : roles.error ? (
                <ErrorState message={roles.error} onRetry={roles.reload} />
            ) : (
                <>
                    {all.length > 0 && (
                        <fieldset className="store-roles" disabled={busy}>
                            <legend className="ui-field__label">Role in {name}</legend>
                            {[...usable, ...all.filter((role) => role.reason)].map((role) => (
                                <label key={role.id} className={role.reason ? "store-roles__item store-roles__item--off" : "store-roles__item"}>
                                    <input
                                        type="radio"
                                        name="own-store-role"
                                        value={role.id}
                                        disabled={Boolean(role.reason)}
                                        checked={String(role.id) === roleId}
                                        onChange={() => setPicked(String(role.id))}
                                    />
                                    <span>
                                        {formatRoleName(role.name)}
                                        {role.reason && <small>{role.reason}</small>}
                                    </span>
                                </label>
                            ))}
                        </fieldset>
                    )}
                    {usable.length === 0 && (
                        <p className="ui-note">
                            {all.length ? "None of this store's roles can be given to you." : "This store has no roles yet."}
                            {" "}Create a role with daily work only, for example sales and inventory, then open the store again.
                        </p>
                    )}
                    {store.organizationId != null && (
                        <div className="ui-row">
                            <Button small variant="secondary" disabled={busy} onClick={() => goTo("roles")}>Store roles</Button>
                            {error && <Button small variant="secondary" disabled={busy} onClick={() => goTo("permissions")}>Store permissions</Button>}
                        </div>
                    )}
                </>
            )}
            {error && <p className="ui-field__error" role="alert">{error}</p>}
        </Dialog>
    );
}

/** Opens when the Platform Owner picks a store in which they have no daily work (see openStore). */
export default function OpenStoreDialog() {
    const [store, setStore] = useState(null);
    useEffect(() => {
        const show = (event) => setStore(event.detail);
        window.addEventListener(NEEDS_ROLE_EVENT, show);
        return () => window.removeEventListener(NEEDS_ROLE_EVENT, show);
    }, []);
    return store ? <NeedsRole key={store.id} store={store} onClose={() => setStore(null)} /> : null;
}
