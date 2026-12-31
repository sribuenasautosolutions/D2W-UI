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
import { initials } from "../simple/initials";
import { organizationAccessOf, storeAccessOf } from "./memberAccess";
import useLoad from "./useLoad";

const STATUS_ACTIONS = {
    ACTIVE: [["SUSPENDED", "Deactivate"], ["REVOKED", "Remove"]],
    SUSPENDED: [["ACTIVE", "Activate"], ["REVOKED", "Remove"]],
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
    const [peopleTab, setPeopleTab] = useState("ALL"); // "COMPANY" | "STORE"
    const [storeFilter, setStoreFilter] = useState("ALL");
    const [roleFilter, setRoleFilter] = useState("ALL");

    const load = useCallback(() => listMembers(organization.id), [organization.id]);
    const { data: members = [], loading, error, reload } = useLoad(load, "Unable to load members");
    const primary = members.find((m) => m.isPrimaryAdmin);

    const isCompanyPerson = (m) =>
        Boolean(m.isPrimaryAdmin) ||
        organizationAccessOf(m) !== "None" ||
        storeAccessOf(m).length === 0;
    const isStoreStaff = (m) => !m.isPrimaryAdmin && storeAccessOf(m).length > 0;

    const companyMembers = members.filter(isCompanyPerson);
    const storeStaffMembers = members.filter(isStoreStaff);
    const activeTabKey = peopleTab === "ALL" ? "COMPANY" : peopleTab;
    const scopedMembers = activeTabKey === "COMPANY" ? companyMembers : storeStaffMembers;

    const roleLabelOf = (m) => {
        if (m.isPrimaryAdmin) return ["Organization Owner"];
        if (!m.roles?.length) return [];
        return m.roles.map((r) => {
            const label = words(r);
            return label.toLowerCase() === "manager" && m.stores?.length ? "Store Manager" : label;
        });
    };
    const storeOptions = [...new Set(storeStaffMembers.flatMap((m) => m.stores || []))].sort();
    const roleOptions = [...new Set(scopedMembers.flatMap(roleLabelOf))].sort();
    const filteredMembers = scopedMembers.filter((m) => {
        const matchesStore =
            activeTabKey === "COMPANY" ||
            storeFilter === "ALL" ||
            (m.stores || []).includes(storeFilter);
        const matchesRole = roleFilter === "ALL" || roleLabelOf(m).includes(roleFilter);
        return matchesStore && matchesRole;
    });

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
                message: status === "REVOKED" ? "This person will lose access to this organization and its stores." : undefined,
                confirmLabel: label,
                danger: status !== "ACTIVE",
            },
            () => setMemberStatus(organization.id, member.id, status),
            "Membership updated"
        );

    const makePrimary = (member) =>
        run(
            member,
            {
                title: `Make ${member.userName} the Organization Owner?`,
                message: primary
                    ? `${member.userName} gets full access to ${organization.name} and all its stores. ${primary.userName} stays a member, but loses every role, delegation and store access here and is signed out. They can sign in again, but have no access until it is given to them.`
                    : `${member.userName} gets full access to ${organization.name} and all its stores.`,
                confirmLabel: primary ? "Transfer ownership" : "Appoint",
                danger: Boolean(primary),
            },
            () => (primary ? transferPrimaryAdmin : appointPrimaryAdmin)(organization.id, member.id),
            primary ? "Ownership transferred" : "Organization Owner appointed"
        );

    const canMakePrimary = primary ? access.canTransferPrimaryAdmin : access.canAppointPrimaryAdmin;

    const columns = [
        {
            key: "userName",
            header: "Person",
            render: (m) => (
                <div className="people-identity">
                    <span className="people-avatar" aria-hidden="true">{initials(m.userName)}</span>
                    <span className="people-name">
                        <strong>{m.userName}</strong>
                        {m.email && <small>{m.email}</small>}
                    </span>
                </div>
            ),
        },
        {
            key: "organizationAccess",
            header: "Company role",
            render: (m) => {
                const label = organizationAccessOf(m);
                if (!label || label === "None") return <span className="org-muted">—</span>;
                return (
                    <span className="people-chips">
                        <span className="people-chip people-chip--brand">{label}</span>
                    </span>
                );
            },
        },
        {
            key: "storeAccess",
            header: "Stores & roles",
            render: (m) => {
                const lines = storeAccessOf(m);
                if (!lines.length) return <span className="org-muted">—</span>;
                return (
                    <div className="ui-stack" style={{ gap: 4 }}>
                        {lines.map((line) => (
                            <span key={line.key} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                                <span style={{ fontWeight: 500 }}>{line.store}</span>
                                {line.roles ? (
                                    line.roles.split(",").map((r) => r.trim()).filter(Boolean).map((roleLabel) => (
                                        <span key={roleLabel} className="people-chip">{roleLabel}</span>
                                    ))
                                ) : (
                                    <span className="org-muted">No role yet</span>
                                )}
                            </span>
                        ))}
                    </div>
                );
            },
        },
        {
            key: "status",
            header: "Status",
            render: (m) => (
                <span className="org-actions">
                    <StatusBadge status={m.status} />
                    {m.isPrimaryAdmin && <span className="people-chip people-chip--brand">Owner</span>}
                </span>
            ),
        },
        {
            key: "actions",
            header: "",
            align: "right",
            render: (m) => (
                <span className="org-actions org-actions--end">
                    {canViewAccess && m.status !== "REVOKED" && (
                        <Button small variant="secondary" onClick={() => setViewing(m)}>
                            {m.isPrimaryAdmin ? "View" : "Assign role"}
                        </Button>
                    )}
                    {!m.isPrimaryAdmin && (
                        <>
                        {canMakePrimary && m.status === "ACTIVE" && (
                            <Button small variant="secondary" disabled={busyId === m.id} onClick={() => makePrimary(m)}>
                                Make Owner
                            </Button>
                        )}
                        {access.canChangeMemberStatus &&
                            (STATUS_ACTIONS[m.status] || []).map(([status, label]) => (
                                <Button
                                    key={status}
                                    small
                                    variant={status === "REVOKED" ? "danger" : "secondary"}
                                    disabled={busyId === m.id}
                                    onClick={() => changeStatus(m, status, label)}
                                >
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
                <div>
                    <h2 className="org-title">People</h2>
                    <p className="org-muted" style={{ margin: "2px 0 0" }}>
                        {activeTabKey === "COMPANY"
                            ? "Organization-level accounts. Store staff are managed under Store staff."
                            : "Store-level staff and their branch roles."}
                    </p>
                </div>
                <span className="org-actions">
                    {/* One clean action button; "New person / Existing account" toggle lives inside the dialog. */}
                    {needsAdmin && <Button onClick={() => setAddingAdmin(true)}>Add Organization Owner</Button>}
                    {!needsAdmin && canAddPeople && orgActive && (
                        <Button onClick={() => setWizard(true)}>
                            {activeTabKey === "COMPANY" ? "+ Add company user" : "+ Add store staff"}
                        </Button>
                    )}
                </span>
            </div>

            <div className="drawer-perms__bar" style={{ marginBottom: 12 }}>
                <div className="drawer-perms__tabs" role="tablist" aria-label="People scope">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTabKey === "COMPANY"}
                        className={`drawer-perms__tab${activeTabKey === "COMPANY" ? " is-active" : ""}`}
                        onClick={() => {
                            setPeopleTab("COMPANY");
                            setStoreFilter("ALL");
                            setRoleFilter("ALL");
                        }}
                    >
                        Company people
                        <span className="drawer-perms__count">{companyMembers.length}</span>
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTabKey === "STORE"}
                        className={`drawer-perms__tab${activeTabKey === "STORE" ? " is-active" : ""}`}
                        onClick={() => {
                            setPeopleTab("STORE");
                            setStoreFilter("ALL");
                            setRoleFilter("ALL");
                        }}
                    >
                        Store staff
                        <span className="drawer-perms__count">{storeStaffMembers.length}</span>
                    </button>
                </div>

                {!loading && !error && scopedMembers.length > 0 && ((activeTabKey === "STORE" && storeOptions.length > 0) || roleOptions.length > 1) && (
                    <div className="org-actions">
                        {activeTabKey === "STORE" && storeOptions.length > 0 && (
                            <FormField label="Filter by store" as="select" value={storeFilter} onChange={(e) => setStoreFilter(e.target.value)}>
                                <option value="ALL">All stores</option>
                                {storeOptions.map((storeName) => (
                                    <option key={storeName} value={storeName}>{storeName}</option>
                                ))}
                            </FormField>
                        )}
                        {roleOptions.length > 1 && (
                            <FormField label="Filter by role" as="select" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
                                <option value="ALL">All roles</option>
                                {roleOptions.map((roleName) => (
                                    <option key={roleName} value={roleName}>{roleName}</option>
                                ))}
                            </FormField>
                        )}
                    </div>
                )}
            </div>
            <DataTable
                stack
                label={`Members of ${organization.name}`}
                columns={columns}
                rows={filteredMembers}
                loading={loading}
                error={error}
                onRetry={reload}
                emptyMessage={
                    scopedMembers.length
                        ? "No people match the selected filters."
                        : activeTabKey === "COMPANY"
                        ? "No company-level users yet."
                        : "No store staff yet."
                }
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
                    title={`Who is the Organization Owner of ${organization.name}?`}
                    submitLabel="Add Organization Owner"
                    onClose={() => {
                        setAddingAdmin(false);
                        changed();
                    }}
                    onSubmit={async (values) => {
                        const { failedStores } = await addOrganizationAdmin(organization.id, values);
                        toast.success("Organization Owner added");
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
                    canManageCompanyRoles={isPlatformOwner || access.isPrimaryAdmin || access.canManageOrganizationRoles || access.canAddMember}
                    initialMode={activeTabKey === "COMPANY" ? "ORGANIZATION" : "STORE"}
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
                    onChanged={changed}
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
