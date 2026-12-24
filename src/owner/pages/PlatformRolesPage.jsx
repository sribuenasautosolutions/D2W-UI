import { useAuth } from "../../auth/AuthContext";
import PageHeader from "../../components/ui/PageHeader";
import { EmptyState } from "../../components/ui/StateViews";
import PlatformTeamTabs from "../components/platformAdmins/PlatformTeamTabs";
import PermissionCatalogue from "../components/roles/PermissionCatalogue";
import RolesPanel from "../components/roles/RolesPanel";

/** Platform roles: SYSTEM roles only. Only the Platform Owner can change them or the catalogue. */
export default function PlatformRolesPage({ view = "roles" }) {
    const { user, hasPermission } = useAuth();
    const isPlatformOwner = user?.platformOwner === true;
    const canViewCatalogue = isPlatformOwner || hasPermission("PERMISSIONS.VIEW");

    return (
        <div className="ui-page">
            <PageHeader title="My team" subtitle="People who help you run the platform, and the roles they can have" />
            <PlatformTeamTabs />
            {view === "roles" ? (
                <RolesPanel
                    scope="SYSTEM"
                    place="Whole platform"
                    isPlatformOwner={isPlatformOwner}
                    canCreate={isPlatformOwner}
                    canUpdate={isPlatformOwner}
                    intro="Roles for platform admins. They reach only the organizations and stores each person looks after."
                    emptyMessage="Create a role, then give it to someone on the platform team."
                />
            ) : canViewCatalogue ? (
                <PermissionCatalogue canEdit={isPlatformOwner} onChanged={() => {}} />
            ) : (
                <EmptyState title="Access restricted" message="You do not have access to the permission list." />
            )}
        </div>
    );
}
