import { useState } from "react";
import toast from "react-hot-toast";
import Button from "../../../components/ui/Button";
import Dialog from "../../../components/ui/Dialog";
import FormField from "../../../components/ui/FormField";
import useConfirm from "../../../components/ui/useConfirm";
import { ErrorState, LoadingState } from "../../../components/ui/StateViews";
import { apiError, updateOrganization, updateQuota } from "../../../services/organizationService";

const QUOTAS = [
    { key: "maxStores", used: "usedStores", status: "storeQuotaStatus", label: "Stores" },
    { key: "maxMembers", used: "usedMembers", status: "memberQuotaStatus", label: "Members" },
];

const STATUS_TEXT = {
    NOT_CONFIGURED: "No limit set, so nothing new can be added",
    AVAILABLE: "Room available",
    FULL: "Limit reached",
    OVER_LIMIT: "Over the limit",
};

function QuotaCard({ label, used, max, status }) {
    const percent = max ? Math.min(100, Math.round((used / max) * 100)) : 0;
    return (
        <div className="org-card">
            <span className="org-card__label">{label}</span>
            <span className="org-card__value">
                {used} <small>of {max ?? "not set"}</small>
            </span>
            <span className="org-meter" aria-hidden="true">
                <span style={{ width: `${percent}%` }} />
            </span>
            <span className="org-muted">{STATUS_TEXT[status] || status}</span>
        </div>
    );
}

function QuotaDialog({ organizationId, quota, onClose, onSaved }) {
    const [confirm, confirmDialog] = useConfirm();
    const [values, setValues] = useState({ maxStores: quota.maxStores ?? "", maxMembers: quota.maxMembers ?? "" });
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    const save = async (event) => {
        event.preventDefault();
        const parsed = {};
        const below = [];
        for (const { key, used, label } of QUOTAS) {
            const raw = String(values[key]).trim();
            const number = raw === "" ? null : Number(raw);
            if (number !== null && !(Number.isInteger(number) && number >= 0)) {
                setError("Limits must be whole numbers of 0 or more.");
                return;
            }
            parsed[key] = number;
            if (number !== null && number < Number(quota[used])) below.push(`${label}: ${number} is below the current ${quota[used]}.`);
        }
        if (parsed.maxStores === null && parsed.maxMembers === null) {
            setError("Enter at least one limit.");
            return;
        }
        if (below.length) {
            const yes = await confirm({
                title: "Set a limit below current use?",
                message: `${below.join("\n")}\nNothing is removed, but nothing new can be added until use is below the limit.`,
                confirmLabel: "Apply limit",
            });
            if (!yes) return;
        }
        setBusy(true);
        setError("");
        try {
            await updateQuota(organizationId, { ...parsed, confirmBelowUsage: below.length > 0 });
            toast.success("Limits updated");
            onSaved();
        } catch (requestError) {
            setError(apiError(requestError, "Unable to update limits"));
            setBusy(false);
        }
    };

    return (
        <>
            <Dialog
                title="Edit limits"
                onClose={busy ? undefined : onClose}
                footer={
                    <>
                        <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
                        <Button type="submit" form="org-quota-form" loading={busy}>Save limits</Button>
                    </>
                }
            >
                <form id="org-quota-form" className="org-form" onSubmit={save} noValidate>
                    {QUOTAS.map(({ key, label }) => (
                        <FormField
                            key={key}
                            label={`Maximum ${label.toLowerCase()}`}
                            type="number"
                            min="0"
                            value={values[key]}
                            onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))}
                        />
                    ))}
                    {error && <p className="org-error" role="alert">{error}</p>}
                </form>
            </Dialog>
            {confirmDialog}
        </>
    );
}

function RenameDialog({ organization, onClose, onSaved }) {
    const [name, setName] = useState(organization.name || "");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    const save = async (event) => {
        event.preventDefault();
        if (name.trim().length < 2) {
            setError("Enter at least 2 characters.");
            return;
        }
        setBusy(true);
        try {
            await updateOrganization(organization.id, { name: name.trim() });
            toast.success("Organization updated");
            onSaved();
        } catch (requestError) {
            setError(apiError(requestError, "Unable to update organization"));
            setBusy(false);
        }
    };

    return (
        <Dialog
            title="Rename organization"
            onClose={busy ? undefined : onClose}
            footer={
                <>
                    <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
                    <Button type="submit" form="org-rename-form" loading={busy}>Save</Button>
                </>
            }
        >
            <form id="org-rename-form" onSubmit={save} noValidate>
                <FormField label="Name" value={name} maxLength={160} error={error} onChange={(e) => setName(e.target.value)} />
            </form>
        </Dialog>
    );
}

export default function OverviewTab({ organization, quota, access, onChanged }) {
    const [confirm, confirmDialog] = useConfirm();
    const [dialog, setDialog] = useState(null);
    const [busy, setBusy] = useState(false);
    const active = organization.isActive !== false;

    const toggleStatus = async () => {
        const yes = await confirm({
            title: `${active ? "Deactivate" : "Activate"} ${organization.name}?`,
            message: active ? "People in this organization may lose access until it is activated again." : undefined,
            confirmLabel: active ? "Deactivate" : "Activate",
            danger: active,
        });
        if (!yes) return;
        setBusy(true);
        try {
            await updateOrganization(organization.id, { name: organization.name, isActive: !active });
            toast.success(`Organization ${active ? "deactivated" : "activated"}`);
            onChanged();
        } catch (requestError) {
            toast.error(apiError(requestError, "Unable to change status"));
        } finally {
            setBusy(false);
        }
    };

    const saved = () => {
        setDialog(null);
        onChanged();
    };

    return (
        <div className="org-stack">
            {quota.loading ? (
                <LoadingState message="Loading limits…" />
            ) : quota.error ? (
                <ErrorState message={quota.error} onRetry={quota.reload} />
            ) : (
                quota.data && (
                    <>
                        <div className="org-grid">
                            {QUOTAS.map(({ key, used, status, label }) => (
                                <QuotaCard key={key} label={label} used={quota.data[used]} max={quota.data[key]} status={quota.data[status]} />
                            ))}
                        </div>
                        {quota.data.warning && <p className="org-note">{quota.data.warning}</p>}
                    </>
                )
            )}

            {(access.canEditOrganization || access.canEditQuotas) && (
                <div className="org-actions">
                    {access.canEditQuotas && quota.data && <Button onClick={() => setDialog("quota")}>Edit limits</Button>}
                    {access.canEditOrganization && (
                        <>
                            <Button variant="secondary" onClick={() => setDialog("rename")}>Rename</Button>
                            <Button variant={active ? "danger" : "secondary"} onClick={toggleStatus} loading={busy}>
                                {active ? "Deactivate" : "Activate"}
                            </Button>
                        </>
                    )}
                </div>
            )}

            {dialog === "quota" && (
                <QuotaDialog organizationId={organization.id} quota={quota.data} onClose={() => setDialog(null)} onSaved={saved} />
            )}
            {dialog === "rename" && <RenameDialog organization={organization} onClose={() => setDialog(null)} onSaved={saved} />}
            {confirmDialog}
        </div>
    );
}
