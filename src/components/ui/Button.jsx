import "./ui.css";

/** variant: "primary" | "secondary" | "danger". `small` for table rows. `loading` also disables it. */
export default function Button({
    variant = "primary",
    small = false,
    loading = false,
    loadingText = "Working…",
    disabled = false,
    type = "button",
    className = "",
    children,
    ...rest
}) {
    const classes = ["ui-btn", `ui-btn--${variant}`, small ? "ui-btn--small" : "", className]
        .filter(Boolean)
        .join(" ");

    return (
        <button type={type} className={classes} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
            {loading ? loadingText : children}
        </button>
    );
}
