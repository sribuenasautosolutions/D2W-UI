import "./ui.css";

/** Initials in a circle. Decorative: always print the name next to it. */
export default function Avatar({ name = "", className = "" }) {
    const initials = name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part.charAt(0).toUpperCase())
        .join("");
    return (
        <span className={`ui-avatar ${className}`.trim()} aria-hidden="true">
            {initials || "?"}
        </span>
    );
}
