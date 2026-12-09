import { Link } from "react-router-dom";
import { AlertCircle, ArrowRight, RotateCw } from "lucide-react";
import { formatCount } from "./format";

/**
 * Executive overview card: entity icon, label, headline figure, supporting chips and a footer
 * link. `accent` is the entity colour (indigo / blue / violet / teal) used everywhere that entity
 * appears on the dashboard. Every figure is passed in from a real API response.
 */
export function KpiCard({ label, icon: Icon, accent, value, status = "ready", error, chips, foot, link }) {
    return (
        <article className={`pd-card pd-kpi acc-${accent}`} aria-busy={status === "loading"}>
            <div className="pd-kpi-top">
                <div>
                    <div className="pd-kpi-label">{label}</div>
                    {status === "loading" ? (
                        <span className="pd-skeleton" style={{ width: 88, height: 34, marginTop: 6 }} aria-label="Loading" />
                    ) : status === "error" ? (
                        <span className="pd-kpi-value" aria-label="Not available">—</span>
                    ) : (
                        <span className="pd-kpi-value pd-num">{formatCount(value)}</span>
                    )}
                </div>
                <span className="pd-icon-tile" aria-hidden="true">
                    <Icon size={20} strokeWidth={1.75} />
                </span>
            </div>

            {status === "error" ? (
                <div className="pd-kpi-error" role="alert">
                    <AlertCircle size={14} strokeWidth={1.75} />
                    {error}
                </div>
            ) : (
                <div className="pd-kpi-chips">
                    {status === "loading" ? <span className="pd-skeleton" style={{ width: 140, height: 24 }} /> : chips}
                </div>
            )}

            <div className="pd-kpi-foot">
                <span>{foot}</span>
                {link && (
                    <Link to={link.to} className="pd-link">
                        {link.label} <ArrowRight size={13} strokeWidth={1.75} />
                    </Link>
                )}
            </div>
        </article>
    );
}

/** A small labelled count; `tone` uses the reserved status colours and never stands alone. */
export function Chip({ tone, dot, children }) {
    return (
        <span className={`pd-chip${tone ? ` pd-chip--${tone}` : ""}`}>
            {dot && <span className="pd-dot" />}
            {children}
        </span>
    );
}

/**
 * Used vs limit for one quota, toned by the backend's quota status (OrganizationQuotaService.status):
 * AVAILABLE = entity accent, FULL = amber, OVER_LIMIT = red. NOT_CONFIGURED (no limit set) blocks
 * new members / stores on the backend, so it is shown as a warning, never as "unlimited".
 * Member usage counts ACTIVE + SUSPENDED memberships; store usage counts active stores only.
 */
export function QuotaMeter({ used, max, unit, status }) {
    if (used == null) {
        return <span className="pd-meter-muted">—</span>;
    }
    if (max == null || status === "NOT_CONFIGURED") {
        return (
            <div className="pd-meter" title={`No ${unit} limit is set. New ${unit} are blocked until one is configured.`}>
                <span className="pd-meter-text">
                    <strong className="pd-num">{formatCount(used)}</strong> {unit}
                </span>
                <span className="pd-pill pd-pill--warn" style={{ alignSelf: "flex-start" }}>
                    <span className="pd-dot" />
                    Limit not set · creation blocked
                </span>
            </div>
        );
    }
    const ratio = max > 0 ? used / max : 1;
    const tone = status === "OVER_LIMIT" ? "bad" : status === "FULL" ? "warn" : "";
    const pct = max > 0 ? Math.round((used / max) * 100) : 100;
    const label = status === "OVER_LIMIT" ? "Over limit" : status === "FULL" ? "Full" : `${pct}%`;
    return (
        <div
            className="pd-meter"
            role="meter"
            aria-valuemin={0}
            aria-valuemax={max}
            aria-valuenow={used}
            aria-label={`${used} of ${max} ${unit}${tone ? `, ${label.toLowerCase()}` : ""}`}
        >
            <span className="pd-meter-text">
                <strong className="pd-num">{formatCount(used)}</strong>
                <span className="pd-num">/ {formatCount(max)}</span> {unit}
                <span className={`pd-meter-pct pd-num${tone ? ` pd-meter-pct--${tone}` : ""}`}>{label}</span>
            </span>
            <span className="pd-meter-track">
                <span
                    className={`pd-meter-fill${tone ? ` pd-meter-fill--${tone}` : ""}`}
                    style={{ width: `${Math.min(ratio, 1) * 100}%` }}
                />
            </span>
        </div>
    );
}

export function ErrorState({ message, onRetry }) {
    return (
        <div className="pd-state pd-state--error" role="alert">
            <AlertCircle size={16} strokeWidth={1.75} />
            <span>{message}</span>
            {onRetry && (
                <button type="button" className="pd-retry" onClick={onRetry}>
                    <RotateCw size={13} strokeWidth={1.75} />
                    Retry
                </button>
            )}
        </div>
    );
}

export function EmptyState({ icon: Icon, title, children, action }) {
    return (
        <div className="pd-state pd-state--empty acc-muted">
            {Icon && (
                <span className="pd-icon-tile" aria-hidden="true">
                    <Icon size={20} strokeWidth={1.75} />
                </span>
            )}
            <div className="pd-state-title">{title}</div>
            <div>{children}</div>
            {action}
        </div>
    );
}
