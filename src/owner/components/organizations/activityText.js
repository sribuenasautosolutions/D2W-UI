const OPERATIONS = {
    ORGANIZATION_CREATED: "Organization added",
    STORE_CREATED: "Store added",
    ROLE_CREATED: "Role created",
    ROLE_UPDATED: "Role changed",
    ROLE_ACTIVATED: "Role activated",
    ROLE_DEACTIVATED: "Role deactivated",
    STORE_ROLE_TEMPLATE_CREATED: "Shared store role created",
    STORE_ROLE_TEMPLATE_UPDATED: "Shared store role changed",
    STORE_ROLE_TEMPLATE_ACTIVATED: "Shared store role switched on",
    STORE_ROLE_TEMPLATE_DEACTIVATED: "Shared store role switched off",
    ROLE_ASSIGNED: "Role given",
    ROLE_ASSIGNMENT_DEACTIVATED: "Role taken away",
    ROLE_ASSIGNMENT_REACTIVATED: "Role given back",
    ROLE_ASSIGNMENT_REVOKED: "Role taken away",
    STORE_ACCESS_GRANTED: "Store access given",
    STORE_ACCESS_RESTORED: "Store access given back",
    STORE_ACCESS_REVOKED: "Store access removed",
    MEMBERSHIP_ADDED: "Person added",
    MEMBERSHIP_REMOVED: "Person removed",
    MEMBERSHIP_STATUS_CHANGED: "Person status changed",
    MEMBERSHIP_PRIMARY_ADMIN_ASSIGNED: "Organization Owner appointed",
    MEMBERSHIP_PRIMARY_ADMIN_TRANSFERRED: "Ownership transferred",
    MEMBERSHIP_PRIMARY_ADMIN_REMOVED: "Ownership ended",
    ADMIN_AUTHORITY_GRANT_CREATED: "Delegation added",
    ADMIN_AUTHORITY_GRANT_REVOKED: "Delegation revoked",
    ADMIN_AUTHORITY_REVOKED: "Delegation revoked",
    PLATFORM_ADMIN_SCOPE_GRANTED: "Added to your team for this organization",
    PLATFORM_ADMIN_SCOPE_REVOKED: "No longer on your team for this organization",
    ORGANIZATION_QUOTA_UPDATED: "Limits changed",
    ORGANIZATION_QUOTA_REQUESTED: "Higher limits requested",
    ORGANIZATION_QUOTA_REQUEST_DECLINED: "Limit request declined",
};
/** Plain name of a recorded change. */
export const nameOf = (operation) => {
    if (OPERATIONS[operation]) return OPERATIONS[operation];
    const text = String(operation || "Change").replace(/_/g, " ").toLowerCase();
    return text.charAt(0).toUpperCase() + text.slice(1);
};

/** One plain sentence with names. The server's own text can hold ID numbers ("User 9 added to organization 5"). */
export const describe = ({ operation, summary, targetUserName: person, storeName: store }, company = "the organization") => {
    if (person) {
        const at = store ? ` at ${store}` : "";
        const sentence = {
            MEMBERSHIP_ADDED: `${person} joined ${company}`,
            MEMBERSHIP_REMOVED: `${person} no longer belongs to ${company}`,
            MEMBERSHIP_PRIMARY_ADMIN_ASSIGNED: `${person} is now the Organization Owner of ${company}`,
            MEMBERSHIP_PRIMARY_ADMIN_TRANSFERRED: `${person} is now the Organization Owner of ${company}`,
            MEMBERSHIP_PRIMARY_ADMIN_REMOVED: `${person} is no longer the Organization Owner of ${company}`,
            PLATFORM_ADMIN_SCOPE_GRANTED: `${person} looks after ${store || company}`,
            PLATFORM_ADMIN_SCOPE_REVOKED: `${person} no longer looks after ${store || company}`,
            ROLE_ASSIGNED: `${person} got a role${at}`,
            STORE_ACCESS_GRANTED: `${person} can open ${store || "a store"}`,
            STORE_ACCESS_RESTORED: `${person} can open ${store || "a store"} again`,
            STORE_ACCESS_REVOKED: `${person} can no longer open ${store || "a store"}`,
        }[operation];
        if (sentence) return sentence;
    }
    const text = formatSummary(summary);
    const hasIds = /\b(user|organization|store|role|membership) #?\d+/i.test(text);
    return [hasIds ? "" : text, person, store].filter(Boolean).join(" · ") || company;
};

export const formatSummary = (summary) => {
    if (!summary) return "";
    return String(summary)
        .replace(/Configurable role assigned to employee/gi, "Role assigned to staff member")
        .replace(/Role added to the store from the store role template:/gi, "Shared role added:")
        .replace(/Store role template (created|updated|switched on|switched off):/gi, "Shared store role $1:")
        .replace(/Configurable role created:/gi, "Role created:")
        .replace(/Configurable role updated:/gi, "Role updated:")
        .replace(/Configurable role/gi, "Role");
};
