import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import Button from "../../../components/ui/Button";
import DataTable from "../../../components/ui/DataTable";
import Dialog from "../../../components/ui/Dialog";
import FormField from "../../../components/ui/FormField";
import useConfirm from "../../../components/ui/useConfirm";
import { ErrorState, LoadingState } from "../../../components/ui/StateViews";
import {
    addMember,
    apiError,
    appointPrimaryAdmin,
    listMembers,
    listVisibleUsers,
    setMemberStatus,
    transferPrimaryAdmin,
} from "../../../services/organizationService";
import PrimaryAdminAppointmentView from "../platformAdmins/PrimaryAdminAppointmentView";
import StatusBadge from "../platformAdmins/StatusBadge";
import MemberAccessDialog from "./MemberAccessDialog";
import { addOrganizationAdmin } from "../../../services/peopleSetupService";
import AddPersonDialog from "./AddPersonDialog";
import AddPersonWizard from "./AddPersonWizard";
import { words } from "../roles/roleLabels";
import useLoad from "./useLoad";

const STATUS_ACTIONS = {
    ACTIVE: [["SUSPENDED", "Suspend"], ["REVOKED", "Revoke"]],
    SUSPENDED: [["ACTIVE", "Reactivate"], ["REVOKED", "Revoke"]],
};

/** The user list is fetched only when this dialog opens. */
function AddMemberDialog({ organizationId, memberUserIds, onClose, onAdded }) {
    const [search, setSearch] = useState("");
    const [busyId, setBusyId] = useState(null);
    const [error, setError] = useState("");
    const users = useLoad(listVisibleUsers, "Unable to load users");

    const query = search.trim().toLowerCase();
    const matches =
        query.length < 2
            ? []
            : (users.data || [])
                  .filter((u) => !memberUserIds.has(String(u.id)))
                  .filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(query))
                  .slice(0, 20);

    const add = async (user) => {
        setBusyId(user.id);
        setError("");
        try {
            await addMember(organizationId, user.id);
            toast.success(`${user.name} added`);
            onAdded();
        } catch (requestError) {
            setError(apiError(requestError, "Unable to add member"));
            setBusyId(null);
        }
    };

    return (
        <Dialog title="Add member" onClose={onClose} footer={<Button variant="secondary" onClick={onClose}>Close</Button>}>
            {users.loading ? (
                <LoadingState message="Loading users…" />
            ) : users.error ? (
                <ErrorState message={users.error} onRetry={users.reload} />
            ) : (
                <>
                    <FormField label="Search by name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
                    {query.length >= 2 && !matches.length && <p className="org-muted">No matching user outside this organization.</p>}
                    <ul className="org-list">
                        {matches.map((user) => (
                            <li key={user.id}>
                                <span>
                                    {user.name}
                                    <span className="org-muted"> {user.email}</span>
                                </span>
                                <Button small loading={busyId === user.id} disabled={busyId !== null} onClick={() => add(user)}>Add</Button>
                            </li>
                        ))}
                    </ul>
                </>
            )}
            {error && <p className="org-error" role="alert">{error}</p>}
        </Dialog>
    );
}

