import { useCallback, useState } from "react";
import toast from "react-hot-toast";
import Button from "../../../components/ui/Button";
import Dialog from "../../../components/ui/Dialog";
import FormField from "../../../components/ui/FormField";
import { ErrorState, LoadingState } from "../../../components/ui/StateViews";
import { apiError, listMembers } from "../../../services/organizationService";
import { assignRole } from "../../../services/userManagementService";
import RolesPanel from "../roles/RolesPanel";
import { isStandardRole, words } from "../roles/roleLabels";
import useLoad from "./useLoad";

/** Gives one organization role to an active member. The Primary Admin already holds all of it. */
function GiveRoleDialog({ organization, role, onClose, onDone }) {
    const load = useCallback(() => listMembers(organization.id), [organization.id]);
    const { data, loading, error, reload } = useLoad(load, "Unable to load members");
    const [userId, setUserId] = useState("");
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState("");
    const members = (data || []).filter((m) => m.status === "ACTIVE" && !m.isPrimaryAdmin);
    const standard = isStandardRole(role);

    const save = async () => {
        setBusy(true);
        setProblem("");
        try {
            await assignRole({ userId, roleId: role.id, storeId: null });
            toast.success(standard ? "Organization Admin appointed" : "Role given");
            onDone();
        } catch (requestError) {
            setProblem(apiError(requestError, "Unable to give this role"));
            setBusy(false);
        }
    };

    return (
        <Dialog
            title={standard ? "Appoint Organization Admin" : `Give ${words(role.name)} to a member`}
            onClose={busy ? undefined : onClose}
            footer={
                <>
                    <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
                    <Button onClick={save} loading={busy} disabled={!userId}>{standard ? "Appoint" : "Give role"}</Button>
                </>
            }
        >
            {loading ? (
                <LoadingState message="Loading members…" />
            ) : error ? (
                <ErrorState message={error} onRetry={reload} />
            ) : members.length ? (
                <>
                    <p className="org-muted">This role covers every store of {organization.name}.</p>
                    <FormField label="Member" as="select" value={userId} onChange={(e) => setUserId(e.target.value)}>
                        <option value="">Choose a member</option>
                        {members.map((m) => <option key={m.userId} value={String(m.userId)}>{m.userName || `User #${m.userId}`}</option>)}
                    </FormField>
                    {problem && <p className="org-error" role="alert">{problem}</p>}
                </>
            ) : (
                <p className="org-muted">No other active member yet. Add the person under Members first.</p>
            )}
        </Dialog>
    );
}

/**
 * ORGANIZATION roles of this organization only. Store roles are under Stores, one store at a time.
 * Only the Platform Owner and the organization's Primary Admin may change or give them.
 */
export default function RolesTab({ organization, isPlatformOwner, access }) {
    const [giving, setGiving] = useState(null);
    const [version, setVersion] = useState(0);
    const canManage = access.canManageOrganizationRoles && organization.isActive !== false;

    return (
        <div className="org-stack">
            {access.canViewOrganizationRoles && (
                <RolesPanel
                    scope="ORGANIZATION"
                    organizationId={organization.id}
                    place={organization.name}
                    isPlatformOwner={isPlatformOwner}
                    canCreate={canManage}
                    canUpdate={canManage}
                    version={version}
                    intro={`These roles cover all of ${organization.name}. To take one away, open Members, then Access.`}
                    emptyMessage="The standard Organization Admin role appears here once the organization has it."
                    roleActions={(role) =>
                        canManage && role.active && (
                            <Button onClick={() => setGiving(role)}>
                                {isStandardRole(role) ? "Appoint Organization Admin" : "Give to a member"}
                            </Button>
                        )
                    }
                />
            )}
            {giving && (
                <GiveRoleDialog
                    organization={organization}
                    role={giving}
                    onClose={() => setGiving(null)}
                    onDone={() => {
                        setGiving(null);
                        setVersion((v) => v + 1);
                    }}
                />
            )}
        </div>
    );
}
