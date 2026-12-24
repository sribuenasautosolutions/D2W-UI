import { useNavigate } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { LogOut } from "lucide-react";
import Button from "../../components/ui/Button";
import PageHeader from "../../components/ui/PageHeader";
import { initials } from "../components/simple/initials";
import "../components/organizations/organizations.css";

/**
 * Settings: the signed-in account (read from the session) and sign out. Platform-wide settings are
 * not here yet: the server has no endpoint for them.
 */
export default function PlatformSettingsPage({ title = "Settings" }) {
    const { user, logoutSession } = useAuth();
    const navigate = useNavigate();

    return (
        <div className="ui-page">
            <PageHeader title={title} subtitle="Your account" />
            <section className="panel me">
                <div className="tm-id">
                    <i className="mono mono--big tint--blue" aria-hidden="true">{initials(user?.name)}</i>
                    <div><h2>{user?.name || "Your account"}</h2><p>{user?.platformOwner === true ? "Platform Owner" : "Team member"}</p></div>
                </div>
                <dl>
                    <dt>Email</dt><dd>{user?.email || "Not set"}</dd>
                    <dt>Access</dt><dd>{user?.platformOwner === true ? "All organizations and settings" : "The organizations you look after"}</dd>
                </dl>
                <Button
                    variant="secondary"
                    onClick={() => {
                        logoutSession();
                        navigate("/login", { replace: true });
                    }}
                >
                    <LogOut size={16} aria-hidden="true" /> Sign out
                </Button>
            </section>
        </div>
    );
}
