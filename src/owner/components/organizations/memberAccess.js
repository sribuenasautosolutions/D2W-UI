/*
 * One member's access, with the organization and the stores kept apart. The Organization Owner reaches
 * every store without a record, so their own records are extra and change nothing.
 */
import { words } from "../roles/roleLabels.js";

export const organizationAccessOf = (member) =>
    member.isPrimaryAdmin ? "Organization Owner" : (member.organizationRoles || []).map(words).join(", ") || "None";

/** One line per store: { key, store, roles }. `roles` is empty when the person has access but no role there. */
export const storeAccessOf = (member) =>
    member.isPrimaryAdmin
        ? [{ key: "all", store: "All stores", roles: "Automatic" }]
        : (member.storeRoles || []).map((s) => ({ key: s.storeId, store: s.storeName, roles: s.roles.map(words).join(", ") }));

/** Ended roles of this organization, newest first. They give no access. */
export const endedRoles = (assignments) =>
    assignments.filter((a) => !a.active).sort((a, b) => String(b.revokedAt || "").localeCompare(String(a.revokedAt || "")));