function MemberList({ organization, access, onChanged, canViewAccess, canAddPeople, isPlatformOwner }) {
    const [confirm, confirmDialog] = useConfirm();
    const [adding, setAdding] = useState(false);
    const [addingAdmin, setAddingAdmin] = useState(false);
    const [wizard, setWizard] = useState(false);
    const [viewing, setViewing] = useState(null);
    const [busyId, setBusyId] = useState(null);

    const load = useCallback(() => listMembers(organization.id), [organization.id]);
    const { data: members = [], loading, error, reload } = useLoad(load, "Unable to load members");
    const primary = members.find((m) => m.isPrimaryAdmin);

    // ?add=1 (from Home or "Add staff") opens the right form once the people are loaded.
    const [params, setParams] = useSearchParams();
    const askedToAdd = params.get("add") === "1" && !loading && !error && organization.isActive !== false;
    const hasPrimary = Boolean(primary);
    useEffect(() => {
        if (!askedToAdd) return;
        setParams({}, { replace: true });
        if (hasPrimary && canAddPeople) setWizard(true);
        else if (!hasPrimary && access.canAppointPrimaryAdmin) setAddingAdmin(true);
    }, [askedToAdd, hasPrimary, canAddPeople, access.canAppointPrimaryAdmin, setParams]);

    const changed = () => {
        reload();
        onChanged();
    };

    const run = async (member, question, request, successText) => {
        if (!(await confirm(question))) return;
        setBusyId(member.id);
        try {
            await request();
            toast.success(successText);
            changed();
        } catch (requestError) {
            toast.error(apiError(requestError, "Unable to update member"));
        } finally {
            setBusyId(null);
        }
    };

    const changeStatus = (member, status, label) =>
        run(
            member,
            {
                title: `${label} ${member.userName}?`,
                confirmLabel: label,
                danger: status !== "ACTIVE",
                requireText: status === "REVOKED" ? "REVOKE" : null,
            },
            () => setMemberStatus(organization.id, member.id, status),
            "Membership updated"
        );

    const makePrimary = (member) =>
        run(
            member,
            {
                title: `Make ${member.userName} the Primary Admin?`,
                message: primary
                    ? `${primary.userName} will stop being the Primary Admin.${access.isPrimaryAdmin ? " You will lose that authority." : ""}`
                    : undefined,
                confirmLabel: primary ? "Transfer" : "Appoint",
            },
            () => (primary ? transferPrimaryAdmin : appointPrimaryAdmin)(organization.id, member.id),
            "Primary Admin updated"
        );

    const canMakePrimary = primary ? access.canTransferPrimaryAdmin : access.canAppointPrimaryAdmin;

    const columns = [
        {
            key: "userName",
            header: "Name",
            render: (m) => (
                <span>
                    {m.userName}
                    {m.email && <span className="ui-table__sub" style={{ display: "block", overflowWrap: "anywhere" }}>{m.email}</span>}
                </span>
            ),
        },
        {
            key: "roles",
            header: "Role",
            render: (m) => {
                if (m.isPrimaryAdmin) return "Organization Admin";
                if (!m.roles?.length) return "None";
                return m.roles
                    .map((r) => {
                        const label = words(r);
                        return label.toLowerCase() === "manager" && m.stores?.length ? "Store Manager" : label;
                    })
                    .join(", ");
            },
        },
        { key: "stores", header: "Stores", render: (m) => (m.isPrimaryAdmin ? "All stores" : m.stores?.length ? m.stores.join(", ") : "None") },
        {
            key: "status",
            header: "Status",
            render: (m) => (
                <span className="org-actions">
                    <StatusBadge status={m.status} />
                    {m.isPrimaryAdmin && <span className="org-tag">Primary Admin</span>}
                </span>
            ),
        },
        {
            key: "actions",
            header: "",
            align: "right",
            render: (m) => (
                <span className="org-actions org-actions--end">
                    {canViewAccess && <Button small variant="secondary" onClick={() => setViewing(m)}>Access</Button>}
                    {!m.isPrimaryAdmin && (
                        <>
                        {canMakePrimary && m.status === "ACTIVE" && (
                            <Button small variant="secondary" disabled={busyId === m.id} onClick={() => makePrimary(m)}>
                                Make Primary Admin
                            </Button>
                        )}
                        {access.canChangeMemberStatus &&
                            (STATUS_ACTIONS[m.status] || []).map(([status, label]) => (
                                <Button key={status} small variant="secondary" disabled={busyId === m.id} onClick={() => changeStatus(m, status, label)}>
                                    {label}
                                </Button>
                            ))}
                        </>
                    )}
                </span>
            ),
        },
    ];

    const orgActive = organization.isActive !== false;
    const needsAdmin = access.canAppointPrimaryAdmin && !loading && !primary && orgActive;

    return (
        <>
            <div className="org-bar">
                <h2 className="org-title">People</h2>
                <span className="org-actions">
                    {/* One main button: "Add admin" while the organization has no Primary Admin, else "Add person". */}
                    {access.canAddMember && orgActive && (
                        <Button variant="secondary" onClick={() => setAdding(true)}>Add existing person</Button>
                    )}
                    {needsAdmin && <Button onClick={() => setAddingAdmin(true)}>Add Organization Admin</Button>}
                    {!needsAdmin && canAddPeople && orgActive && <Button onClick={() => setWizard(true)}>Add person</Button>}
                </span>
            </div>
            <DataTable
                stack
                label={`Members of ${organization.name}`}
                columns={columns}
                rows={members}
                loading={loading}
                error={error}
                onRetry={reload}
                emptyMessage="No members yet."
            />
            {adding && (
                <AddMemberDialog
                    organizationId={organization.id}
                    memberUserIds={new Set(members.map((m) => String(m.userId)))}
                    onClose={() => setAdding(false)}
                    onAdded={() => {
                        setAdding(false);
                        changed();
                    }}
                />
            )}
            {addingAdmin && (
                <AddPersonDialog
                    title={`Who is the Organization Admin of ${organization.name}?`}
                    submitLabel="Add Organization Admin"
                    onClose={() => {
                        setAddingAdmin(false);
                        changed();
                    }}
                    onSubmit={async (values) => {
                        const { failedStores } = await addOrganizationAdmin(organization.id, values);
                        toast.success("Organization Admin added");
                        if (failedStores.length) toast.error(`Not set up yet: ${failedStores.join(", ")}`);
                        setAddingAdmin(false);
                        changed();
                    }}
                />
            )}
            {wizard && (
                <AddPersonWizard
                    organization={organization}
                    isPlatformOwner={isPlatformOwner}
                    onClose={() => setWizard(false)}
                    onDone={() => {
                        setWizard(false);
                        changed();
                    }}
                />
            )}
            {viewing && (
                <MemberAccessDialog
                    organization={organization}
                    member={viewing}
                    canGiveStores={canAddPeople || access.canManageStoreAccess}
                    canGiveRoles={canAddPeople || access.canAssignStoreRoles}
                    canManageOrganizationRoles={access.canManageOrganizationRoles}
                    isPlatformOwner={isPlatformOwner}
                    onChanged={onChanged}
                    onClose={() => setViewing(null)}
                />
            )}
            {confirmDialog}
        </>
    );
}

export default function MembersTab({ organization, access, onChanged, hasPermission, isPlatformOwner = false }) {
    // The backend still authorizes each read; this only decides whether to offer the button.
    const canViewAccess =
        access.canAddMember || access.canAssignStoreRoles || access.canManageStoreAccess || hasPermission("EMPLOYEES.VIEW");
    return (
        <div className="org-stack">
            {/* Search-and-appoint for a delegated Platform Admin, limited to this one organization. */}
            {access.canAppointAsPlatformAdmin && <PrimaryAdminAppointmentView embedded organizations={[organization]} />}
            {access.canReadMembers && <MemberList
                    organization={organization}
                    access={access}
                    onChanged={onChanged}
                    canViewAccess={canViewAccess}
                    isPlatformOwner={isPlatformOwner}
                    canAddPeople={isPlatformOwner || access.isPrimaryAdmin || hasPermission("EMPLOYEES.CREATE")}
                />}
            {!access.canReadMembers && !access.canAppointAsPlatformAdmin && (
                <p className="org-muted">You do not have access to this organization's members.</p>
            )}
        </div>
    );
}
