/*
 * What the caller may do inside ONE organization. Each rule mirrors the backend check for that
 * action; the backend still authorizes every request.
 */
export function resolveOrganizationAccess({ organizationId, flags, platformScope, memberships = [], hasPermission }) {
    const id = String(organizationId);
    const owner = flags.isPlatformOwner;
    const platformAdmin = flags.isPlatformAdmin;
    const has = (code) => hasPermission(code) === true;

    const scoped =
        platformAdmin && (platformScope?.organizations || []).some((o) => String(o.id) === id);
    const primaryAdmin =
        !owner &&
        !platformAdmin &&
        memberships.some((m) => String(m.organizationId) === id && m.status === "ACTIVE" && m.isPrimaryAdmin === true);

    const canAppointAsPlatformAdmin = scoped && flags.canAppointOrgAdmins;
    const platformAdminReads = scoped && (has("STORES.VIEW") || has("STORE_ACCESS.MANAGE"));
    // A Platform Admin whose only reason to be here is the appointment delegation.
    const appointmentOnly = canAppointAsPlatformAdmin && !platformAdminReads && !has("STORES.CREATE");

    return {
        appointmentOnly,
        canEditOrganization: owner && has("STORES.UPDATE"),
        canEditQuotas: owner,
        canCreateStore: owner || (scoped && has("STORES.CREATE")),
        canEditStore: has("STORES.UPDATE") && has("STORES.VIEW"),
        canChangeStoreStatus: has("STORES.UPDATE"),
        canDeleteStore: owner,
        canDelegateStorePermissions: owner || has("STORE_PERMISSIONS.DELEGATE"),
        canReadMembers: owner || (platformAdmin ? platformAdminReads : primaryAdmin || has("EMPLOYEES.VIEW")),
        canAddMember: owner || primaryAdmin,
        canChangeMemberStatus: owner || primaryAdmin,
        canAppointPrimaryAdmin: owner,
        canTransferPrimaryAdmin: owner || primaryAdmin,
        canAppointAsPlatformAdmin,
        isPrimaryAdmin: primaryAdmin,
    };
}
