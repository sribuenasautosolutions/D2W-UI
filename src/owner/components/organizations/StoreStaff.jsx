import { useCallback, useState } from "react";
import { ArrowLeft } from "lucide-react";
import toast from "react-hot-toast";
import { useAuth } from "../../../auth/AuthContext";
import Button from "../../../components/ui/Button";
import DataTable from "../../../components/ui/DataTable";
import useConfirm from "../../../components/ui/useConfirm";
import { listStoreRoles, setUpStore } from "../../../services/peopleSetupService";
import api from "../../../services/api";
import {
    extractApiError,
    getUserAssignments,
    getUserDirectory,
    revokeUserStoreAccess,
} from "../../../services/userManagementService";
import AddPersonWizard from "./AddPersonWizard";
import { removeStoreAccessQuestion } from "./storeAccessQuestion";
import useBatch from "./useBatch";
import useLoad from "./useLoad";

/**
 * The people of one store ("Staff"), and the shared Add person wizard with this store preselected.
 * "Role in this store" comes from each person's ACTIVE role assignments for THIS store
 * (GET /access-control/users/{id}/assignments), the same records the Roles tab counts. The user
 * directory's single roleName can come from another store, so it is not used for this column.
 */
export default function StoreStaff({ organization, store, isPlatformOwner, canAdd, canRemove = false, onBack, onChanged }) {
    const { user } = useAuth();
    const [adding, setAdding] = useState(false);
    const [confirm, confirmDialog] = useConfirm();

    // The Platform Owner's visit also creates the Manager and Employee roles if the store lacks them.
    const loadJobs = useCallback(async () => {
        try {
            const roles = await (isPlatformOwner ? setUpStore(organization.id, store.id) : listStoreRoles(store.id));
            return { roles, problem: "" };
        } catch (e) {
            return { roles: [], problem: e.setupMessage || e.response?.data?.message || "Unable to load roles" };
        }
    }, [isPlatformOwner, organization.id, store.id]);
    const jobs = useLoad(loadJobs, "Unable to load roles");

    const loadPeople = useCallback(
        async () => (await getUserDirectory({ storeId: store.id, size: 100 })).content || [],
        [store.id]
    );
    const people = useLoad(loadPeople, "Unable to load staff");

    // Names for every role id, active or not, so an assignment to a switched-off role still shows its name.
    const loadRoleNames = useCallback(async () => {
        const all = (await api.get("/access-control/roles")).data;
        return Object.fromEntries((Array.isArray(all) ? all : []).map((r) => [String(r.id), r]));
    }, []);
    const roleIndex = useLoad(loadRoleNames, "Unable to load roles");

    const personIds = (people.data || []).map((p) => String(p.id));
    const [storeJobs] = useBatch(personIds, async (userId) => {
        const assignments = await getUserAssignments(userId);
        const active = assignments.filter((a) => a.active);
        return {
            here: active.filter((a) => String(a.storeId) === String(store.id)).map((a) => String(a.roleId)),
            elsewhere: active.filter((a) => String(a.storeId) !== String(store.id)).length,
        };
    });

    const jobOf = (person) => {
        const value = storeJobs[String(person.id)];
        if (value === undefined) return <span className="org-muted">…</span>;
        if (value === null) return <span className="org-muted">Not visible</span>;
        if (!value.here.length) {
            return (
                <span className="org-attention">
                    No role in this store{value.elsewhere ? ` (has a role in another store)` : ""}
                </span>
            );
        }
        return value.here
            .map((roleId) => {
                const role = roleIndex.data?.[roleId];
                if (!role) return `Role #${roleId}`;
                return role.active === false ? `${role.name} (switched off)` : role.name;
            })
            .join(", ");
    };

    const remove = async (person) => {
        if (!(await confirm(removeStoreAccessQuestion(person.name, store.storeName)))) return;
        try {
            await revokeUserStoreAccess(person.id, store.id);
            toast.success("Store access removed.");
            people.reload();
            onChanged();
        } catch (e) {
            toast.error(extractApiError(e, "The access was not removed"));
        }
    };

    const roles = jobs.data?.roles || [];
    const problem = jobs.data && (jobs.data.problem || (!roles.length && "This store has no role yet."));
    return (
        <div className="org-stack">
            <div className="org-bar">
                <span className="org-actions">
                    <Button small variant="secondary" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" /> Stores</Button>
                    <strong>{store.storeName}: staff</strong>
                </span>
                {canAdd && roles.length > 0 && <Button onClick={() => setAdding(true)}>Add person</Button>}
            </div>

            {problem && <p className="org-error" role="alert">{problem}</p>}

            <DataTable
                label={`Staff of ${store.storeName}`}
                columns={[
                    { key: "name", header: "Name" },
                    { key: "email", header: "Email" },
                    { key: "phone", header: "Phone" },
                    { key: "job", header: "Role in this store", render: jobOf },
                    canRemove && {
                        key: "actions",
                        header: "",
                        align: "right",
                        render: (person) =>
                            String(person.id) !== String(user?.userId) && (
                                <Button small variant="secondary" onClick={() => remove(person)}>Remove from store</Button>
                            ),
                    },
                ].filter(Boolean)}
                rows={people.data || []}
                loading={people.loading}
                error={people.error}
                onRetry={people.reload}
                emptyMessage="No staff yet."
            />

            {confirmDialog}
            {adding && (
                <AddPersonWizard
                    organization={organization}
                    presetStoreId={store.id}
                    isPlatformOwner={isPlatformOwner}
                    onClose={() => setAdding(false)}
                    onDone={() => {
                        setAdding(false);
                        people.reload();
                        onChanged();
                    }}
                />
            )}
        </div>
    );
}
