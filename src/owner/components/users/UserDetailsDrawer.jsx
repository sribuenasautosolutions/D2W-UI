import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import ConfirmDialog from "../platformAdmins/ConfirmDialog";
import StatusBadge from "../platformAdmins/StatusBadge";
import { formatDateTime } from "../platformAdmins/formatDateTime";
import { formatRoleName } from "../platformAdmins/formatRoleName";
import UserProfileForm from "./UserProfileForm";
import StoreAccessPanel from "./StoreAccessPanel";
import RoleAssignmentsPanel from "./RoleAssignmentsPanel";
import { buildUserProfileUpdatePayload } from "./userFormHelpers";
import {
    addOrganizationMember,
    extractApiError,
    extractFieldErrors,
    getUserDetail,
    updateMembershipStatus,
    updateUserProfile,
    updateUserStatus,
} from "../../../services/userManagementService";

/**
 * Unified User Details Drawer.
 * Renders strictly what GET /users/{userId} returns for the caller's authorized scope,
 * preserving Platform Admin, OrganizationMembership, UserStoreAccess, and RoleAssignments
 * as separate independent models.
 */
function UserDetailsDrawer({
    userId,
    currentUserId,
    isPlatformOwner = false,
    canUpdateUser = false,
    canManageStoreAccess = false,
    canAssignRoles = false,
    scopedStores = [],
    scopedOrganizations = [],
    administeredOrganizations = [],
    scopedRoles = [],
    onUserChanged,
    onClose,
}) {
    const navigate = useNavigate();
    const [detail, setDetail] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [activeTab, setActiveTab] = useState("profile");

    const [profileBusy, setProfileBusy] = useState(false);
    const [profileError, setProfileError] = useState("");
    const [profileFieldErrors, setProfileFieldErrors] = useState({});
    const [confirmStatusToggle, setConfirmStatusToggle] = useState(false);

    const [selectedOrgIdToAdd, setSelectedOrgIdToAdd] = useState("");
    const [orgBusy, setOrgBusy] = useState(false);
    const [orgError, setOrgError] = useState("");
    const [confirmMembershipAction, setConfirmMembershipAction] = useState(null);

    const detailRequestSeqRef = useRef(0);
    const mountedRef = useRef(true);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            detailRequestSeqRef.current += 1;
        };
    }, []);

    const loadDetail = useCallback(async ({ resetDetail = false } = {}) => {
        if (!userId) return;
        const seq = ++detailRequestSeqRef.current;
        if (resetDetail) {
            setDetail(null);
        }
        setLoading(true);
        setError("");
        try {
            const data = await getUserDetail(userId);
            if (!mountedRef.current || detailRequestSeqRef.current !== seq) return;
            setDetail(data);
        } catch (err) {
            if (!mountedRef.current || detailRequestSeqRef.current !== seq) return;
            setError(extractApiError(err, "Unable to load user details"));
            setDetail(null);
        } finally {
            if (mountedRef.current && detailRequestSeqRef.current === seq) {
                setLoading(false);
            }
        }
    }, [userId]);

    useEffect(() => {
        setActiveTab("profile");
        setProfileError("");
        setProfileFieldErrors({});
        setOrgError("");
        setSelectedOrgIdToAdd("");
        setConfirmStatusToggle(false);
        setConfirmMembershipAction(null);
        loadDetail({ resetDetail: true });
    }, [loadDetail]);

    const isSelf = detail != null && Number(detail.id) === Number(currentUserId);
    const administeredOrgIdSet = useMemo(
        () => new Set(administeredOrganizations.map((o) => String(o.id))),
        [administeredOrganizations]
    );
    const canManageOrganization = useCallback(
        (organizationId) =>
            isPlatformOwner || (organizationId != null && administeredOrgIdSet.has(String(organizationId))),
        [isPlatformOwner, administeredOrgIdSet]
    );
    const canManageAnyOrgMembership = isPlatformOwner || administeredOrganizations.length > 0;

    const targetIsPlatformOwner = detail?.platformOwner === true;
    const targetIsPlatformAdmin = detail?.platformAdmin != null && detail.platformAdmin.status !== "REVOKED";
    const targetIsActivePrimaryAdmin = Boolean(
        detail?.organizationMemberships?.some((m) => m.primaryAdmin && m.status === "ACTIVE")
    );
    const canToggleAccountStatus =
        canUpdateUser &&
        !isSelf &&
        !targetIsPlatformOwner &&
        (isPlatformOwner || (!targetIsPlatformAdmin && !targetIsActivePrimaryAdmin));

    const targetOrgAdminOrgIds = useMemo(() => {
        const ids = new Set();
        (detail?.organizationMemberships || []).forEach((m) => {
            if (m?.status === "ACTIVE" && m.primaryAdmin && m.organizationId != null) {
                ids.add(String(m.organizationId));
            }
        });
        (detail?.adminAuthorityGrants || []).forEach((g) => {
            if (g?.active && g.scope === "ORGANIZATION" && g.organizationId != null) {
                ids.add(String(g.organizationId));
            }
        });
        return Array.from(ids);
    }, [detail]);

    const existingMemberOrgIds = useMemo(
        () =>
            new Set(
                (detail?.organizationMemberships || [])
                    .filter((m) => m?.organizationId != null)
                    .map((m) => String(m.organizationId))
            ),
        [detail]
    );

    const addableOrganizations = useMemo(() => {
        const manageablePool = isPlatformOwner ? scopedOrganizations : administeredOrganizations;
        return manageablePool.filter((org) => !existingMemberOrgIds.has(String(org.id)));
    }, [isPlatformOwner, scopedOrganizations, administeredOrganizations, existingMemberOrgIds]);

    const tabs = useMemo(() => {
        if (!detail) return [{ id: "profile", label: "Profile" }];
        const list = [{ id: "profile", label: "Profile & Account" }];
        if (isPlatformOwner) {
            list.push({ id: "platform", label: "Platform Admin" });
        }
        if (
            (detail.organizationMemberships && detail.organizationMemberships.length > 0) ||
            canManageAnyOrgMembership ||
            (detail.adminAuthorityGrants && detail.adminAuthorityGrants.length > 0)
        ) {
            list.push({
                id: "organizations",
                label: `Organizations (${detail.organizationMemberships?.length || 0})`,
            });
        }
        if ((detail.storeAccesses && detail.storeAccesses.length > 0) || canManageStoreAccess) {
            list.push({
                id: "stores",
                label: `Store Access (${detail.storeAccesses?.filter((s) => s.active).length || 0})`,
            });
        }
        if ((detail.roleAssignments && detail.roleAssignments.length > 0) || canAssignRoles) {
            list.push({
                id: "roles",
                label: `Roles (${detail.roleAssignments?.filter((r) => r.active).length || 0})`,
            });
        }
        return list;
    }, [detail, isPlatformOwner, canManageAnyOrgMembership, canManageStoreAccess, canAssignRoles]);

    const handleProfileSave = async (values) => {
        if (!canUpdateUser || !detail || profileBusy) return;
        setProfileBusy(true);
        setProfileError("");
        setProfileFieldErrors({});
        try {
            const payload = buildUserProfileUpdatePayload(values);
            await updateUserProfile(detail.id, payload);
            toast.success("User profile updated.");
            await loadDetail();
            onUserChanged?.();
        } catch (err) {
            setProfileError(extractApiError(err, "Unable to update profile"));
            setProfileFieldErrors(extractFieldErrors(err));
        } finally {
            setProfileBusy(false);
        }
    };

    const handleStatusToggleConfirmed = async () => {
        if (!canToggleAccountStatus || !detail) return;
        setProfileBusy(true);
        setProfileError("");
        try {
            await updateUserStatus(detail.id, !detail.active);
            setConfirmStatusToggle(false);
            toast.success(detail.active ? "User deactivated." : "User activated.");
            await loadDetail();
            onUserChanged?.();
        } catch (err) {
            setProfileError(extractApiError(err, "Unable to update account status"));
            setConfirmStatusToggle(false);
        } finally {
            setProfileBusy(false);
        }
    };

    const handleAddOrganizationMember = async () => {
        if (!canManageOrganization(selectedOrgIdToAdd) || !detail || !selectedOrgIdToAdd || orgBusy) return;
        setOrgBusy(true);
        setOrgError("");
        try {
            await addOrganizationMember(selectedOrgIdToAdd, detail.id);
            setSelectedOrgIdToAdd("");
            toast.success("User added to organization.");
            await loadDetail();
            onUserChanged?.();
        } catch (err) {
            setOrgError(extractApiError(err, "Unable to add user to organization"));
        } finally {
            setOrgBusy(false);
        }
    };

    const handleMembershipActionConfirmed = async () => {
        if (!confirmMembershipAction || !canManageOrganization(confirmMembershipAction.organizationId)) return;
        const { organizationId, membershipId, status } = confirmMembershipAction;
        setOrgBusy(true);
        setOrgError("");
        try {
            await updateMembershipStatus(organizationId, membershipId, status);
            setConfirmMembershipAction(null);
            toast.success(`Membership updated to ${status}.`);
            await loadDetail();
            onUserChanged?.();
        } catch (err) {
            setOrgError(extractApiError(err, "Unable to update membership status"));
            setConfirmMembershipAction(null);
        } finally {
            setOrgBusy(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40" role="dialog" aria-modal="true">
            <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
                {/* Header */}
                <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
                    <div>
                        <div className="flex items-center gap-2 flex-wrap">
                            <h2 className="text-lg font-semibold text-slate-900">
                                {detail?.name || `User #${userId}`}
                            </h2>
                            {detail && <StatusBadge status={detail.active ? "ACTIVE" : "REVOKED"} />}
                            {detail?.platformOwner && (
                                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 border border-indigo-200">
                                    Platform Owner
                                </span>
                            )}
                        </div>
                        {detail && (
                            <p className="mt-0.5 text-xs text-slate-500">
                                {detail.email} · {detail.phone} · ID #{detail.id}
                            </p>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-lg px-2.5 py-1 text-sm text-slate-500 hover:bg-slate-100"
                    >
                        ✕
                    </button>
                </div>

                {/* Tabs */}
                {detail && (
                    <div className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50 px-6 py-2">
                        {tabs.map((tab) => (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setActiveTab(tab.id)}
                                className={`whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                                    activeTab === tab.id
                                        ? "bg-white text-indigo-700 shadow-sm border border-slate-200"
                                        : "text-slate-600 hover:text-slate-900"
                                }`}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                )}

                {/* Body */}
                <div className="flex-1 overflow-y-auto px-6 py-5">
                    {loading ? (
                        <p className="py-10 text-center text-sm text-slate-500">Loading user details…</p>
                    ) : error ? (
                        <div className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">
                            <p>{error}</p>
                            <button
                                type="button"
                                onClick={loadDetail}
                                className="rounded-xl bg-white px-3 py-1.5 font-semibold text-red-700 border border-red-200 hover:bg-red-100"
                            >
                                Retry
                            </button>
                        </div>
                    ) : detail && activeTab === "profile" ? (
                        <div className="space-y-6">
                            {canToggleAccountStatus && (
                                <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                                    <div>
                                        <p className="text-xs font-semibold text-slate-900">Global Account Status</p>
                                        <p className="text-[11px] text-slate-500">
                                            Deactivating ends all active sessions across every organization and store.
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        disabled={profileBusy}
                                        onClick={() => setConfirmStatusToggle(true)}
                                        className={`rounded-xl px-3 py-1.5 text-xs font-semibold border ${
                                            detail.active
                                                ? "border-red-200 text-red-700 hover:bg-red-50"
                                                : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                                        }`}
                                    >
                                        {detail.active ? "Deactivate User" : "Activate User"}
                                    </button>
                                </div>
                            )}

                            <UserProfileForm
                                key={`${detail.id}-${detail.email}-${detail.name}-${detail.phone}`}
                                initialValues={detail}
                                mode="edit"
                                canSubmit={canUpdateUser}
                                busy={profileBusy}
                                serverError={profileError}
                                serverFieldErrors={profileFieldErrors}
                                onSubmit={handleProfileSave}
                            />
                        </div>
                    ) : detail && activeTab === "platform" && isPlatformOwner ? (
                        <div className="space-y-4">
                            {!detail.platformAdmin ? (
                                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                                    <p className="text-sm font-medium text-slate-900">
                                        Not Authorized as Platform Admin
                                    </p>
                                    <p className="text-xs text-slate-600">
                                        Platform Admin authorization and explicit Organization/Store scopes are managed separately from store access.
                                    </p>
                                    {!detail.platformOwner && (
                                        <button
                                            type="button"
                                            onClick={() => navigate("/owner/platform-admins", { state: { authorizeUser: detail } })}
                                            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                                        >
                                            Authorize in Platform Admins
                                        </button>
                                    )}
                                </div>
                            ) : (
                                <div className="space-y-4">
                                    <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                                        <div className="space-y-1">
                                            <div className="flex items-center gap-2">
                                                <span className="text-sm font-semibold text-slate-900">
                                                    Platform Admin Authorization #{detail.platformAdmin.authorizationId}
                                                </span>
                                                <StatusBadge status={detail.platformAdmin.status} />
                                            </div>
                                            <p className="text-xs text-slate-600">
                                                Org Admin Appointment Delegation:{" "}
                                                <strong>{detail.platformAdmin.canAppointOrgAdmins ? "Enabled" : "Disabled"}</strong>
                                                {" · Granted "}
                                                {formatDateTime(detail.platformAdmin.grantedAt)}
                                            </p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => navigate(`/owner/platform-admins/${detail.platformAdmin.authorizationId}`)}
                                            className="rounded-xl border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                                        >
                                            Manage Platform Admin
                                        </button>
                                    </div>

                                    <div>
                                        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
                                            SYSTEM Roles ({detail.platformAdmin.systemRoles?.length || 0})
                                        </h3>
                                        {detail.platformAdmin.systemRoles?.length ? (
                                            <div className="divide-y divide-slate-200 rounded-xl border border-slate-200">
                                                {detail.platformAdmin.systemRoles.map((r) => (
                                                    <div key={r.assignmentId} className="flex items-center justify-between px-4 py-2.5 text-xs">
                                                        <span className="font-medium text-slate-900">{formatRoleName(r.roleName)}</span>
                                                        <StatusBadge status={r.active ? "ACTIVE" : "REVOKED"} />
                                                    </div>
                                                ))}
                                            </div>
                                        ) : (
                                            <p className="text-xs text-slate-500">No SYSTEM roles assigned.</p>
                                        )}
                                    </div>

                                    <div>
                                        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
                                            Explicit Scopes ({(detail.platformAdmin.organizationScopes?.length || 0) + (detail.platformAdmin.storeScopes?.length || 0)})
                                        </h3>
                                        <div className="space-y-1.5 text-xs text-slate-700">
                                            {(detail.platformAdmin.organizationScopes || []).map((s) => (
                                                <div key={s.id} className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2">
                                                    <span>Organization: <strong>{s.organizationName}</strong></span>
                                                    <StatusBadge status={s.active ? "ACTIVE" : "REVOKED"} />
                                                </div>
                                            ))}
                                            {(detail.platformAdmin.storeScopes || []).map((s) => (
                                                <div key={s.id} className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2">
                                                    <span>Store: <strong>{s.storeName}</strong> ({s.organizationName})</span>
                                                    <StatusBadge status={s.active ? "ACTIVE" : "REVOKED"} />
                                                </div>
                                            ))}
                                            {!(detail.platformAdmin.organizationScopes?.length || detail.platformAdmin.storeScopes?.length) && (
                                                <p className="text-xs text-slate-500">Zero explicit scopes assigned.</p>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    ) : detail && activeTab === "organizations" ? (
                        <div className="space-y-5">
                            {orgError && (
                                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">
                                    {orgError}
                                </div>
                            )}

                            {addableOrganizations.length > 0 && (
                                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                                    <select
                                        value={selectedOrgIdToAdd}
                                        disabled={orgBusy}
                                        onChange={(e) => setSelectedOrgIdToAdd(e.target.value)}
                                        className="flex-1 min-w-[200px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                                    >
                                        <option value="">Add existing user to organization…</option>
                                        {addableOrganizations.map((org) => (
                                            <option key={org.id} value={org.id}>
                                                {org.name}
                                            </option>
                                        ))}
                                    </select>
                                    <button
                                        type="button"
                                        disabled={orgBusy || !selectedOrgIdToAdd}
                                        onClick={handleAddOrganizationMember}
                                        className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                                    >
                                        {orgBusy ? "Adding…" : "Add to Organization"}
                                    </button>
                                </div>
                            )}

                            <div>
                                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
                                    Organization Memberships
                                </h3>
                                {!detail.organizationMemberships?.length ? (
                                    <p className="text-xs text-slate-500">No organization memberships in your scope.</p>
                                ) : (
                                    <div className="divide-y divide-slate-200 rounded-xl border border-slate-200">
                                        {detail.organizationMemberships.map((m) => (
                                            <div key={m.id} className="flex items-center justify-between gap-3 px-4 py-3">
                                                <div>
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <span className="text-sm font-medium text-slate-900">{m.organizationName}</span>
                                                        <StatusBadge status={m.status} />
                                                        {m.primaryAdmin && (
                                                            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 border border-amber-200">
                                                                Primary Admin
                                                            </span>
                                                        )}
                                                    </div>
                                                    <p className="text-[11px] text-slate-500 mt-0.5">
                                                        Joined {formatDateTime(m.joinedAt)}
                                                    </p>
                                                </div>
                                                {canManageOrganization(m.organizationId) && !m.primaryAdmin && m.status !== "REVOKED" && (
                                                    <div className="flex gap-1.5">
                                                        {m.status === "ACTIVE" ? (
                                                            <button
                                                                type="button"
                                                                disabled={orgBusy}
                                                                onClick={() =>
                                                                    setConfirmMembershipAction({
                                                                        organizationId: m.organizationId,
                                                                        membershipId: m.id,
                                                                        orgName: m.organizationName,
                                                                        status: "SUSPENDED",
                                                                    })
                                                                }
                                                                className="rounded-xl border border-amber-200 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-50"
                                                            >
                                                                Suspend
                                                            </button>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                disabled={orgBusy}
                                                                onClick={() =>
                                                                    setConfirmMembershipAction({
                                                                        organizationId: m.organizationId,
                                                                        membershipId: m.id,
                                                                        orgName: m.organizationName,
                                                                        status: "ACTIVE",
                                                                    })
                                                                }
                                                                className="rounded-xl border border-emerald-200 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
                                                            >
                                                                Reactivate
                                                            </button>
                                                        )}
                                                        <button
                                                            type="button"
                                                            disabled={orgBusy}
                                                            onClick={() =>
                                                                setConfirmMembershipAction({
                                                                    organizationId: m.organizationId,
                                                                    membershipId: m.id,
                                                                    orgName: m.organizationName,
                                                                    status: "REVOKED",
                                                                })
                                                            }
                                                            className="rounded-xl border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                                                        >
                                                            Revoke
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {detail.adminAuthorityGrants?.length > 0 && (
                                <div>
                                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
                                        Admin Authority Grants ({detail.adminAuthorityGrants.length})
                                    </h3>
                                    <div className="divide-y divide-slate-200 rounded-xl border border-slate-200">
                                        {detail.adminAuthorityGrants.map((g) => (
                                            <div key={g.id} className="flex items-center justify-between px-4 py-2.5 text-xs">
                                                <div>
                                                    <span className="font-medium text-slate-900">{g.authority}</span>
                                                    <span className="text-slate-500">
                                                        {" · "}
                                                        {g.scope === "STORE" ? g.storeName || `Store #${g.storeId}` : g.organizationName}
                                                    </span>
                                                </div>
                                                <StatusBadge status={g.active ? "ACTIVE" : "REVOKED"} />
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    ) : detail && activeTab === "stores" ? (
                        <StoreAccessPanel
                            userId={detail.id}
                            userName={detail.name}
                            stores={scopedStores}
                            canManage={canManageStoreAccess}
                            initialRecords={detail.storeAccesses}
                            onChanged={async () => {
                                await loadDetail();
                                onUserChanged?.();
                            }}
                        />
                    ) : detail && activeTab === "roles" ? (
                        <RoleAssignmentsPanel
                            userId={detail.id}
                            userName={detail.name}
                            stores={scopedStores}
                            organizations={scopedOrganizations}
                            isPlatformOwner={isPlatformOwner}
                            canAssign={canAssignRoles}
                            administeredOrganizationIds={administeredOrganizations.map((o) => o.id)}
                            targetOrgAdminOrganizationIds={targetOrgAdminOrgIds}
                            initialAssignments={detail.roleAssignments}
                            initialStoreAccesses={detail.storeAccesses}
                            initialRoles={scopedRoles}
                            onChanged={async () => {
                                await loadDetail();
                                onUserChanged?.();
                            }}
                        />
                    ) : null}
                </div>
            </div>

            {confirmStatusToggle && detail && (
                <ConfirmDialog
                    title={detail.active ? "Deactivate User Account" : "Activate User Account"}
                    message={`Are you sure you want to ${detail.active ? "deactivate" : "activate"} ${detail.name} (${detail.email})?`}
                    confirmLabel={detail.active ? "Deactivate" : "Activate"}
                    destructive={detail.active}
                    busy={profileBusy}
                    onConfirm={handleStatusToggleConfirmed}
                    onCancel={() => setConfirmStatusToggle(false)}
                />
            )}

            {confirmMembershipAction && (
                <ConfirmDialog
                    title={`${confirmMembershipAction.status} Organization Membership`}
                    message={`Change ${detail?.name || "this user"}'s membership in ${confirmMembershipAction.orgName} to ${confirmMembershipAction.status}?`}
                    confirmLabel={confirmMembershipAction.status}
                    destructive={confirmMembershipAction.status === "REVOKED"}
                    requireText={confirmMembershipAction.status === "REVOKED" ? "REVOKE" : null}
                    busy={orgBusy}
                    onConfirm={handleMembershipActionConfirmed}
                    onCancel={() => setConfirmMembershipAction(null)}
                />
            )}
        </div>
    );
}

export default UserDetailsDrawer;
