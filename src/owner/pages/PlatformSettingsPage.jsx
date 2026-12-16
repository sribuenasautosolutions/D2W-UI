import { useNavigate } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import Button from "../../components/ui/Button";
import PageHeader from "../../components/ui/PageHeader";
import "../components/organizations/organizations.css";

/**
 * Settings: the signed-in account (read from the session) and sign out. Platform-wide settings are
 * BLOCKED: the server has no platform settings endpoint.
 */
export default function PlatformSettingsPage() {
    const { user, logoutSession } = useAuth();
    const navigate = useNavigate();

    return (
        <div className="ui-page">
            <PageHeader title="Settings" subtitle="Your account" />
            <section className="ui-panel org-stack">
                <h2 className="ui-panel__title">Account</h2>
                <dl className="ui-dl">
                    <dt>Name</dt>
                    <dd>{user?.name || "—"}</dd>
                    <dt>Email</dt>
                    <dd>{user?.email || "—"}</dd>
                    <dt>Access</dt>
                    <dd>{user?.platformOwner === true ? "Platform Owner" : "—"}</dd>
                </dl>
            </section>
            <section className="ui-panel">
                <h2 className="ui-panel__title">Platform settings</h2>
                <p className="ui-panel__hint">Not available yet: the server has no platform settings endpoint.</p>
            </section>
            <div>
                <Button
                    variant="secondary"
                    onClick={() => {
                        logoutSession();
                        navigate("/login", { replace: true });
                    }}
                >
                    Sign out
                </Button>
            </div>
        </div>
    );
}
