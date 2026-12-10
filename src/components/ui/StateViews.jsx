import "./ui.css";
import Button from "./Button";

export function EmptyState({ title = "Nothing here yet", message, children }) {
    return (
        <div className="ui-state" role="status">
            <span className="ui-state__title">{title}</span>
            {message && <span>{message}</span>}
            {children}
        </div>
    );
}

export function LoadingState({ message = "Loading…" }) {
    return (
        <div className="ui-state" role="status">
            {message}
        </div>
    );
}

/* Static placeholders: they hold the page's shape so nothing jumps when the content arrives. */
export function TableSkeleton({ rows = 5 }) {
    return (
        <div className="ui-skeleton" role="status" aria-label="Loading">
            {Array.from({ length: rows }, (_, index) => <span key={index} className="ui-skeleton__row" />)}
        </div>
    );
}

export function PageSkeleton() {
    return (
        <div className="ui-skeleton-page">
            <span className="ui-skeleton__title" />
            <TableSkeleton />
        </div>
    );
}

export function ErrorState({ message = "Something went wrong.", onRetry }) {
    return (
        <div className="ui-state ui-state--error" role="alert">
            <span>{message}</span>
            {onRetry && (
                <Button variant="secondary" onClick={onRetry}>
                    Try again
                </Button>
            )}
        </div>
    );
}
