/**
 * Formats a role identifier (e.g. "SUPER_ADMINISTRATOR" or "PLATFORM_SUPPORT") into a readable
 * label ("Super Administrator", "Platform Support") while preserving already mixed-case names.
 */
export const formatRoleName = (name) => {
    if (!name || typeof name !== "string") return "—";
    const trimmed = name.trim();
    if (!trimmed) return "—";
    if (!/[_-]/.test(trimmed) && trimmed !== trimmed.toUpperCase()) {
        return trimmed;
    }
    return trimmed
        .replace(/[_-]+/g, " ")
        .toLowerCase()
        .replace(/\b\w/g, (ch) => ch.toUpperCase());
};
