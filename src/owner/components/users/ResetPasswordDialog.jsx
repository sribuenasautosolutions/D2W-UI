import { useState } from "react";
import toast from "react-hot-toast";
import Button from "../../../components/ui/Button";
import Dialog from "../../../components/ui/Dialog";
import FormField from "../../../components/ui/FormField";
import { extractApiError, resetUserPassword } from "../../../services/userManagementService";
import { passwordProblem } from "./userFormHelpers";

/** Sets a new password for someone else. The server signs that person out everywhere. */
export default function ResetPasswordDialog({ person, onClose }) {
    const [password, setPassword] = useState("");
    const [repeat, setRepeat] = useState("");
    const [show, setShow] = useState(false);
    const [errors, setErrors] = useState({});
    const [busy, setBusy] = useState(false);

    const submit = async (event) => {
        event.preventDefault();
        const next = {
            password: password ? passwordProblem(password) : "Enter a new password",
            repeat: password === repeat ? "" : "The passwords do not match",
        };
        setErrors(next);
        if (next.password || next.repeat) return;
        setBusy(true);
        try {
            await resetUserPassword(person.id, password);
            toast.success("Password reset.");
            onClose();
        } catch (e) {
            setErrors({ form: extractApiError(e, "The password was not reset") });
            setBusy(false);
        }
    };

    const type = show ? "text" : "password";
    return (
        <Dialog
            title={`Reset password for ${person.name}`}
            onClose={busy ? undefined : onClose}
            footer={
                <>
                    <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
                    <Button type="submit" form="reset-password" loading={busy}>Reset password</Button>
                </>
            }
        >
            <form id="reset-password" className="ui-stack" onSubmit={submit} noValidate>
                <p>{person.name} is signed out everywhere and signs in with the new password. No message is sent, so tell them yourself.</p>
                {errors.form && <p className="ui-field__error" role="alert">{errors.form}</p>}
                <FormField label="New password" type={type} value={password} autoComplete="new-password" maxLength={72} error={errors.password} onChange={(e) => setPassword(e.target.value)} />
                <p className="ui-block__hint">8 to 72 characters, with an uppercase letter, a lowercase letter, a number and a symbol.</p>
                <FormField label="Repeat new password" type={type} value={repeat} autoComplete="new-password" maxLength={72} error={errors.repeat} onChange={(e) => setRepeat(e.target.value)} />
                <label className="ui-check">
                    <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
                    Show password
                </label>
            </form>
        </Dialog>
    );
}
