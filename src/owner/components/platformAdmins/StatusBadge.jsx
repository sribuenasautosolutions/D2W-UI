const STATUS_STYLES = {
    ACTIVE: "bg-emerald-50 text-emerald-700 border-emerald-200",
    SUSPENDED: "bg-amber-50 text-amber-800 border-amber-200",
    REVOKED: "bg-slate-100 text-slate-600 border-slate-300",
};

/** Text badge for a Platform Admin authorization status (P1 §11.2). */
function StatusBadge({ status }) {
    return (
        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${STATUS_STYLES[status] || STATUS_STYLES.REVOKED}`}>
            {status || "UNKNOWN"}
        </span>
    );
}

export default StatusBadge;
