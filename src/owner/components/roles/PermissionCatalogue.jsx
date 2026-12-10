import { useState } from "react";
import toast from "react-hot-toast";
import api from "../../../services/api";
import Button from "../../../components/ui/Button";
import DataTable from "../../../components/ui/DataTable";
import Dialog from "../../../components/ui/Dialog";
import FilterBar from "../../../components/ui/FilterBar";
import FormField from "../../../components/ui/FormField";
import useConfirm from "../../../components/ui/useConfirm";
import useLoad from "../organizations/useLoad";
import StatusBadge from "../platformAdmins/StatusBadge";
import { SCOPE_LABELS } from "./roleLabels";

const EMPTY = { code: "", module: "", action: "", description: "", scope: "STORE", sensitive: false };
const loadCatalogue = async () => {
    const response = await api.get("/permissions");
    return Array.isArray(response.data) ? response.data : [];
};
const errorText = (error, fallback) => error?.response?.data?.message || fallback;

function PermissionDialog({ permission, onClose, onSaved }) {
    const editing = Boolean(permission);
    const [form, setForm] = useState(() => ({ ...EMPTY, ...(permission || {}) }));
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);
    const set = (key) => (event) => setForm((f) => ({ ...f, [key]: event.target.value }));

    const save = async (event) => {
        event.preventDefault();
        const required = editing ? ["module", "action", "description"] : ["code", "module", "action", "description"];
        if (required.some((key) => !String(form[key] || "").trim())) {
            setError("Fill in every field.");
            return;
        }
        setSaving(true);
        setError("");
        try {
            const text = { module: form.module.trim(), action: form.action.trim(), description: form.description.trim(), sensitive: Boolean(form.sensitive) };
            if (editing) {
                await api.put(`/permissions/${encodeURIComponent(permission.code)}`, text);
            } else {
                await api.post("/permissions", {
                    ...text,
                    code: form.code.trim().toUpperCase(),
                    module: text.module.toUpperCase(),
                    action: text.action.toUpperCase(),
                    scope: form.scope,
                });
            }
            toast.success(editing ? "Permission updated" : "Permission created");
            onSaved();
        } catch (requestError) {
            setError(errorText(requestError, "Unable to save permission."));
            setSaving(false);
        }
    };

    return (
        <Dialog
            title={editing ? `Edit ${permission.code}` : "Add permission"}
            onClose={saving ? undefined : onClose}
            footer={
                <>
                    <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
                    <Button type="submit" form="permission-form" loading={saving}>Save</Button>
                </>
            }
        >
            <form id="permission-form" className="ui-stack" onSubmit={save} noValidate>
                {!editing && <p className="ui-block__hint">A new code does nothing until the backend checks it</p>}
                <FormField label="Code" value={form.code} disabled={editing} placeholder="PURCHASE_ORDERS.APPROVE" onChange={set("code")} />
                <FormField label="Module" value={form.module} onChange={set("module")} />
                <FormField label="Action" value={form.action} onChange={set("action")} />
                <FormField label="Scope" as="select" value={form.scope} disabled={editing} onChange={set("scope")}>
                    {Object.entries(SCOPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </FormField>
                <FormField label="Description" value={form.description} onChange={set("description")} />
                <label className="ui-check">
                    <input type="checkbox" checked={Boolean(form.sensitive)} onChange={(e) => setForm((f) => ({ ...f, sensitive: e.target.checked }))} />
                    Sensitive permission
                </label>
                {error && <p className="ui-field__error" role="alert">{error}</p>}
            </form>
        </Dialog>
    );
}

/** Permission definitions. Everyone who may open it can read; only the Platform Owner can change. */
export default function PermissionCatalogue({ canEdit, onChanged }) {
    const [confirm, confirmDialog] = useConfirm();
    const [search, setSearch] = useState("");
    const [status, setStatus] = useState("ALL");
    const [dialog, setDialog] = useState(null); // { permission? }

    const { data = [], loading, error, reload } = useLoad(loadCatalogue, "Unable to load permissions");
    const isActive = (p) => Boolean(p.active ?? p.isActive);

    const query = search.trim().toLowerCase();
    const rows = data.filter(
        (p) =>
            (!query || [p.code, p.module, p.action, p.description].some((v) => v?.toLowerCase().includes(query))) &&
            (status === "ALL" || (status === "ACTIVE") === isActive(p))
    );

    const changed = () => {
        reload();
        onChanged();
    };

    const toggle = async (p) => {
        const action = isActive(p) ? "deactivate" : "activate";
        const yes = await confirm({
            title: `${isActive(p) ? "Deactivate" : "Activate"} ${p.code}?`,
            confirmLabel: isActive(p) ? "Deactivate" : "Activate",
            danger: isActive(p),
        });
        if (!yes) return;
        try {
            await api.put(`/permissions/${encodeURIComponent(p.code)}/${action}`);
            toast.success(`${p.code} ${action}d`);
            changed();
        } catch (requestError) {
            toast.error(errorText(requestError, "Unable to update permission status."));
        }
    };

    const columns = [
        { key: "code", header: "Permission", render: (p) => <><strong>{p.code}</strong><span className="ui-table__sub">{p.description}</span></> },
        { key: "scope", header: "Scope", render: (p) => SCOPE_LABELS[p.scope] || p.scope },
        { key: "status", header: "Status", render: (p) => <StatusBadge status={isActive(p) ? "ACTIVE" : "INACTIVE"} /> },
        canEdit && {
            key: "actions",
            header: "",
            align: "right",
            render: (p) => (
                <span className="ui-chips role-end">
                    <Button small variant="secondary" onClick={() => setDialog({ permission: p })}>Edit</Button>
                    <Button small variant="secondary" onClick={() => toggle(p)}>{isActive(p) ? "Deactivate" : "Activate"}</Button>
                </span>
            ),
        },
    ].filter(Boolean);

    return (
        <div className="ui-stack">
            <FilterBar
                search={{ value: search, onChange: setSearch, placeholder: "Search permissions" }}
                filters={[
                    {
                        key: "status",
                        label: "Status",
                        value: status,
                        onChange: setStatus,
                        options: [
                            { value: "ALL", label: "All statuses" },
                            { value: "ACTIVE", label: "Active" },
                            { value: "INACTIVE", label: "Inactive" },
                        ],
                    },
                ]}
                onReset={() => {
                    setSearch("");
                    setStatus("ALL");
                }}
                canReset={Boolean(search) || status !== "ALL"}
            />
            {canEdit && <div><Button onClick={() => setDialog({})}>Add permission</Button></div>}
            <DataTable label="Permissions" columns={columns} rows={rows} rowKey={(p) => p.code} loading={loading} error={error} onRetry={reload} emptyMessage="No permissions found" />
            {dialog && (
                <PermissionDialog
                    permission={dialog.permission}
                    onClose={() => setDialog(null)}
                    onSaved={() => {
                        setDialog(null);
                        changed();
                    }}
                />
            )}
            {confirmDialog}
        </div>
    );
}
