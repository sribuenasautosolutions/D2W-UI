import { useState } from "react";
import toast from "react-hot-toast";
import Button from "../../../components/ui/Button";
import Dialog from "../../../components/ui/Dialog";
import FormField from "../../../components/ui/FormField";
import { apiError, createOrganization } from "../../../services/organizationService";
import { addOrganizationAdmin } from "../../../services/peopleSetupService";
import AddPersonDialog from "./AddPersonDialog";

const LIMITS = [
    { key: "maxStores", label: "Maximum stores" },
    { key: "maxMembers", label: "Maximum people" },
];

export default function CreateOrganizationDialog({ onClose, onCreated }) {
    const [form, setForm] = useState({ name: "", maxStores: "3", maxMembers: "10" });
    const [created, setCreated] = useState(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

    const save = async (event) => {
        event.preventDefault();
        const body = { name: form.name.trim() };
        if (body.name.length < 2) {
            setError("Enter a name with at least 2 characters.");
            return;
        }
        for (const { key } of LIMITS) {
            const raw = form[key].trim();
            if (raw === "") continue;
            const number = Number(raw);
            if (!(Number.isInteger(number) && number >= 0)) {
                setError("Limits must be whole numbers of 0 or more.");
                return;
            }
            body[key] = number;
        }
        setBusy(true);
        setError("");
        try {
            const organization = await createOrganization(body);
            toast.success("Organization created");
            setCreated(organization);
        } catch (requestError) {
            setError(apiError(requestError, "Unable to create organization"));
            setBusy(false);
        }
    };

    if (created) {
        const addAdmin = async (values) => {
            const { failedStores } = await addOrganizationAdmin(created.id, values);
            toast.success("Admin added");
            if (failedStores.length) toast.error(`Not set up yet: ${failedStores.join(", ")}`);
            onCreated(created);
        };
        // Cancel skips this step: the admin can be added later under Members & users.
        return (
            <AddPersonDialog title={`Who is the admin of ${created.name}?`} submitLabel="Add admin" onSubmit={addAdmin} onClose={() => onCreated(created)} />
        );
    }

    return (
        <Dialog
            title="Add organization"
            onClose={busy ? undefined : onClose}
            footer={
                <>
                    <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
                    <Button type="submit" form="org-create-form" loading={busy}>Next</Button>
                </>
            }
        >
            <form id="org-create-form" className="org-form" onSubmit={save} noValidate>
                <FormField label="Name" value={form.name} maxLength={160} onChange={set("name")} />
                {LIMITS.map(({ key, label }) => (
                    <FormField key={key} label={label} type="number" min="0" value={form[key]} onChange={set(key)} />
                ))}
                <p className="org-muted">Next you add the person who manages this organization</p>
                {error && <p className="org-error" role="alert">{error}</p>}
            </form>
        </Dialog>
    );
}
