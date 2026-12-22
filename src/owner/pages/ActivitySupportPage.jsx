import { useCallback, useState } from "react";
import PageHeader from "../../components/ui/PageHeader";
import { ErrorState } from "../../components/ui/StateViews";
import { listAllOrganizations } from "../../services/organizationService";
import OrganizationActivity from "../components/organizations/OrganizationActivity";
import useLoad from "../components/organizations/useLoad";
import "../components/organizations/organizations.css";

/** Activity & support. The history is kept per organization; there is no platform-wide list. */
export default function ActivitySupportPage() {
    const load = useCallback(() => listAllOrganizations(), []);
    const { data: organizations = [], loading, error, reload } = useLoad(load, "Unable to load organizations");
    const [chosen, setChosen] = useState("");
    const organization = organizations.find((o) => String(o.id) === chosen) || organizations[0] || null;

    return (
        <div className="ui-page">
            <PageHeader
                title="Activity"
                subtitle="Who changed what, and when"
                actions={
                    <select className="ui-input" aria-label="Organization" value={organization ? String(organization.id) : ""} disabled={loading || !organizations.length} onChange={(e) => setChosen(e.target.value)}>
                        {!organization && <option value="">{loading ? "Loading…" : "No organizations yet"}</option>}
                        {organizations.map((o) => <option key={o.id} value={String(o.id)}>{o.name}</option>)}
                    </select>
                }
            />
            {error ? (
                <ErrorState message={error} onRetry={reload} />
            ) : organization && <OrganizationActivity key={organization.id} organizationId={organization.id} organizationName={organization.name} />}
        </div>
    );
}
