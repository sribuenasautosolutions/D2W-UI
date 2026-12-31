/*
 * What the caller may do inside ONE organization. Each rule mirrors the backend check for that
 * action; the backend still authorizes every request.
 * organizationPermissions: the ORG_* codes the server says the caller holds in THIS organization.
 */
export function resolveOrganizationAccess({ organizationId, flags, platformScope, memberships = [], organizationPermissions = [], hasPermission }) {
    const id = String(organizationId);
    const owner = flags.isPlatformOwner;
    const platformAdmin = flags.isPlatformAdmin;
    const has = (code) => hasPermission(code) === true;
    const hasOrg = (code) => organizationPermissions.includes(code);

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
    const runsOrganization = owner || primaryAdmin;

    return {
        appointmentOnly,
        canEditOrganization: owner && has("STORES.UPDATE"),
        canEditQuotas: owner,
        canRequestLimit: !owner && (hasOrg("ORG_STORES.CREATE") || hasOrg("ORG_MEMBERS.MANAGE")),
        canCreateStore: owner || (scoped && has("STORES.CREATE")) || hasOrg("ORG_STORES.CREATE"),
        canEditStore: (has("STORES.UPDATE") && has("STORES.VIEW")) || hasOrg("ORG_STORES.UPDATE"),
        canChangeStoreStatus: has("STORES.UPDATE") || hasOrg("ORG_STORES.UPDATE"),
        canDeleteStore: owner,
        canDelegateStorePermissions: owner || has("STORE_PERMISSIONS.DELEGATE"),
        canReadMembers:
            owner ||
            (platformAdmin
                ? platformAdminReads
                : primaryAdmin || hasOrg("ORG_MEMBERS.VIEW") || hasOrg("ORG_MEMBERS.MANAGE")),
        canAddMember: runsOrganization || hasOrg("ORG_MEMBERS.MANAGE"),
        canChangeMemberStatus: runsOrganization || hasOrg("ORG_MEMBERS.MANAGE"),
        canAppointPrimaryAdmin: owner,
        canTransferPrimaryAdmin: owner,
        canAppointAsPlatformAdmin,
        isPrimaryAdmin: primaryAdmin,
        // Organization roles and appointing Organization Admins: Platform Owner and Primary Admin only.
        canManageOrganizationRoles: runsOrganization,
        // Shared store roles: Platform Owner and Organization Owner only.
        canManageStoreRoleTemplates: runsOrganization,
        canViewOrganizationRoles: runsOrganization || platformAdminReads,
        canViewStoreRoles: runsOrganization || platformAdminReads || has("ROLES.VIEW") || hasOrg("ORG_ROLES.VIEW"),
        canManageStoreRoles: runsOrganization || hasOrg("ORG_ROLES.MANAGE"),
        canAssignStoreRoles: runsOrganization || hasOrg("ORG_ROLES.ASSIGN"),
        canManageStoreAccess: runsOrganization || hasOrg("ORG_STORE_ACCESS.MANAGE"),
        canViewDelegations: runsOrganization || has("PERMISSIONS.MANAGE"),
        canViewActivity: runsOrganization || hasOrg("ORG_ACTIVITY.VIEW"),
    };
}
