import { useCallback, useState } from "react";
import { Building2, ShieldCheck, SlidersHorizontal, Store, UserRound } from "lucide-react";
import Button from "../../../components/ui/Button";
import { EmptyState, ErrorState, TableSkeleton } from "../../../components/ui/StateViews";
import { getOrganizationActivity } from "../../../services/organizationService";
import { describe, nameOf } from "./activityText";
import useLoad from "./useLoad";

const PAGE_SIZE = 20;
const dayName = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const timeName = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" });

/** Icon and colour by what was changed. */
function lookOf(operation = "") {
    if (operation.startsWith("ORGANIZATION_QUOTA")) return [SlidersHorizontal, "violet"];
    if (operation.startsWith("ORGANIZATION")) return [Building2, "blue"];
    if (operation.startsWith("STORE")) return [Store, "green"];
    if (operation.startsWith("ROLE") || operation.startsWith("ADMIN")) return [ShieldCheck, "violet"];
    return [UserRound, "amber"];
}

/** Who changed what in one organization, newest first, grouped by day (GET .../organizations/{id}/activity). */
export default function OrganizationActivity({ organizationId, organizationName }) {
    const [page, setPage] = useState(0);
    const load = useCallback(() => getOrganizationActivity(organizationId, { page, size: PAGE_SIZE }), [organizationId, page]);
    const { data, loading, error, reload } = useLoad(load, "Unable to load the activity history");
    const pages = data?.totalPages || 0;

    if (loading) return <TableSkeleton />;
    if (error) return <ErrorState message={error} onRetry={reload} />;
    if (!data?.content?.length) return <EmptyState title="Nothing has been recorded yet." />;

    const days = [];
    data.content.forEach((entry) => {
        const at = new Date(entry.createdAt);
        const label = Number.isNaN(at.getTime()) ? "Earlier" : dayName.format(at);
        if (days.at(-1)?.label !== label) days.push({ label, rows: [] });
        days.at(-1).rows.push({ ...entry, time: Number.isNaN(at.getTime()) ? "" : timeName.format(at) });
    });

    return (
        <section className="panel log" aria-label={`Activity in ${organizationName}`}>
            {days.map((day) => (
                <div key={day.label}>
                    <h3>{day.label}</h3>
                    <ul className="todo">
                        {day.rows.map((entry) => {
                            const [Icon, tone] = lookOf(entry.operation);
                            return (
                                <li key={entry.id}>
                                    <i className={`tint tint--${tone}`} aria-hidden="true"><Icon size={18} /></i>
                                    <span><b>{nameOf(entry.operation)}</b><small>{describe(entry, organizationName)}</small></span>
                                    <span className="log__by"><time>{entry.time}</time><small>{entry.actorName || "System"}</small></span>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            ))}
            {pages > 1 && (
                <footer>
                    <span>Page {page + 1} of {pages}</span>
                    <Button small variant="secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                    <Button small variant="secondary" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
                </footer>
            )}
        </section>
    );
}
