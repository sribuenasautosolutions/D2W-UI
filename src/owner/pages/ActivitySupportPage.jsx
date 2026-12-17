import { Link } from "react-router-dom";
import PageHeader from "../../components/ui/PageHeader";
import "../components/organizations/organizations.css";

/**
 * Activity & support. BLOCKED: the server has no activity / audit log endpoint, so nothing is
 * listed here and nothing is made up.
 */
export default function ActivitySupportPage() {
    return (
        <div className="ui-page">
            <PageHeader title="Activity & support" subtitle="What changed on the platform, and where to get help" />
            <section className="ui-panel">
                <h2 className="ui-panel__title">Activity log is not available yet</h2>
                <p className="ui-panel__hint">
                    The server does not record platform activity that this page can show. When an activity or audit API exists, recent
                    changes to organizations, limits and platform admins will be listed here.
                </p>
            </section>
            <section className="ui-panel">
                <h2 className="ui-panel__title">Where to look today</h2>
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
