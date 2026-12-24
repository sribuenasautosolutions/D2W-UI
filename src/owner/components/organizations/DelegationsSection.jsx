import { formatDate } from "../../../utils/formatDate";
import { useCallback, useState } from "react";
import toast from "react-hot-toast";
import api from "../../../services/api";
import Button from "../../../components/ui/Button";
import DataTable from "../../../components/ui/DataTable";
import Dialog from "../../../components/ui/Dialog";
import FormField from "../../../components/ui/FormField";
import useConfirm from "../../../components/ui/useConfirm";
import { apiError, listMembers, listOrganizationStores } from "../../../services/organizationService";
import useLoad from "./useLoad";

/*
 * Admin Authority Grants of one organization (moved here from the old Organization Admin page).
 * Same endpoints and same authority list as before:
 *   GET  /access-control/organizations/{id}/admin-grants
 *   POST /access-control/organizations/{id}/admin-grants
 *   PUT  /access-control/organizations/{id}/admin-grants/{grantId}/revoke
 * The backend decides who may view, grant and revoke (self-grants, scope and store checks).
 */
// `retired`: the server refuses new ones (roles are given through Organization roles instead). The
// label stays so that older delegations can still be read and revoked.
const AUTHORITIES = [
    { value: "MEMBERS_MANAGE", label: "Manage members" },
    { value: "STORES_ACCESS_MANAGE", label: "Manage store access" },
    { value: "ROLES_MANAGE", label: "Manage roles", retired: true },
    { value: "ROLES_CREATE", label: "Create roles", retired: true },
    { value: "MEMBERS_VIEW", label: "View members" },
    { value: "DELEGATION_VIEW", label: "View extra admin access" },
    { value: "DELEGATION_CREATE", label: "Give extra admin access" },
    { value: "DELEGATION_REVOKE", label: "Remove extra admin access" },
];
const labelOf = (code) => AUTHORITIES.find((a) => a.value === code)?.label || code;
const EMPTY = { delegateUserId: "", authority: "", storeId: "", expiresAt: "" };

