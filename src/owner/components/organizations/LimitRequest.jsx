import { useCallback, useState } from "react";
import toast from "react-hot-toast";
import Button from "../../../components/ui/Button";
import Dialog from "../../../components/ui/Dialog";
import FormField from "../../../components/ui/FormField";
import useConfirm from "../../../components/ui/useConfirm";
import { apiError, declineLimitRequest, getLimitRequest, requestLimit } from "../../../services/organizationService";
import { formatDate } from "../../../utils/formatDate";
import { limitsText } from "./limitsText";
import useLoad from "./useLoad";

function RequestDialog({ organization, quota, onClose, onSent }) {
    const [values, setValues] = useState({ maxStores: "", maxMembers: "", note: "" });
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const set = (key) => (event) => setValues((old) => ({ ...old, [key]: event.target.value }));

    const send = async (event) => {
        event.preventDefault();
        const body = { note: values.note.trim() || null };
        for (const key of ["maxStores", "maxMembers"]) {
            const raw = values[key].trim();
            const number = raw === "" ? null : Number(raw);
            if (number !== null && !(Number.isInteger(number) && number > (quota[key] ?? 0))) {
                setError(`Enter a whole number above ${quota[key] ?? 0} for ${key === "maxStores" ? "stores" : "people"}.`);
                return;
            }
            body[key] = number;
        }
        if (body.maxStores === null && body.maxMembers === null) {
            setError("Enter the number of stores or people you need.");
            return;
        }
        setBusy(true);
        setError("");
        try {
            await requestLimit(organization.id, body);
            toast.success("Request sent to the Platform Owner");
            onSent();
        } catch (failure) {
            setError(apiError(failure, "Unable to send the request"));
            setBusy(false);
        }
    };

    return (
        <Dialog
            title="Request limit"
            onClose={busy ? undefined : onClose}
            footer={
                <>
                    <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
                    <Button type="submit" form="limit-request-form" loading={busy}>Send request</Button>
                </>
            }
        >
            <form id="limit-request-form" className="org-form" onSubmit={send} noValidate>
                <FormField label={`Stores needed in total (now ${quota.maxStores ?? "not set"})`} type="number" min="1" value={values.maxStores} onChange={set("maxStores")} />
                <FormField label={`People needed in total (now ${quota.maxMembers ?? "not set"})`} type="number" min="1" value={values.maxMembers} onChange={set("maxMembers")} />
                <FormField label="Note (optional)" as="textarea" rows={2} maxLength={500} value={values.note} onChange={set("note")} />
                {error && <p className="org-error" role="alert">{error}</p>}
            </form>
        </Dialog>
    );
}

/**
 * The organization's request for higher limits. People there send one and see that it waits; the Platform Owner
 * sees it and answers: onAnswer(asked) opens the limits filled in, and saving them closes the request.
 */
export default function LimitRequest({ organization, quota, access, onAnswer }) {
    const [asking, setAsking] = useState(false);
    const [confirm, confirmDialog] = useConfirm();
    const allowed = access.canEditQuotas || access.canRequestLimit;
    const limits = quota.data;
    // Read again whenever the limits were read again: changing them answers the request.
    const load = useCallback(() => (allowed && limits ? getLimitRequest(organization.id) : Promise.resolve(null)), [allowed, organization.id, limits]);
    const { data: waiting, loading, error, reload } = useLoad(load, "Unable to load the limit request");

    if (!allowed || !limits || loading) return null;
    if (error) return <span className="org-error">{error}</span>;

    const decline = async () => {
        const yes = await confirm({ title: "Decline this request?", message: `${organization.name} keeps its current limits.`, confirmLabel: "Decline" });
        if (!yes) return;
        try {
            await declineLimitRequest(organization.id);
            toast.success("Request declined");
        } catch (failure) {
            toast.error(apiError(failure, "Unable to decline the request"));
        }
        reload();
    };

    if (access.canEditQuotas) {
        if (!waiting || !onAnswer) return null;
        return (
            <div className="org-note org-bar">
                <span>
                    {waiting.requestedBy || "Someone"} asked for {limitsText(waiting)} on {formatDate(waiting.requestedAt)}.
                    {waiting.note && <> “{waiting.note}”</>}
                </span>
                <span className="org-actions">
                    <Button small variant="secondary" onClick={decline}>Decline</Button>
                    <Button small onClick={() => onAnswer(waiting)}>Review limits</Button>
                </span>
                {confirmDialog}
            </div>
        );
    }

    if (waiting) return <span className="org-muted">You asked for {limitsText(waiting)} on {formatDate(waiting.requestedAt)}. Waiting for the Platform Owner.</span>;
    return (
        <>
            <span><Button small variant="secondary" onClick={() => setAsking(true)}>Request limit</Button></span>
            {asking && (
                <RequestDialog
                    organization={organization}
                    quota={limits}
                    onClose={() => setAsking(false)}
                    onSent={() => {
                        setAsking(false);
                        reload();
                    }}
                />
            )}
        </>
    );
}
