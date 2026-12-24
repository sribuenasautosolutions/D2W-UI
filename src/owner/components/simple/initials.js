export const initials = (name) =>
    String(name || "?").trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase();
