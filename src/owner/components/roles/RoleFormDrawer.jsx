import { useMemo, useState } from "react";
import toast from "react-hot-toast";
import api from "../../../services/api";
import { apiError } from "../../../services/organizationService";
import Button from "../../../components/ui/Button";
import FormField from "../../../components/ui/FormField";
import SlideOverDrawer from "../../../components/ui/SlideOverDrawer";
import useConfirm from "../../../components/ui/useConfirm";
import { count } from "../../../utils/count";
import PermissionGrid from "./PermissionGrid";
import { permissionLabel, words } from "./roleLabels";

const people = (n) => count(n, "person", "people");

/**
 * Create a role, or edit `role`. The level and place are fixed by the page that opens the form.
 * `permissions` is exactly what this person may put into a role here, so nothing else is shown.
 */
export default function RoleFormDrawer({ role, scope, organizationId = null, storeId = null, place, roles, permissions, onClose, onSaved }) {
    const editing = Boolean(role);
    const affected = editing ? role.assignedUserCount || 0 : 0;
    const [confirm, confirmDialog] = useConfirm();
    const [name, setName] = useState(role?.name || "");
    const offered = useMemo(() => new Set(permissions.map((p) => p.code)), [permissions]);
    // Codes the role holds but may no longer hold here: the server refuses them, so saving drops them.
    const dropped = useMemo(() => (role?.permissions || []).filter((code) => !offered.has(code)), [role, offered]);
    const [chosen, setChosen] = useState(() => new Set((role?.permissions || []).filter((code) => offered.has(code))));
    const [search, setSearch] = useState("");
    const [showCodes, setShowCodes] = useState(false);
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);

    const query = search.trim().toLowerCase();
    const shown = query
        ? permissions.filter((p) => [permissionLabel(p), p.code, p.module, p.description].some((v) => v?.toLowerCase().includes(query)))
        : permissions;

    const setPermissions = (codes, on) =>
        setChosen((current) => {
            const next = new Set(current);
            codes.forEach((code) => (on ? next.add(code) : next.delete(code)));
            return next;
        });

    const copyFrom = (id) => {
        const source = roles.find((r) => String(r.id) === id);
        if (!source) return;
        const usable = (source.permissions || []).filter((code) => offered.has(code));
        setChosen(new Set(usable));
        toast.success(`Copied ${usable.length} of ${count(source.permissions?.length || 0, "permission")}`);
    };

    const save = async (event) => {
        event.preventDefault();
        setError("");
        if (!name.trim()) return setError("Enter a role name.");

        const before = new Set(role?.permissions || []);
        const added = [...chosen].filter((code) => !before.has(code)).length;
        const removed = [...before].filter((code) => !chosen.has(code)).length;
        if (affected > 0 && (added || removed)) {
            const yes = await confirm({
                title: `Change this role for ${people(affected)}?`,
                message: [
                    added && `${count(added, "permission")} added.`,
                    removed && `${count(removed, "permission")} removed.`,
                    "Their access changes as soon as you save.",
                ].filter(Boolean).join(" "),
                confirmLabel: "Save changes",
            });
            if (!yes) return undefined;
        }

        const payload = {
            name: name.trim(),
            scope,
            organizationId: scope === "ORGANIZATION" ? Number(organizationId) : null,
            storeId: scope === "STORE" ? Number(storeId) : null,
            permissions: [...chosen],
            // Optimistic locking: an update must carry the version this drawer was opened with.
            ...(editing ? { version: role.version } : {}),
        };

        setSaving(true);
        try {
            if (editing) await api.put(`/access-control/roles/${role.id}`, payload);
            else await api.post("/access-control/roles", payload);
            toast.success(editing ? "Role updated" : "Role created");
            onSaved();
        } catch (requestError) {
            setError(apiError(requestError, "Unable to save this role."));
            setSaving(false);
        }
        return undefined;
    };

    return (
        <>
            <SlideOverDrawer
                title={editing ? `Edit ${words(role.name)}` : "Create role"}
                subtitle={place}
                onClose={saving ? undefined : onClose}
                footer={
                    <>
                        <span className="ui-row__grow role-muted">{chosen.size} / {permissions.length} permissions</span>
                        <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
                        <Button type="submit" form="role-form" loading={saving}>{editing ? "Save changes" : "Create role"}</Button>
                    </>
                }
            >
                <form id="role-form" className="ui-stack" onSubmit={save} noValidate>
                    {error && <p className="ui-field__error" role="alert">{error}</p>}
                    {affected > 0 && (
                        <p className="ui-note ui-note--attention">
                            {people(affected)} {affected === 1 ? "has" : "have"} this role. Changes apply to them as soon as you save.
                        </p>
                    )}
                    {dropped.length > 0 && (
                        <p className="ui-note">
                            {count(dropped.length, "permission")} in this role can no longer be used here and will be removed when you save: {dropped.map(words).join(", ")}.
                        </p>
                    )}
                    <FormField label="Role name" value={name} maxLength={100} placeholder="For example, Counter staff" onChange={(e) => setName(e.target.value)} />
                    <div className="ui-inline-form">
                        <FormField label="Find a permission" value={search} onChange={(e) => setSearch(e.target.value)} />
                        {roles.some((r) => r.id !== role?.id) && (
                            <FormField label="Copy permissions from" as="select" value="" onChange={(e) => copyFrom(e.target.value)}>
                                <option value="">Choose a role</option>
                                {roles.filter((r) => r.id !== role?.id).map((r) => (
                                    <option key={r.id} value={String(r.id)}>{words(r.name)}</option>
                                ))}
                            </FormField>
                        )}
                    </div>
                    <div className="ui-row">
                        <label className="ui-check ui-row__grow">
                            <input type="checkbox" checked={showCodes} onChange={(e) => setShowCodes(e.target.checked)} />
                            Technical details
                        </label>
                        {!query && (
                            <>
                                <Button small variant="secondary" onClick={() => setPermissions(permissions.map((p) => p.code), true)}>Select all</Button>
                                <Button small variant="secondary" onClick={() => setChosen(new Set())}>Clear all</Button>
                            </>
                        )}
                    </div>
                    {shown.length ? (
                        <PermissionGrid
                            permissions={shown}
                            selected={[...chosen]}
                            onToggle={(code) => setPermissions([code], !chosen.has(code))}
                            onToggleModule={setPermissions}
                            showCodes={showCodes}
                            expandAll={Boolean(query)}
                        />
                    ) : (
                        <p className="ui-block__hint">{query ? "No permission matches your search" : "There is no permission you can give here"}</p>
                    )}
                </form>
            </SlideOverDrawer>
            {confirmDialog}
        </>
    );
}
