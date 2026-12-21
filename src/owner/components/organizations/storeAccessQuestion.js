/** Confirm text for taking one person's access to one store away (useConfirm options). */
export const removeStoreAccessQuestion = (personName, storeName) => ({
    title: "Remove store access",
    message: `Remove ${personName} from ${storeName}? They are signed out, and their roles in this store stop working. The roles work again if you give the access back.`,
    confirmLabel: "Remove access",
    danger: true,
});
