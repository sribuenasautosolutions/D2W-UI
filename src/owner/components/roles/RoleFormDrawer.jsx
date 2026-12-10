import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import api from "../../../services/api";
import Button from "../../../components/ui/Button";
import FormField from "../../../components/ui/FormField";
import SlideOverDrawer from "../../../components/ui/SlideOverDrawer";
import useConfirm from "../../../components/ui/useConfirm";
import { TableSkeleton } from "../../../components/ui/StateViews";
import PermissionGrid from "./PermissionGrid";
import { SCOPE_LABELS, words } from "./roleLabels";

const errorText = (error, fallback) => {
    const data = error?.response?.data;
    if (typeof data === "string" && data.trim()) return data;
    return data?.message || data?.errors?.[0] || fallback;
};

function initialForm({ role, isPlatformOwner, stores, organizations, activeStoreId, storeOnly }) {
    if (role) {
        return {
            name: role.name || "",
            scope: role.scope,
            organizationId: role.organizationId ? String(role.organizationId) : "",
            storeId: role.storeId ? String(role.storeId) : "",
            permissions: role.permissions || [],
        };
    }
    let storeId = "";
    if (!isPlatformOwner || storeOnly) {
        if (stores.length === 1) storeId = String(stores[0].id);
        else if (stores.some((s) => String(s.id) === String(activeStoreId))) storeId = String(activeStoreId);
    }
    return {
        name: "",
        scope: isPlatformOwner && !storeOnly ? "SYSTEM" : "STORE",
        organizationId: organizations.length === 1 ? String(organizations[0].id) : "",
        storeId,
        permissions: [],
    };
}

