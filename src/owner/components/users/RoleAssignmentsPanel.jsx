import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "react-toastify";
import ConfirmDialog from "../platformAdmins/ConfirmDialog";
import StatusBadge from "../platformAdmins/StatusBadge";
import { formatDateTime } from "../platformAdmins/formatDateTime";
import { formatRoleName } from "../platformAdmins/formatRoleName";
import {
    assignRole,
    deactivateAssignment,
    extractApiError,
    getUserAssignments,
    getUserStoreAccess,
    listRoles,
    reactivateAssignment,
} from "../../../services/userManagementService";

/**
 * Reusable scope-specific Role Assignments panel.
 * Reuses ConfirmDialog, StatusBadge, formatDateTime, and formatRoleName.
 * Preserves STORE vs ORGANIZATION vs SYSTEM scope rules and ROLES.ASSIGN / Platform Owner checks.
 */
function RoleAssignmentsPanel({
    userId,
    userName = "",
    stores = [],
    organizations = [],
    isPlatformOwner = false,
    canAssign = false,
    administeredOrganizationIds = [],
    targetOrgAdminOrganizationIds = [],
    initialAssignments = null,
    initialStoreAccesses = null,
    initialRoles = null,
    onChanged,
}) {
    const [assignments, setAssignments] = useState(Array.isArray(initialAssignments) ? initialAssignments : []);
    const [storeAccesses, setStoreAccesses] = useState(Array.isArray(initialStoreAccesses) ? initialStoreAccesses : []);
    const [roles, setRoles] = useState(Array.isArray(initialRoles) ? initialRoles : []);
    const [loading, setLoading] = useState(initialAssignments === null);
    const [saving, setSaving] = useState(false);
    const [selectedRoleId, setSelectedRoleId] = useState("");
    const [selectedStoreId, setSelectedStoreId] = useState("");
    const [error, setError] = useState("");
    const [confirmDeactivateId, setConfirmDeactivateId] = useState(null);

    const load = useCallback(async () => {
        if (!userId) return;
        setLoading(true);
        setError("");
        try {
            const [aList, rList, sList] = await Promise.all([
                getUserAssignments(userId),
                Array.isArray(initialRoles) ? Promise.resolve(initialRoles) : listRoles(),
                getUserStoreAccess(userId).catch(() => []),
            ]);
            setAssignments(aList);
            setRoles(rList);
            setStoreAccesses(sList);
        } catch (err) {
            setError(extractApiError(err, "Unable to load role assignments"));
        } finally {
            setLoading(false);
        }
    }, [userId, initialRoles]);

    useEffect(() => {
        if (Array.isArray(initialAssignments) && Array.isArray(initialRoles)) {
            setAssignments(initialAssignments);
            setRoles(initialRoles);
            if (Array.isArray(initialStoreAccesses)) setStoreAccesses(initialStoreAccesses);
            setLoading(false);
            return;
        }
        load();
    }, [initialAssignments, initialStoreAccesses, initialRoles, load]);

    const activeStoreIds = useMemo(
        () => new Set(storeAccesses.filter((s) => s.active).map((s) => String(s.storeId))),
        [storeAccesses]
    );

    const activeAssignedRoleIds = useMemo(
        () => new Set(assignments.filter((a) => a.active).map((a) => String(a.roleId))),
        [assignments]
    );

    const administeredOrgIdSet = useMemo(
        () => new Set(administeredOrganizationIds.map((id) => String(id))),
        [administeredOrganizationIds]
    );

    const targetOrgAdminOrgIdSet = useMemo(
        () => new Set(targetOrgAdminOrganizationIds.map((id) => String(id))),
        [targetOrgAdminOrganizationIds]
    );

    const isTargetOrgAdminForStore = useCallback(
        (storeId) => {
            if (!storeId || targetOrgAdminOrgIdSet.size === 0) return false;
            const storeObj = stores.find((s) => String(s.id) === String(storeId));
            return storeObj?.organizationId != null && targetOrgAdminOrgIdSet.has(String(storeObj.organizationId));
        },
        [stores, targetOrgAdminOrgIdSet]
    );

    const assignableRoles = useMemo(() => {
        return roles.filter((role) => {
            if (!role.active || activeAssignedRoleIds.has(String(role.id))) return false;
            if (role.scope === "STORE") {
                return (
                    isPlatformOwner ||
                    activeStoreIds.has(String(role.storeId)) ||
                    isTargetOrgAdminForStore(role.storeId)
                );
            }
            if (role.scope === "ORGANIZATION") {
                return (
                    isPlatformOwner ||
                    (role.organizationId != null && administeredOrgIdSet.has(String(role.organizationId)))
                );
            }
            if (role.scope === "SYSTEM") {
                return isPlatformOwner;
            }
            return false;
        });
    }, [
        roles,
        activeAssignedRoleIds,
        activeStoreIds,
        isPlatformOwner,
        administeredOrgIdSet,
        isTargetOrgAdminForStore,
    ]);

    const selectedRoleObj = useMemo(
        () => assignableRoles.find((r) => String(r.id) === String(selectedRoleId)) || null,
        [assignableRoles, selectedRoleId]
    );

    const handleRoleChange = (value) => {
        setSelectedRoleId(value);
        setError("");
        const roleObj = assignableRoles.find((r) => String(r.id) === String(value));
        setSelectedStoreId(roleObj?.scope === "STORE" && roleObj.storeId != null ? String(roleObj.storeId) : "");
    };

    const roleMeta = (roleId) => roles.find((r) => String(r.id) === String(roleId)) || null;

    const resolveStoreName = (storeId) => {
        if (!storeId) return "Global / Organization";
        const match = stores.find((s) => String(s.id) === String(storeId));
        return match?.storeName || `Store #${storeId}`;
    };

    const resolveOrgName = (organizationId) => {
        if (!organizationId) return "";
        const match = organizations.find((o) => String(o.id) === String(organizationId));
        return match?.name || `Organization #${organizationId}`;
    };

    const handleAssign = async () => {
        if (!canAssign || !userId || !selectedRoleObj) {
            setError("Select a role first");
            return;
        }
        if (selectedRoleObj.scope === "STORE") {
            if (!selectedStoreId) {
                setError("Select a store for a STORE role assignment");
                return;
            }
            if (!isPlatformOwner && !activeStoreIds.has(String(selectedStoreId)) && !isTargetOrgAdminForStore(selectedStoreId)) {
                setError("User does not have active store access for the selected store");
                return;
            }
        }
        setSaving(true);
        setError("");
        try {
            await assignRole({
                userId,
                roleId: selectedRoleObj.id,
                storeId: selectedRoleObj.scope === "STORE" ? Number(selectedStoreId) : null,
            });
            setSelectedRoleId("");
            setSelectedStoreId("");
            toast.success("Role assigned successfully.");
            await load();
            onChanged?.();
        } catch (err) {
            setError(extractApiError(err, "Unable to assign role"));
        } finally {
            setSaving(false);
        }
    };

    const handleDeactivateConfirmed = async () => {
        if (!canAssign || !confirmDeactivateId) return;
        setSaving(true);
        setError("");
        try {
            await deactivateAssignment(confirmDeactivateId);
            setConfirmDeactivateId(null);
            toast.success("Role assignment deactivated.");
            await load();
            onChanged?.();
        } catch (err) {
            setError(extractApiError(err, "Unable to deactivate assignment"));
        } finally {
            setSaving(false);
        }
    };

    const handleReactivate = async (assignmentId) => {
        if (!canAssign) return;
        setSaving(true);
        setError("");
        try {
            await reactivateAssignment(assignmentId);
            toast.success("Role assignment reactivated.");
            await load();
            onChanged?.();
        } catch (err) {
            setError(extractApiError(err, "Unable to reactivate assignment"));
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

            {canAssign && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <select
                        value={selectedRoleId}
                        disabled={saving || loading}
                        onChange={(e) => handleRoleChange(e.target.value)}
                        className="flex-1 min-w-[220px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                    >
                        <option value="">Select role to assign…</option>
                        {assignableRoles.map((role) => (
                            <option key={role.id} value={role.id}>
                                {formatRoleName(role.name)} ({role.scope}
                                {role.scope === "STORE" && role.storeId ? ` · ${resolveStoreName(role.storeId)}` : ""}
                                {role.scope === "ORGANIZATION" && role.organizationId ? ` · ${resolveOrgName(role.organizationId)}` : ""})
                            </option>
                        ))}
                    </select>
                    <button
                        type="button"
                        onClick={handleAssign}
                        disabled={saving || loading || !selectedRoleId}
                        className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                        {saving ? "Assigning…" : "Assign Role"}
                    </button>
                </div>
            )}

            {loading ? (
                <p className="text-xs text-slate-500 py-4 text-center">Loading role assignments…</p>
            ) : assignments.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                    No role assignments visible for {userName || "this user"}.
                </p>
            ) : (
                <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
                    {assignments.map((assignment) => {
                        const meta = roleMeta(assignment.roleId);
                        return (
                            <div key={assignment.id} className="flex items-center justify-between gap-3 px-4 py-3">
                                <div className="min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span className="text-sm font-medium text-slate-900">
                                            {formatRoleName(meta?.name || `Role #${assignment.roleId}`)}
                                        </span>
                                        {meta?.scope && (
                                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                                                {meta.scope}
                                            </span>
                                        )}
                                        <StatusBadge status={assignment.active ? "ACTIVE" : "REVOKED"} />
                                    </div>
                                    <p className="text-[11px] text-slate-500 mt-0.5">
                                        {assignment.storeId
                                            ? resolveStoreName(assignment.storeId)
                                            : meta?.organizationId
                                                ? resolveOrgName(meta.organizationId)
                                                : "System / Global"}
                                        {" · Assigned "}
                                        {formatDateTime(assignment.assignedAt)}
                                    </p>
                                </div>
                                {canAssign && (
                                    assignment.active ? (
                                        <button
                                            type="button"
                                            disabled={saving}
                                            onClick={() => setConfirmDeactivateId(assignment.id)}
                                            className="rounded-xl border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                                        >
                                            Deactivate
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            disabled={saving}
                                            onClick={() => handleReactivate(assignment.id)}
                                            className="rounded-xl border border-indigo-200 px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
                                        >
                                            Reactivate
                                        </button>
                                    )
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            {confirmDeactivateId && (
                <ConfirmDialog
                    title="Deactivate Role Assignment"
                    message={`Deactivate this role assignment for ${userName || "this user"}?`}
                    confirmLabel="Deactivate"
                    destructive
                    busy={saving}
                    onConfirm={handleDeactivateConfirmed}
                    onCancel={() => setConfirmDeactivateId(null)}
                />
            )}
        </div>
    );
}

export default RoleAssignmentsPanel;
