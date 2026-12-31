/** Confirm text for taking one person's access to one store away (useConfirm options). */
export const removeStoreAccessQuestion = (personName, storeName) => ({
    title: "Remove store access",
    message: `Remove ${personName} from ${storeName}? They are signed out, and their roles and delegations in this store end. If you give the access back later, the roles must be given again.`,
    confirmLabel: "Remove access",
    danger: true,
});

/** Said before giving access back to someone who had it before. */
export const accessWithoutOldRoles = (personName) =>
    `${personName} had access here before. Their earlier roles do not come back, so give the role they need now.`;
