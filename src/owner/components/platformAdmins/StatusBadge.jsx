import "../../../components/ui/ui.css";

const TONES = { ACTIVE: "success", SUSPENDED: "warning" };

/** Status label. Anything that is not active or suspended (revoked, inactive) is neutral. */
function StatusBadge({ status, label }) {
    const text = label || (status ? status.charAt(0) + status.slice(1).toLowerCase() : "Unknown");
    return <span className={`ui-badge ui-badge--${TONES[status] || "neutral"}`}>{text}</span>;
}

export default StatusBadge;
