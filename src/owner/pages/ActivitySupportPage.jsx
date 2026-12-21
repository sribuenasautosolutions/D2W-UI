import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import FormField from "../../components/ui/FormField";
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
            <PageHeader title="Activity & support" subtitle="Who changed roles, access, members and limits" />
            {error ? (
                <ErrorState message={error} onRetry={reload} />
            ) : (
                <>
                    <div className="ui-inline-form">
                        <FormField
                            label="Organization"
                            as="select"
                            value={organization ? String(organization.id) : ""}
                            disabled={loading || !organizations.length}
                            onChange={(e) => setChosen(e.target.value)}
                        >
                            {!organization && <option value="">{loading ? "Loading…" : "No organizations yet"}</option>}
                            {organizations.map((o) => <option key={o.id} value={String(o.id)}>{o.name}</option>)}
                        </FormField>
                    </div>
                    {organization && <OrganizationActivity key={organization.id} organizationId={organization.id} organizationName={organization.name} />}
                </>
            )}
            <section className="ui-panel">
                <h2 className="ui-panel__title">Looking for something else?</h2>
                <ul className="ui-rows">
                    <li>
                        <Link to="/owner/platform-team">Platform team</Link>
                        <span className="org-muted">Each platform admin's page shows who added them and their last status change.</span>
                    </li>
                    <li>
                        <Link to="/owner/platform-dashboard">Home</Link>
                        <span className="org-muted">Organizations that are at a limit or have no Primary Admin.</span>
                    </li>
                </ul>
            </section>
        </div>
    );
}
