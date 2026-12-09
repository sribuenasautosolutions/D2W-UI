import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "react-toastify";
import ConfirmDialog from "../platformAdmins/ConfirmDialog";
import StatusBadge from "../platformAdmins/StatusBadge";
import { formatDateTime } from "../platformAdmins/formatDateTime";
import {
    extractApiError,
    getUserStoreAccess,
    grantUserStoreAccess,
    revokeUserStoreAccess,
} from "../../../services/userManagementService";

/**
 * Reusable Store Access (UserStoreAccess) management panel.
 * Reuses ConfirmDialog, StatusBadge, and formatDateTime.
 * Preserves STORE_ACCESS.MANAGE / backend authorization checks.
 */
function StoreAccessPanel({
    userId,
    userName = "",
    stores = [],
    canManage = false,
    initialRecords = null,
    onChanged,
}) {
    const [records, setRecords] = useState(Array.isArray(initialRecords) ? initialRecords : []);
    const [loading, setLoading] = useState(initialRecords === null);
    const [saving, setSaving] = useState(false);
    const [selectedStoreId, setSelectedStoreId] = useState("");
    const [error, setError] = useState("");
    const [confirmRevokeStoreId, setConfirmRevokeStoreId] = useState(null);

    const load = useCallback(async () => {
        if (!userId) return;
        setLoading(true);
        setError("");
        try {
            const list = await getUserStoreAccess(userId);
            setRecords(list);
        } catch (err) {
            setError(extractApiError(err, "Unable to load store access"));
        } finally {
            setLoading(false);
        }
    }, [userId]);

    useEffect(() => {
        if (Array.isArray(initialRecords)) {
            setRecords(initialRecords);
            setLoading(false);
            return;
        }
        load();
    }, [initialRecords, load]);

    const activeStoreIds = useMemo(
        () => new Set(records.filter((r) => r.active).map((r) => String(r.storeId))),
        [records]
    );

    const availableStores = useMemo(
        () => stores.filter((s) => !activeStoreIds.has(String(s.id))),
        [stores, activeStoreIds]
    );

    const resolveStoreName = (storeId) => {
        const match = stores.find((s) => String(s.id) === String(storeId));
        return match?.storeName || `Store #${storeId}`;
    };

    const handleGrant = async () => {
        if (!canManage || !userId || !selectedStoreId) {
            setError("Select a store first");
            return;
        }
        setSaving(true);
        setError("");
        try {
            await grantUserStoreAccess(userId, selectedStoreId);
            setSelectedStoreId("");
            toast.success("Store access granted");
            await load();
            onChanged?.();
        } catch (err) {
            setError(extractApiError(err, "Unable to grant store access"));
        } finally {
            setSaving(false);
        }
    };

    const handleRevokeConfirmed = async () => {
        if (!canManage || !userId || !confirmRevokeStoreId) return;
        setSaving(true);
        setError("");
        try {
            await revokeUserStoreAccess(userId, confirmRevokeStoreId);
            setConfirmRevokeStoreId(null);
            toast.success("Store access revoked");
            await load();
            onChanged?.();
        } catch (err) {
            setError(extractApiError(err, "Unable to revoke store access"));
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="space-y-4">
            {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">
                    {error}
                </div>
            )}

            {canManage && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <select
                        value={selectedStoreId}
                        disabled={saving || loading}
                        onChange={(e) => setSelectedStoreId(e.target.value)}
                        className="flex-1 min-w-[200px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                    >
                        <option value="">Select store to grant access…</option>
                        {availableStores.map((store) => (
                            <option key={store.id} value={store.id}>
                                {store.storeName}
                            </option>
                        ))}
                    </select>
                    <button
                        type="button"
                        onClick={handleGrant}
                        disabled={saving || loading || !selectedStoreId}
                        className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                        {saving ? "Granting…" : "Grant Store Access"}
                    </button>
                </div>
            )}

            {loading ? (
                <p className="text-xs text-slate-500 py-4 text-center">Loading store access…</p>
            ) : records.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                    No store access records visible for {userName || "this user"}.
                </p>
            ) : (
                <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
                    {records.map((record) => (
                        <div key={`${record.id}-${record.storeId}`} className="flex items-center justify-between gap-3 px-4 py-3">
                            <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                    <span className="text-sm font-medium text-slate-900 truncate">
                                        {resolveStoreName(record.storeId)}
                                    </span>
                                    <StatusBadge status={record.active ? "ACTIVE" : "REVOKED"} />
                                </div>
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                    Granted {formatDateTime(record.grantedAt)}
                                </p>
                            </div>
                            {canManage && record.active && (
                                <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() => setConfirmRevokeStoreId(record.storeId)}
                                    className="rounded-xl border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                                >
                                    Revoke
                                </button>
                            )}
                        </div>
                    ))}
                </div>
            )}

            {confirmRevokeStoreId && (
                <ConfirmDialog
                    title="Revoke Store Access"
                    message={`Revoke ${userName || "this user"}'s access to ${resolveStoreName(confirmRevokeStoreId)}?`}
                    confirmLabel="Revoke Access"
                    destructive
                    busy={saving}
                    onConfirm={handleRevokeConfirmed}
                    onCancel={() => setConfirmRevokeStoreId(null)}
                />
            )}
        </div>
    );
}

export default StoreAccessPanel;
