import { useMemo, useState, useEffect } from "react";
import api from "../../../services/api";
import toast from "react-hot-toast";
import UserProfileForm from "./UserProfileForm";
import { buildUserCreatePayload } from "./userFormHelpers";
import {
    createUser,
    extractApiError,
    extractFieldErrors,
} from "../../../services/userManagementService";
import { formatRoleName } from "../platformAdmins/formatRoleName";

/**
 * "Add staff" form. Sending a store and a STORE role in one POST /users makes the backend add
 * the organization membership, the store access and the role assignment together.
 * - Platform Owner may instead create a platform team member: a storeless account with no access
 *   until Platform access is given in the User Details Drawer.
 * - Everyone else needs EMPLOYEES.CREATE and must choose an authorized store and role.
 */
function CreateUserModal({
    isPlatformOwner = false,
    canCreate = false,
    stores = [],
    organizations = [],
    roles = [],
    onCreated,
    onClose,
}) {
    const [kind, setKind] = useState("STAFF");
    const isStaff = !isPlatformOwner || kind === "STAFF";
    // The Platform Owner's store list is not the header's store selector, so it is loaded here.
    const [ownerStores, setOwnerStores] = useState(null);
    const storeOptions = isPlatformOwner ? ownerStores || [] : stores;
    const singleStore = !isPlatformOwner && stores.length === 1 && stores[0]?.id != null ? stores[0] : null;
    const [selectedStoreId, setSelectedStoreId] = useState(
        singleStore ? String(singleStore.id) : ""
    );
    const [selectedRoleId, setSelectedRoleId] = useState("");
    const [busy, setBusy] = useState(false);
    const [serverError, setServerError] = useState("");
    const [fieldErrors, setFieldErrors] = useState({});

    useEffect(() => {
        if (!isPlatformOwner) return undefined;
        let live = true;
        api.get("/access-control/stores").then(
            (response) => live && setOwnerStores(Array.isArray(response.data) ? response.data : []),
            (err) => {
                if (!live) return;
                setOwnerStores([]);
                setServerError(extractApiError(err, "Unable to load stores"));
            }
        );
        return () => {
            live = false;
        };
    }, [isPlatformOwner]);

    const isStoreOwnerRole = (r) =>
        String(r?.name || "").trim().toLowerCase().replace(/\s+/g, "_") === "store_owner";

    const storeRoles = useMemo(
        () =>
            roles.filter(
                (r) =>
                    r.active &&
                    r.scope === "STORE" &&
                    String(r.storeId) === String(selectedStoreId) &&
                    !(isStoreOwnerRole(r) && Number(r.assignedUserCount || 0) > 0)
            ),
        [roles, selectedStoreId]
    );

    const storeLabel = (store) => {
        const organization = organizations.find((o) => String(o.id) === String(store.organizationId));
        return organization ? `${store.storeName} (${organization.name})` : store.storeName;
    };

    const handleSubmit = async (values) => {
        if (!canCreate || busy) return;
        setServerError("");
        setFieldErrors({});

        if (isStaff && (!selectedStoreId || !selectedRoleId)) {
            setServerError("Select a store and a role.");
            return;
        }

        const payload = isStaff
            ? buildUserCreatePayload(values, {
                  roleId: Number(selectedRoleId),
                  storeId: Number(selectedStoreId),
              })
            : buildUserCreatePayload(values, { roleId: null, storeId: null });

        setBusy(true);
        try {
            const created = await createUser(payload);
            toast.success(isStaff ? "Staff added with store and role." : "Account created. Now give platform access.");
            onCreated?.(created);
        } catch (err) {
            setServerError(extractApiError(err, "Unable to create user"));
            setFieldErrors(extractFieldErrors(err));
        } finally {
            setBusy(false);
        }
    };

    if (!canCreate) return null;

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-user-title"
        >
            <div className="my-auto w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-2xl bg-white shadow-xl">
                <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                    <div>
                        <h2 id="create-user-title" className="text-base font-semibold text-slate-900">
                            Add staff
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                            {isStaff
                                ? singleStore
                                    ? `Adding staff to ${singleStore.storeName}`
                                    : "One step: the person gets this store and role"
                                : "Creates an account only. Give it Platform access next"}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={busy}
                        className="rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-slate-100"
                    >
                        ✕
                    </button>
                </div>

                <div className="space-y-3 px-5 pt-4 pb-5">
                    {isPlatformOwner && (
                        <div>
                            <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="new-user-kind">Who is this person?</label>
                            <select
                                id="new-user-kind"
                                value={kind}
                                disabled={busy}
                                onChange={(e) => {
                                    setKind(e.target.value);
                                    setServerError("");
                                }}
                                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                            >
                                <option value="STAFF">Staff of a customer's store</option>
                                <option value="PLATFORM">My platform team (no store)</option>
                            </select>
                        </div>
                    )}

                    {isStaff && (
                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                            {singleStore ? (
                                <div className="space-y-2.5">
                                    <div className="flex items-center justify-between text-xs">
                                        <span className="font-medium text-slate-500">Store</span>
                                        <span className="font-semibold text-slate-900">{singleStore.storeName}</span>
                                    </div>
                                    <div>
                                        <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="new-user-role">Role *</label>
                                        <select
                                            id="new-user-role"
                                            value={selectedRoleId}
                                            disabled={busy}
                                            onChange={(e) => setSelectedRoleId(e.target.value)}
                                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                                        >
                                            <option value="">Select role…</option>
                                            {storeRoles.map((r) => (
                                                <option key={r.id} value={r.id}>
                                                    {formatRoleName(r.name)}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                            ) : (
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    <div>
                                        <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="new-user-store">Store *</label>
                                        <select
                                            id="new-user-store"
                                            value={selectedStoreId}
                                            disabled={busy}
                                            onChange={(e) => {
                                                setSelectedStoreId(e.target.value);
                                                setSelectedRoleId("");
                                            }}
                                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                                        >
                                            <option value="">
                                                {isPlatformOwner && ownerStores === null ? "Loading stores…" : "Select store…"}
                                            </option>
                                            {storeOptions.map((store) => (
                                                <option key={store.id} value={store.id}>
                                                    {storeLabel(store)}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="new-user-role">Role *</label>
                                        <select
                                            id="new-user-role"
                                            value={selectedRoleId}
                                            disabled={busy || !selectedStoreId}
                                            onChange={(e) => setSelectedRoleId(e.target.value)}
                                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                                        >
                                            <option value="">Select role…</option>
                                            {storeRoles.map((r) => (
                                                <option key={r.id} value={r.id}>
                                                    {formatRoleName(r.name)}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                            )}
                            {selectedStoreId && storeRoles.length === 0 && (
                                <p className="mt-2 text-xs text-amber-700">
                                    This store has no role yet. Create one in the store's roles first.
                                </p>
                            )}
                        </div>
                    )}

                    <UserProfileForm
                        mode="create"
                        canSubmit={canCreate}
                        busy={busy}
                        serverError={serverError}
                        serverFieldErrors={fieldErrors}
                        submitLabel={isStaff ? "Add staff" : "Create account"}
                        onSubmit={handleSubmit}
                        onCancel={onClose}
                    />
                </div>
            </div>
        </div>
    );
}

export default CreateUserModal;
