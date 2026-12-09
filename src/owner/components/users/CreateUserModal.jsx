import { useMemo, useState } from "react";
import { toast } from "react-toastify";
import UserProfileForm from "./UserProfileForm";
import { buildUserCreatePayload } from "./userFormHelpers";
import {
    createUser,
    extractApiError,
    extractFieldErrors,
} from "../../../services/userManagementService";
import { formatRoleName } from "../platformAdmins/formatRoleName";

/**
 * Context-sensitive global User creation modal.
 * - Platform Owner: creates one global storeless User identity (roleId=null, storeId=null) with no
 *   automatic memberships, store access, Platform Admin authorization, or role assignments.
 * - Non-Owner with EMPLOYEES.CREATE: backend POST /users requires an authorized Store + initial
 *   STORE role (storeless org-member creation is Platform Owner-only). Existing users can be added
 *   to another Organization from the User Details Drawer without creating a duplicate account.
 */
function CreateUserModal({
    isPlatformOwner = false,
    canCreate = false,
    stores = [],
    roles = [],
    onCreated,
    onClose,
}) {
    const [selectedStoreId, setSelectedStoreId] = useState(
        stores.length === 1 && stores[0]?.id != null ? String(stores[0].id) : ""
    );
    const [selectedRoleId, setSelectedRoleId] = useState("");
    const [busy, setBusy] = useState(false);
    const [serverError, setServerError] = useState("");
    const [fieldErrors, setFieldErrors] = useState({});

    const storeRoles = useMemo(() => {
        if (isPlatformOwner) return [];
        return roles.filter(
            (r) =>
                r.active &&
                r.scope === "STORE" &&
                (!selectedStoreId || String(r.storeId) === String(selectedStoreId))
        );
    }, [isPlatformOwner, roles, selectedStoreId]);

    const handleSubmit = async (values) => {
        if (!canCreate || busy) return;
        setServerError("");
        setFieldErrors({});

        if (!isPlatformOwner && (!selectedStoreId || !selectedRoleId)) {
            setServerError("Select an authorized store and initial store role.");
            return;
        }

        const payload = isPlatformOwner
            ? buildUserCreatePayload(values, { roleId: null, storeId: null })
            : buildUserCreatePayload(values, {
                  roleId: Number(selectedRoleId),
                  storeId: Number(selectedStoreId),
              });

        setBusy(true);
        try {
            const created = await createUser(payload);
            toast.success("User identity created.");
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
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-user-title"
        >
            <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl">
                <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                    <div>
                        <h2 id="create-user-title" className="text-base font-semibold text-slate-900">
                            Create Global User Identity
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                            {isPlatformOwner
                                ? "Creates one global account. Assign Platform Admin, Org Membership, Store Access, or Roles afterward."
                                : "Creates a user with explicit store access and an initial store role."}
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

                <div className="space-y-4 px-5 py-4">
                    {!isPlatformOwner && (
                        <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
                            <div>
                                <label className="mb-1 block text-xs font-medium text-slate-700">
                                    Authorized Store *
                                </label>
                                <select
                                    value={selectedStoreId}
                                    disabled={busy}
                                    onChange={(e) => {
                                        setSelectedStoreId(e.target.value);
                                        setSelectedRoleId("");
                                    }}
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                                >
                                    <option value="">Select store…</option>
                                    {stores.map((s) => (
                                        <option key={s.id} value={s.id}>
                                            {s.storeName}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="mb-1 block text-xs font-medium text-slate-700">
                                    Initial Store Role *
                                </label>
                                <select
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

                    <UserProfileForm
                        mode="create"
                        canSubmit={canCreate}
                        busy={busy}
                        serverError={serverError}
                        serverFieldErrors={fieldErrors}
                        submitLabel={isPlatformOwner ? "Create Global User" : "Create User"}
                        onSubmit={handleSubmit}
                        onCancel={onClose}
                    />
                </div>
            </div>
        </div>
    );
}

export default CreateUserModal;
