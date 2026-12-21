import { useState } from "react";
import Dialog from "../../../components/ui/Dialog";
import { apiError } from "../../../services/organizationService";
import { extractFieldErrors } from "../../../services/userManagementService";
import UserProfileForm from "../users/UserProfileForm";

/** Name, email, phone and password, with anything else (such as a role) passed as children. */
export default function AddPersonDialog({ title, submitLabel, onSubmit, onClose, children }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [fieldErrors, setFieldErrors] = useState({});

    const submit = async (values) => {
        setBusy(true);
        setError("");
        setFieldErrors({});
        try {
            await onSubmit(values);
        } catch (e) {
            setError(e.setupMessage || apiError(e, "Unable to add this person"));
            setFieldErrors(extractFieldErrors(e));
            setBusy(false);
        }
    };

    return (
        <Dialog title={title} onClose={busy ? undefined : onClose}>
            <div className="org-stack">
                {children}
                <UserProfileForm
                    mode="create"
                    busy={busy}
                    serverError={error}
                    serverFieldErrors={fieldErrors}
                    submitLabel={submitLabel}
                    onSubmit={submit}
                    onCancel={onClose}
                />
            </div>
        </Dialog>
    );
}
