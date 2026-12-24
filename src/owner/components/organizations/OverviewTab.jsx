import { useState } from "react";
import toast from "react-hot-toast";
import Button from "../../../components/ui/Button";
import Dialog from "../../../components/ui/Dialog";
import FormField from "../../../components/ui/FormField";
import useConfirm from "../../../components/ui/useConfirm";
import { ErrorState, LoadingState } from "../../../components/ui/StateViews";
import LimitRequest from "./LimitRequest";
import { apiError, deleteOrganization, updateOrganization, updateQuota } from "../../../services/organizationService";

const QUOTAS = [
    { key: "maxStores", used: "usedStores", status: "storeQuotaStatus", label: "Stores" },
    { key: "maxMembers", used: "usedMembers", status: "memberQuotaStatus", label: "People" },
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

/** `asked`: the limits an organization requested, filled in for the owner to check. */
export function QuotaDialog({ organizationId, quota, asked, onClose, onSaved }) {
    const [confirm, confirmDialog] = useConfirm();
    const [values, setValues] = useState({ maxStores: asked?.maxStores ?? quota.maxStores ?? "", maxMembers: asked?.maxMembers ?? quota.maxMembers ?? "" });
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

function usageText(quota, used, max) {
    if (!quota) return "—";
    return `${quota[used]} of ${quota[max] ?? "not set"}`;
}

/**
 * mode "overview": status, usage summary, rename, activate/deactivate and (owner) permanent delete.
 * mode "limits": store and member limits with use, and Edit limits (owner).
 */
export default function OverviewTab({ organization, quota, access, onChanged, onDeleted, primaryAdmin, mode = "overview" }) {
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

    const remove = async () => {
        const yes = await confirm({
            title: `Delete ${organization.name} permanently?`,
            message: "This cannot be undone. The server refuses it while the organization still has active stores or people.",
            confirmLabel: "Delete organization",
            danger: true,
            requireText: organization.name,
        });
        if (!yes) return;
        try {
            await deleteOrganization(organization.id);
            toast.success("Organization deleted");
            onDeleted?.();
        } catch (requestError) {
            toast.error(apiError(requestError, "Unable to delete organization"));
        }
    };

    const saved = () => {
        setDialog(null);
        onChanged();
    };

    const quotaBlock = quota.loading ? (
        <LoadingState message="Loading limits…" />
    ) : quota.error ? (
        <ErrorState message={quota.error} onRetry={quota.reload} />
    ) : null;

    if (mode === "limits") {
        return (
            <div className="org-stack">
                <div className="org-bar">
                    <p className="org-muted">People counts everyone, also suspended. Stores count active stores.</p>
                    {access.canEditQuotas && quota.data && <Button onClick={() => setDialog("quota")}>Edit limits</Button>}
                </div>
                {quota.data && organization.isActive !== false && (
                    <LimitRequest organization={organization} quota={quota} access={access} onAnswer={(asked) => setDialog({ asked })} />
                )}
                {quotaBlock ||
                    (quota.data && (
                        <>
                            <div className="org-grid">
                                {QUOTAS.map(({ key, used, status, label }) => (
                                    <QuotaCard key={key} label={label} used={quota.data[used]} max={quota.data[key]} status={quota.data[status]} />
                                ))}
                            </div>
                            {quota.data.warning && <p className="org-note">{quota.data.warning}</p>}
                        </>
                    ))}
                {(dialog === "quota" || dialog?.asked) && (
                    <QuotaDialog organizationId={organization.id} quota={quota.data} asked={dialog.asked} onClose={() => setDialog(null)} onSaved={saved} />
                )}
                {confirmDialog}
            </div>
        );
    }

    const storeUsed = quota.data?.usedStores;
    const storeMax = quota.data?.maxStores;
    const storePct = storeMax > 0 ? Math.min(100, Math.round((storeUsed / storeMax) * 100)) : 0;
    const memberUsed = quota.data?.usedMembers;
    const memberMax = quota.data?.maxMembers;
    const memberPct = memberMax > 0 ? Math.min(100, Math.round((memberUsed / memberMax) * 100)) : 0;

    return (
        <div className="org-stack">
            {/* Compact Themed KPI Row */}
            <div className="org-kpi-row">
                <div className="org-stat org-stat--blue">
                    <span className="org-stat__label">Stores used</span>
                    <div className="org-stat__value-row">
                        <strong className="org-stat__value ui-num">{quotaBlock ? "…" : `${storeUsed ?? "—"} / ${storeMax ?? "—"}`}</strong>
                        {storeMax > 0 && <span className="org-stat__pill org-stat__pill--blue">{storePct}%</span>}
                    </div>
                </div>
                <div className="org-stat org-stat--green">
                    <span className="org-stat__label">People</span>
                    <div className="org-stat__value-row">
                        <strong className="org-stat__value ui-num">{quotaBlock ? "…" : `${memberUsed ?? "—"} / ${memberMax ?? "—"}`}</strong>
                        {memberMax > 0 && <span className="org-stat__pill org-stat__pill--green">{memberPct}%</span>}
                    </div>
                </div>
                <div className="org-stat org-stat--indigo">
                    <span className="org-stat__label">Organization Admin</span>
                    <div className="org-stat__value-row">
                        <strong className="org-stat__value org-stat__value--text">
                            {primaryAdmin === undefined ? "…" : primaryAdmin || "None yet"}
                        </strong>
                    </div>
                </div>
                <div className="org-stat org-stat--violet">
                    <span className="org-stat__label">Status</span>
                    <div className="org-stat__value-row">
                        <strong className="org-stat__value org-stat__value--text">{active ? "Active" : "Inactive"}</strong>
                        <span className={`org-stat__pill ${active ? "org-stat__pill--green" : "org-stat__pill--amber"}`}>
                            {active ? "Live" : "Paused"}
                        </span>
                    </div>
                </div>
            </div>

            {/* Balanced Capacity & Details Card */}
            <section className="ui-panel org-stack">
                <div className="org-bar">
                    <div>
                        <h2 className="org-section-title">Capacity &amp; details</h2>
                        <p className="org-muted">Live store and people usage for {organization.name}</p>
                    </div>
                    {access.canEditOrganization && (
                        <span className="org-actions">
                            <Button variant="secondary" onClick={() => setDialog("rename")}>Rename</Button>
                            <Button variant="secondary" onClick={toggleStatus} loading={busy}>
                                {active ? "Deactivate" : "Activate"}
                            </Button>
                        </span>
                    )}
                </div>

                <div className="org-overview-grid">
                    <div className="org-cap-card">
                        <div className="org-cap-card__top">
                            <span>Stores</span>
                            <strong className="ui-num">{quotaBlock ? "…" : usageText(quota.data, "usedStores", "maxStores")}</strong>
                        </div>
                        <div className="org-cap-bar" aria-hidden="true">
                            <span className="org-cap-bar__fill org-cap-bar__fill--blue" style={{ width: `${storePct}%` }} />
                        </div>
                        <span className="org-muted">{quota.data ? STATUS_TEXT[quota.data.storeQuotaStatus] || quota.data.storeQuotaStatus : "—"}</span>
                    </div>

                    <div className="org-cap-card">
                        <div className="org-cap-card__top">
                            <span>People</span>
                            <strong className="ui-num">{quotaBlock ? "…" : usageText(quota.data, "usedMembers", "maxMembers")}</strong>
                        </div>
                        <div className="org-cap-bar" aria-hidden="true">
                            <span className="org-cap-bar__fill org-cap-bar__fill--green" style={{ width: `${memberPct}%` }} />
                        </div>
                        <span className="org-muted">{quota.data ? STATUS_TEXT[quota.data.memberQuotaStatus] || quota.data.memberQuotaStatus : "—"}</span>
                    </div>
                </div>

                {quota.data?.storeQuotaStatus === "NOT_CONFIGURED" || quota.data?.memberQuotaStatus === "NOT_CONFIGURED" ? (
                    <p className="ui-note ui-note--attention">A limit is not set yet, so new stores or members cannot be added. {access.canEditQuotas ? "Set it under Limits." : "Ask the Platform Owner to set it."}</p>
                ) : null}
            </section>

            {access.canEditOrganization && (
                <section className="org-danger" aria-label="Danger zone">
                    <span className="org-danger__text">
                        <strong>Delete organization</strong>
                        Permanent. Only possible when it has no active stores or members. Deactivating is usually the better choice.
                    </span>
                    <Button variant="danger" onClick={remove}>Delete organization</Button>
                </section>
            )}

            {dialog === "rename" && <RenameDialog organization={organization} onClose={() => setDialog(null)} onSaved={saved} />}
            {confirmDialog}
        </div>
    );
}