function GrantDialog({ organizationId, members, stores, onClose, onSaved }) {
    const [form, setForm] = useState(EMPTY);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    // Store access management is a store-level delegation; every other one is organization-level.
    const scope = form.authority === "STORES_ACCESS_MANAGE" ? "STORE" : "ORGANIZATION";
    const set = (key) => (event) => setForm((f) => ({ ...f, [key]: event.target.value }));

    const save = async (event) => {
        event.preventDefault();
        if (!form.delegateUserId || !form.authority) return setError("Choose a person and an authority.");
        if (scope === "STORE" && !form.storeId) return setError("Choose the store.");
        setBusy(true);
        setError("");
        try {
            await api.post(`/access-control/organizations/${organizationId}/admin-grants`, {
                delegateUserId: Number(form.delegateUserId),
                authority: form.authority,
                scope,
                storeId: scope === "STORE" ? Number(form.storeId) : null,
                expiresAt: form.expiresAt || null,
            });
            toast.success("Extra access added");
            onSaved();
        } catch (requestError) {
            setError(apiError(requestError, "Unable to add extra access"));
            setBusy(false);
        }
    };

    return (
        <Dialog
            title="Give extra admin access"
            onClose={busy ? undefined : onClose}
            footer={
                <>
                    <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
                    <Button type="submit" form="org-grant-form" loading={busy}>Give access</Button>
                </>
            }
        >
            <form id="org-grant-form" className="org-form" onSubmit={save} noValidate>
                <FormField label="Person" as="select" value={form.delegateUserId} onChange={set("delegateUserId")}>
                    <option value="">Choose a member</option>
                    {members.map((m) => (
                        <option key={m.userId} value={String(m.userId)}>{m.userName || `User #${m.userId}`}</option>
                    ))}
                </FormField>
                <FormField label="Permission" as="select" value={form.authority} onChange={set("authority")}>
                    <option value="">Choose a permission</option>
                    {AUTHORITIES.filter((a) => !a.retired).map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
                </FormField>
                {scope === "STORE" && (
                    <FormField label="Store" as="select" value={form.storeId} onChange={set("storeId")}>
                        <option value="">Choose a store</option>
                        {stores.map((s) => <option key={s.id} value={String(s.id)}>{s.storeName}</option>)}
                    </FormField>
                )}
                <FormField label="Ends on (optional)" type="date" value={form.expiresAt} onChange={set("expiresAt")} />
                {error && <p className="org-error" role="alert">{error}</p>}
            </form>
        </Dialog>
    );
}

export default function DelegationsSection({ organization }) {
    const [confirm, confirmDialog] = useConfirm();
    const [adding, setAdding] = useState(false);

    const load = useCallback(async () => {
        const [grants, members, stores] = await Promise.all([
            api.get(`/access-control/organizations/${organization.id}/admin-grants`).then((r) => (Array.isArray(r.data) ? r.data : [])),
            listMembers(organization.id).catch(() => []),
            listOrganizationStores(organization.id).catch(() => []),
        ]);
        return { grants, members: members.filter((m) => m.status === "ACTIVE"), stores };
    }, [organization.id]);
    const { data, loading, error, reload } = useLoad(load, "Unable to load delegations");
    const { grants = [], members = [], stores = [] } = data || {};

    const nameOf = (userId) => members.find((m) => String(m.userId) === String(userId))?.userName || `User #${userId}`;
    const storeOf = (storeId) => stores.find((s) => String(s.id) === String(storeId))?.storeName || `Store #${storeId}`;

    const revoke = async (grant) => {
        const yes = await confirm({
            title: `Revoke "${labelOf(grant.authority)}" from ${nameOf(grant.delegateId)}?`,
            confirmLabel: "Revoke",
            danger: true,
        });
        if (!yes) return;
        try {
            await api.put(`/access-control/organizations/${organization.id}/admin-grants/${grant.id}/revoke`);
            toast.success("Extra access removed");
            reload();
        } catch (requestError) {
            toast.error(apiError(requestError, "Unable to remove extra access"));
        }
    };

    const columns = [
        { key: "delegate", header: "Person", render: (g) => nameOf(g.delegateId) },
        { key: "authority", header: "Extra permission", render: (g) => labelOf(g.authority) },
        { key: "where", header: "Where", render: (g) => (g.storeId ? storeOf(g.storeId) : "Whole organization") },
        { key: "expires", header: "Ends", render: (g) => formatDate(g.expiresAt, "No end date") },
        {
            key: "status",
            header: "Status",
            render: (g) => <span className={`ui-badge ui-badge--${g.active ? "success" : "neutral"}`}>{g.active ? "Active" : "Revoked"}</span>,
        },
        {
            key: "actions",
            header: "",
            align: "right",
            render: (g) => g.active && <Button small variant="secondary" onClick={() => revoke(g)}>Revoke</Button>,
        },
    ];

    return (
        <section className="org-stack" aria-labelledby="org-delegations-title">
            <div className="org-bar">
                <span>
                    <h2 className="org-section-title" id="org-delegations-title">Extra admin access (old method)</h2>
                    <span className="org-muted">One-time admin powers given directly to a member. Use Organization roles above for normal setup.</span>
                </span>
                {organization.isActive !== false && (
                    <Button variant="secondary" onClick={() => setAdding(true)} disabled={loading || Boolean(error)}>
                        Give extra access
                    </Button>
                )}
            </div>
            <DataTable
                label={`Extra admin access in ${organization.name}`}
                columns={columns}
                rows={grants}
                loading={loading}
                error={error}
                onRetry={reload}
                emptyMessage="No extra access given yet."
            />
            {adding && (
                <GrantDialog
                    organizationId={organization.id}
                    members={members}
                    stores={stores}
                    onClose={() => setAdding(false)}
                    onSaved={() => {
                        setAdding(false);
                        reload();
                    }}
                />
            )}
            {confirmDialog}
        </section>
    );
}
