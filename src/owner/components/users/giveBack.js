/**
 * Whether to offer "Give back" for an ended store role. The server allows it only for a role removed
 * while the person had the access they have now. A role that ended with the access, or with the ownership,
 * must be given again.
 * record: the person's access record for that store. Without one the server decides.
 * needsNoAccess: they reach the store without a record (Organization Owner, Platform Owner).
 */
export function canGiveBack(assignment, record, needsNoAccess = false) {
    if (!record) return true;
    if (!record.active) return needsNoAccess;
    // Server times are ISO text of one form, so text order is time order, down to the last digit.
    return !assignment.revokedAt || !record.grantedAt || assignment.revokedAt > record.grantedAt;
}
