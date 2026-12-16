import { useCallback, useState } from "react";
import { ArrowLeft } from "lucide-react";
import Button from "../../../components/ui/Button";
import DataTable from "../../../components/ui/DataTable";
import { listStoreRoles, setUpStore } from "../../../services/peopleSetupService";
import api from "../../../services/api";
import { getUserAssignments, getUserDirectory } from "../../../services/userManagementService";
import AddPersonWizard from "./AddPersonWizard";
import useBatch from "./useBatch";
import useLoad from "./useLoad";

/**
 * The people of one store ("Employees"), and the shared Add person wizard with this store preselected.
 * "Job in this store" comes from each person's ACTIVE role assignments for THIS store
 * (GET /access-control/users/{id}/assignments), the same records the Roles tab counts. The user
 * directory's single roleName can come from another store, so it is not used for this column.
 */
export default function StoreStaff({ organization, store, isPlatformOwner, canAdd, onBack, onChanged }) {
    const [adding, setAdding] = useState(false);

    // The Platform Owner's visit also creates the Manager and Employee jobs if the store lacks them.
    const loadJobs = useCallback(async () => {
        try {
            const roles = await (isPlatformOwner ? setUpStore(organization.id, store.id) : listStoreRoles(store.id));
            return { roles, problem: "" };
        } catch (e) {
            return { roles: [], problem: e.setupMessage || e.response?.data?.message || "Unable to load jobs" };
        }
    }, [isPlatformOwner, organization.id, store.id]);
    const jobs = useLoad(loadJobs, "Unable to load jobs");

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
                    No job in this store{value.elsewhere ? ` (has a job in another store)` : ""}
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

    const roles = jobs.data?.roles || [];
    const problem = jobs.data && (jobs.data.problem || (!roles.length && "This store has no job yet."));
    return (
        <div className="org-stack">
            <div className="org-bar">
                <span className="org-actions">
                    <Button small variant="secondary" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" /> Stores</Button>
                    <strong>{store.storeName}: employees</strong>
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
                    { key: "job", header: "Job in this store", render: jobOf },
                ]}
                rows={people.data || []}
                loading={people.loading}
                error={people.error}
                onRetry={people.reload}
                emptyMessage="No staff yet."
            />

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