/** Create a role, or edit `role`. A store role may only hold the permissions delegated to that store. */
export default function RoleFormDrawer({
    role,
    roles,
    permissions,
    stores,
    organizations,
    isPlatformOwner,
    activeStoreId,
    storeLoadError,
    storeOnly = false,
    onClose,
    onSaved,
}) {
    const editing = Boolean(role);
    const [confirm, confirmDialog] = useConfirm();
    const [form, setForm] = useState(() => initialForm({ role, isPlatformOwner, stores, organizations, activeStoreId, storeOnly }));
    const [delegated, setDelegated] = useState({ storeId: "", permissions: [], error: "" });
    const [search, setSearch] = useState("");
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);

    const needsStore = form.scope === "STORE";
    const storeId = needsStore ? form.storeId : "";

    useEffect(() => {
        if (!storeId) return undefined;
        let live = true;
        api.get(`/access-control/stores/${storeId}/delegated-permissions`).then(
            (response) => {
                const list = Array.isArray(response.data) ? response.data : [];
                if (live) setDelegated({ storeId, permissions: list.filter((p) => p && (p.active ?? p.isActive) !== false), error: "" });
            },
            (requestError) => {
                if (live) setDelegated({ storeId, permissions: [], error: errorText(requestError, "Unable to load store permissions.") });
            }
        );
        return () => {
            live = false;
        };
    }, [storeId]);

    const loadingDelegated = needsStore && storeId !== "" && delegated.storeId !== storeId;

    const available = useMemo(() => {
        if (form.scope === "STORE") return storeId && delegated.storeId === storeId ? delegated.permissions : [];
        if (form.scope === "ORGANIZATION") return permissions.filter((p) => p.scope !== "SYSTEM");
        return permissions;
    }, [form.scope, storeId, delegated, permissions]);

    const query = search.trim().toLowerCase();
    const shown = query
        ? available.filter((p) => [p.code, p.module, p.description].some((v) => v?.toLowerCase().includes(query)))
        : available;
    const availableCodes = new Set(available.map((p) => p.code));
    const unavailable = loadingDelegated ? 0 : form.permissions.filter((code) => !availableCodes.has(code)).length;

    // Changing where the role lives starts the selection again: other permissions may apply there.
    const move = (changes) => setForm((f) => ({ ...f, ...changes, permissions: [] }));

    const setPermissions = (codes, on) =>
        setForm((f) => {
            const next = new Set(f.permissions);
            codes.forEach((code) => (on ? next.add(code) : next.delete(code)));
            return { ...f, permissions: [...next] };
        });

    const copyFrom = (id) => {
        const source = roles.find((r) => String(r.id) === id);
        if (!source) return;
        const usable = (source.permissions || []).filter((code) => availableCodes.has(code));
        setForm((f) => ({ ...f, permissions: usable }));
        toast.success(`Copied ${usable.length} of ${source.permissions?.length || 0} permissions`);
    };

    const save = async (event) => {
        event.preventDefault();
        setError("");
        if (!form.name.trim()) return setError("Enter a role name.");
        if (form.scope === "ORGANIZATION" && !form.organizationId) return setError("Select an organization for this role.");
        if (needsStore && !form.storeId) return setError("Select a store for this role.");
        if (needsStore && !isPlatformOwner && !stores.some((s) => String(s.id) === String(form.storeId))) {
            return setError("Select an authorized store for this role.");
        }

        if (editing && (role.assignedUserCount || 0) > 0) {
            const before = new Set(role.permissions || []);
            const changed = before.size !== form.permissions.length || form.permissions.some((c) => !before.has(c));
            if (changed) {
                const yes = await confirm({
                    title: "Change a role people are using?",
                    message: `This role is assigned to ${role.assignedUserCount} user(s). Their permissions change as soon as you save.`,
                    confirmLabel: "Save changes",
                });
                if (!yes) return undefined;
            }
        }

        const payload = {
            name: form.name.trim(),
            scope: form.scope,
            organizationId: form.scope === "ORGANIZATION" ? Number(form.organizationId) : null,
            storeId: needsStore ? Number(form.storeId) : null,
            permissions: form.permissions,
        };

        setSaving(true);
        try {
            if (editing) await api.put(`/access-control/roles/${role.id}`, payload);
            else await api.post("/access-control/roles", payload);
            toast.success(editing ? "Role updated" : "Role created");
            onSaved();
        } catch (requestError) {
            setError(errorText(requestError, "Unable to save this role."));
            setSaving(false);
        }
        return undefined;
    };

    return (
        <>
            <SlideOverDrawer
                title={editing ? "Edit role" : "Create role"}
                subtitle={`${form.permissions.length} permission(s) selected`}
                onClose={saving ? undefined : onClose}
                footer={
                    <>
                        <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
                        <Button type="submit" form="role-form" loading={saving}>{editing ? "Save changes" : "Create role"}</Button>
                    </>
                }
            >
                <form id="role-form" className="ui-stack" onSubmit={save} noValidate>
                    {error && <p className="ui-field__error" role="alert">{error}</p>}
                    <FormField label="Role name" value={form.name} maxLength={100} placeholder="For example, Counter staff" onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
                    <div className="ui-inline-form">
                        {!storeOnly && (
                            <FormField
                                label="Scope"
                                as="select"
                                value={form.scope}
                                disabled={editing || (!isPlatformOwner && organizations.length === 0)}
                                onChange={(e) => {
                                    const scope = e.target.value;
                                    move({
                                        scope,
                                        organizationId: scope === "ORGANIZATION" && organizations.length === 1 ? String(organizations[0].id) : "",
                                        storeId: scope === "STORE" && !isPlatformOwner && stores.length === 1 ? String(stores[0].id) : "",
                                    });
                                }}
                            >
                                {isPlatformOwner && <option value="SYSTEM">{SCOPE_LABELS.SYSTEM}</option>}
                                {(isPlatformOwner || organizations.length > 0) && <option value="ORGANIZATION">{SCOPE_LABELS.ORGANIZATION}</option>}
                                <option value="STORE">{SCOPE_LABELS.STORE}</option>
                            </FormField>
                        )}
                        {form.scope === "ORGANIZATION" && (
                            <FormField
                                label="Organization"
                                as="select"
                                value={form.organizationId}
                                disabled={editing || (!isPlatformOwner && organizations.length <= 1)}
                                onChange={(e) => move({ organizationId: e.target.value })}
                            >
                                <option value="">Select organization</option>
                                {organizations.map((o) => <option key={o.id} value={String(o.id)}>{o.name || `Organization #${o.id}`}</option>)}
                            </FormField>
                        )}
                        {needsStore && (
                            <FormField
                                label="Store"
                                as="select"
                                value={form.storeId}
                                error={storeLoadError}
                                disabled={editing || (!isPlatformOwner && stores.length <= 1)}
                                onChange={(e) => move({ storeId: e.target.value })}
                            >
                                <option value="">Select store</option>
                                {stores.map((s) => <option key={s.id} value={String(s.id)}>{s.storeName || `Store #${s.id}`}</option>)}
                            </FormField>
                        )}
                    </div>

                    {needsStore && !storeId ? (
                        <p className="ui-block__hint">Select a store to see the permissions it allows</p>
                    ) : loadingDelegated ? (
                        <TableSkeleton rows={4} />
                    ) : (
                        <>
                            {delegated.error && needsStore && <p className="ui-field__error" role="alert">{delegated.error}</p>}
                            <div className="ui-inline-form">
                                <FormField label="Find a permission" value={search} onChange={(e) => setSearch(e.target.value)} />
                                <FormField label="Copy permissions from" as="select" value="" onChange={(e) => copyFrom(e.target.value)}>
                                    <option value="">Choose a role</option>
                                    {roles.map((r) => (
                                        <option key={r.id} value={String(r.id)}>
                                            {words(r.name)} ({SCOPE_LABELS[r.scope] || r.scope}, {r.permissions?.length || 0})
                                        </option>
                                    ))}
                                </FormField>
                            </div>
                            {unavailable > 0 && (
                                <p className="ui-block__hint">
                                    {unavailable} selected permission(s) are not offered here.{" "}
                                    <button type="button" className="role-link" onClick={() => setForm((f) => ({ ...f, permissions: f.permissions.filter((c) => availableCodes.has(c)) }))}>
                                        Remove them
                                    </button>
                                </p>
                            )}
                            {shown.length ? (
                                <>
                                    <div className="ui-row">
                                        <span className="ui-row__grow role-muted">
                                            {query ? `${shown.length} found` : `${shown.length} permissions`}
                                        </span>
                                        <Button small variant="secondary" onClick={() => setPermissions(shown.map((p) => p.code), true)}>
                                            {query ? "Select all found" : "Select all"}
                                        </Button>
                                        <Button small variant="secondary" onClick={() => setPermissions(shown.map((p) => p.code), false)}>
                                            {query ? "Clear found" : "Clear all"}
                                        </Button>
                                    </div>
                                    <PermissionGrid
                                        permissions={shown}
                                        selected={form.permissions}
                                        onToggle={(code) => setPermissions([code], !form.permissions.includes(code))}
                                        onToggleModule={setPermissions}
                                    />
                                </>
                            ) : (
                                <p className="ui-block__hint">No permissions to show</p>
                            )}
                        </>
                    )}
                </form>
            </SlideOverDrawer>
            {confirmDialog}
        </>
    );
}
