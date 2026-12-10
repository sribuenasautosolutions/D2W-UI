import { useState } from "react";
import Button from "./Button";
import Dialog from "./Dialog";
import FormField from "./FormField";

function ConfirmBody({ title, message, confirmLabel, cancelLabel, danger, requireText, busy, error, onConfirm, onCancel }) {
    const [typed, setTyped] = useState("");
    const matches = !requireText || typed.trim() === String(requireText).trim();
    const submit = () => {
        if (matches && !busy) onConfirm();
    };

    return (
        <Dialog
            title={title}
            onClose={busy ? undefined : onCancel}
            footer={
                <>
                    <Button variant="secondary" onClick={onCancel} disabled={busy}>
                        {cancelLabel}
                    </Button>
                    <Button variant={danger ? "danger" : "primary"} onClick={submit} disabled={!matches} loading={busy}>
                        {confirmLabel}
                    </Button>
                </>
            }
        >
            {message && <div>{message}</div>}
            {error && <div className="ui-field__error" role="alert">{error}</div>}
            {requireText && (
                <FormField
                    label={`Type "${requireText}" to confirm`}
                    value={typed}
                    autoComplete="off"
                    onChange={(event) => setTyped(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key === "Enter") {
                            event.preventDefault();
                            submit();
                        }
                    }}
                />
            )}
        </Dialog>
    );
}

/**
 * Yes/no question. With `requireText`, the confirm button works only after that exact text is typed.
 * The typed text is cleared every time the dialog is closed.
 */
export default function ConfirmDialog({
    open = true,
    title = "Please confirm",
    message,
    confirmLabel = "Confirm",
    cancelLabel = "Cancel",
    danger = false,
    requireText = null,
    busy = false,
    error = "",
    onConfirm,
    onCancel,
}) {
    if (!open) return null;
    return (
        <ConfirmBody
            title={title}
            message={message}
            confirmLabel={confirmLabel}
            cancelLabel={cancelLabel}
            danger={danger}
            requireText={requireText}
            busy={busy}
            error={error}
            onConfirm={onConfirm}
            onCancel={onCancel}
        />
    );
}
