import { useCallback, useState } from "react";
import Button from "../../../components/ui/Button";
import DataTable from "../../../components/ui/DataTable";
import { getOrganizationActivity } from "../../../services/organizationService";
import { formatDateTime } from "../platformAdmins/formatDateTime";
import useLoad from "./useLoad";

const PAGE_SIZE = 20;

const OPERATIONS = {
    ROLE_CREATED: "Role created",
    ROLE_UPDATED: "Role changed",
    ROLE_ACTIVATED: "Role activated",
    ROLE_DEACTIVATED: "Role deactivated",
    ROLE_ASSIGNED: "Role given",
    ROLE_ASSIGNMENT_DEACTIVATED: "Role taken away",
    ROLE_ASSIGNMENT_REACTIVATED: "Role given back",
    ROLE_ASSIGNMENT_REVOKED: "Role taken away",
    STORE_ACCESS_GRANTED: "Store access given",
    STORE_ACCESS_RESTORED: "Store access given back",
    STORE_ACCESS_REVOKED: "Store access removed",
    MEMBERSHIP_ADDED: "Member added",
    MEMBERSHIP_REMOVED: "Member removed",
    MEMBERSHIP_STATUS_CHANGED: "Member status changed",
    MEMBERSHIP_PRIMARY_ADMIN_ASSIGNED: "Primary Admin appointed",
    MEMBERSHIP_PRIMARY_ADMIN_TRANSFERRED: "Primary Admin changed",
    ADMIN_AUTHORITY_GRANT_CREATED: "Delegation added",
    ADMIN_AUTHORITY_GRANT_REVOKED: "Delegation revoked",
    ADMIN_AUTHORITY_REVOKED: "Delegation revoked",
    ORGANIZATION_QUOTA_UPDATED: "Limits changed",
};
const nameOf = (operation) => {
    if (OPERATIONS[operation]) return OPERATIONS[operation];
    const text = String(operation || "Change").replace(/_/g, " ").toLowerCase();
    return text.charAt(0).toUpperCase() + text.slice(1);
};

/** Who changed what in one organization, newest first (GET .../organizations/{id}/activity). */
export default function OrganizationActivity({ organizationId, organizationName }) {
    const [page, setPage] = useState(0);
    const load = useCallback(() => getOrganizationActivity(organizationId, { page, size: PAGE_SIZE }), [organizationId, page]);
    const { data, loading, error, reload } = useLoad(load, "Unable to load the activity history");
    const pages = data?.totalPages || 0;

    return (
        <DataTable
            label={`Activity in ${organizationName}`}
            columns={[
                { key: "createdAt", header: "When", render: (a) => formatDateTime(a.createdAt) },
                {
                    key: "operation",
                    header: "What changed",
                    render: (a) => (
                        <>
                            <strong>{nameOf(a.operation)}</strong>
                            {a.summary && <span className="ui-table__sub org-wrap">{a.summary}</span>}
                        </>
                    ),
                },
                { key: "target", header: "For", render: (a) => a.targetUserName || "—" },
                { key: "store", header: "Store", render: (a) => a.storeName || "—" },
                { key: "actor", header: "Changed by", render: (a) => a.actorName || "System" },
            ]}
            rows={data?.content || []}
            loading={loading}
            error={error}
            onRetry={reload}
            emptyMessage="Nothing has been recorded yet."
            footer={
                pages > 1 && (
                    <>
                        <span className="ui-num">Page {page + 1} of {pages}</span>
                        <span className="org-actions">
                            <Button small variant="secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                            <Button small variant="secondary" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
                        </span>
                    </>
                )
            }
        />
    );
}
