import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import ConfirmDialog from "../platformAdmins/ConfirmDialog";
import StatusBadge from "../platformAdmins/StatusBadge";
import Button from "../../../components/ui/Button";
import FormField from "../../../components/ui/FormField";
import { EmptyState, TableSkeleton } from "../../../components/ui/StateViews";
import { SCOPE_LABELS } from "../roles/roleLabels";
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
        if (!storeId) return "Whole organization";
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
                setError("Select a store for this role");
                return;
            }
            if (!isPlatformOwner && !activeStoreIds.has(String(selectedStoreId)) && !isTargetOrgAdminForStore(selectedStoreId)) {
                setError("Give this person access to that store first, in the Store Access tab");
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
            await (onChanged ? onChanged() : load());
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
            await (onChanged ? onChanged() : load());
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
            await (onChanged ? onChanged() : load());
        } catch (err) {
            setError(extractApiError(err, "Unable to reactivate assignment"));
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="ui-stack">
            {error && <p className="ui-field__error" role="alert">{error}</p>}

            {canAssign && (
                <div className="ui-block">
                    <div className="ui-inline-form">
                        <FormField
                            label="Role"
                            as="select"
                            value={selectedRoleId}
                            disabled={saving || loading}
                            onChange={(e) => handleRoleChange(e.target.value)}
                        >
                            <option value="">{assignableRoles.length ? "Select a role" : "No role can be added"}</option>
                            {assignableRoles.map((role) => (
                                <option key={role.id} value={role.id}>
                                    {formatRoleName(role.name)} · {SCOPE_LABELS[role.scope] || role.scope}
                                    {role.scope === "STORE" && role.storeId ? `: ${resolveStoreName(role.storeId)}` : ""}
                                    {role.scope === "ORGANIZATION" && role.organizationId ? `: ${resolveOrgName(role.organizationId)}` : ""}
                                </option>
                            ))}
                        </FormField>
                        <Button onClick={handleAssign} loading={saving} disabled={loading || !selectedRoleId}>Assign role</Button>
                    </div>
                    {!isPlatformOwner && (
                        <p className="ui-block__hint">A store role appears here once this person has Store Access to that store</p>
                    )}
                </div>
            )}

            {loading ? (
                <TableSkeleton rows={3} />
            ) : assignments.length === 0 ? (
                <EmptyState title="No roles yet" message={`${userName || "This person"} has no role you can see.`} />
            ) : (
                <ul className="ui-rows">
                    {assignments.map((assignment) => {
                        const meta = roleMeta(assignment.roleId);
                        const place = assignment.storeId
                            ? resolveStoreName(assignment.storeId)
                            : meta?.organizationId
                                ? resolveOrgName(meta.organizationId)
                                : "Whole platform";
                        return (
                            <li key={assignment.id}>
                                <span className="ui-row__grow">
                                    <strong>{formatRoleName(meta?.name || `Role #${assignment.roleId}`)}</strong>{" "}
                                    <StatusBadge status={assignment.active ? "ACTIVE" : "INACTIVE"} />
                                    <span className="ui-table__sub">
                                        Scope: {meta?.scope ? `${SCOPE_LABELS[meta.scope] || meta.scope}, ` : ""}{place} · Assigned {formatDateTime(assignment.assignedAt)}
                                    </span>
                                </span>
                                {canAssign && (
                                    <Button
                                        small
                                        variant="secondary"
                                        disabled={saving}
                                        onClick={() => (assignment.active ? setConfirmDeactivateId(assignment.id) : handleReactivate(assignment.id))}
                                    >
                                        {assignment.active ? "Deactivate" : "Reactivate"}
                                    </Button>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}

            {confirmDeactivateId && (
                <ConfirmDialog
                    title="Deactivate role"
                    message={`Deactivate this role for ${userName || "this user"}?`}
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
