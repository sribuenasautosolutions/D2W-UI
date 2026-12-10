import { useCallback, useState } from "react";
import toast from "react-hot-toast";
import Button from "../../../components/ui/Button";
import DataTable from "../../../components/ui/DataTable";
import FormField from "../../../components/ui/FormField";
import { listStoreRoles, setUpStore } from "../../../services/peopleSetupService";
import { createUser, getUserDirectory } from "../../../services/userManagementService";
import { buildUserCreatePayload } from "../users/userFormHelpers";
import AddPersonDialog from "./AddPersonDialog";
import useLoad from "./useLoad";

/** The people of one store, and "Add person" with their job. */
export default function StoreStaff({ organization, store, isPlatformOwner, canAdd, onBack, onChanged }) {
    const [adding, setAdding] = useState(false);
    const [jobId, setJobId] = useState("");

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

    const roles = jobs.data?.roles || [];
    const problem = jobs.data && (jobs.data.problem || (!roles.length && "This store has no job yet."));
    // Employee is the safer default: Manager has to be chosen.
    const selectedJob = jobId || String(roles.find((r) => r.name === "Employee")?.id || "");

    const add = async (values) => {
        if (!selectedJob) {
            const error = new Error("Choose a job");
            error.setupMessage = "Choose a job.";
            throw error;
        }
        await createUser(buildUserCreatePayload(values, { roleId: Number(selectedJob), storeId: store.id }));
        toast.success("Person added");
        setAdding(false);
        people.reload();
        onChanged();
    };

    return (
        <div className="org-stack">
            <div className="org-bar">
                <span className="org-actions">
                    <Button small variant="secondary" onClick={onBack}>← Stores</Button>
                    <strong>{store.storeName} staff</strong>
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
                    { key: "roleName", header: "Job" },
                ]}
                rows={people.data || []}
                loading={people.loading}
                error={people.error}
                onRetry={people.reload}
                emptyMessage="No staff yet."
            />

            {adding && (
                <AddPersonDialog title={`Add person to ${store.storeName}`} submitLabel="Add person" onSubmit={add} onClose={() => setAdding(false)}>
                    <FormField label="Job" as="select" value={selectedJob} onChange={(e) => setJobId(e.target.value)}>
                        <option value="">Select job</option>
                        {roles.map((r) => <option key={r.id} value={String(r.id)}>{r.name}</option>)}
                    </FormField>
                </AddPersonDialog>
            )}
        </div>
    );
}
