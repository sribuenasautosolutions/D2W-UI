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
import { words } from "./roleLabels";

const people = (n) => count(n, "person", "people");
// The message is at the top of a long form, so bring it into view.
const showError = (element) => element?.scrollIntoView({ block: "center" });

/**
 * Create a role, or edit `role`. The level and place are fixed by the page that opens the form.
 * onSave(payload): saves somewhere else than the roles, for example a shared store role.
 * nameLocked: the name stays as it is. note: shown above the form.
 * `permissions` is exactly what this person may put into a role here, so nothing else is shown.
 */
export default function RoleFormDrawer({ role, scope, organizationId = null, storeId = null, place, roles, permissions, onSave, nameLocked = false, note, onClose, onSaved }) {
    const editing = Boolean(role);
    const affected = editing ? role.assignedUserCount || 0 : 0;
    const [confirm, confirmDialog] = useConfirm();
    const [name, setName] = useState(role?.name || "");
    const offered = useMemo(() => new Set(permissions.map((p) => p.code)), [permissions]);
    // Codes the role holds but may no longer hold here: the server refuses them, so saving drops them.
    const dropped = useMemo(() => (role?.permissions || []).filter((code) => !offered.has(code)), [role, offered]);
    const [chosen, setChosen] = useState(() => new Set((role?.permissions || []).filter((code) => offered.has(code))));
    const [activeScopeTab, setActiveScopeTab] = useState("ORGANIZATION");
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);

    const isOrgMixed = scope === "ORGANIZATION"
        && permissions.some((p) => p.scope === "ORGANIZATION")
        && permissions.some((p) => p.scope === "STORE");
    const orgPerms = useMemo(() => permissions.filter((p) => p.scope === "ORGANIZATION"), [permissions]);
    const storePerms = useMemo(() => permissions.filter((p) => p.scope === "STORE"), [permissions]);
    const shown = isOrgMixed
        ? (activeScopeTab === "ORGANIZATION" ? orgPerms : storePerms)
        : permissions;
    const orgSelected = orgPerms.filter((p) => chosen.has(p.code)).length;
    const storeSelected = storePerms.filter((p) => chosen.has(p.code)).length;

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
            if (onSave) await onSave(payload);
            else if (editing) await api.put(`/access-control/roles/${role.id}`, payload);
            else await api.post("/access-control/roles", payload);
            toast.success(editing ? "Role updated" : "Role created");
            await onSaved();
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
                        <Button type="submit" form="role-form" loading={saving} disabled={!editing && chosen.size === 0}>{editing ? "Save changes" : "Create role"}</Button>
                    </>
                }
            >
                <form id="role-form" className="ui-stack" onSubmit={save} noValidate>
                    {error && <p ref={showError} className="ui-field__error" role="alert">{error}</p>}
                    {note && <p className="ui-note">{note}</p>}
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
                    <FormField label="Role name" value={name} maxLength={100} disabled={nameLocked} placeholder="For example, Counter staff" onChange={(e) => setName(e.target.value)} />
                    {!editing && roles.some((r) => r.id !== role?.id) && (
                        <FormField label="Copy permissions from" as="select" value="" onChange={(e) => copyFrom(e.target.value)}>
                            <option value="">Choose a role</option>
                            {roles.filter((r) => r.id !== role?.id).map((r) => (
                                <option key={r.id} value={String(r.id)}>{words(r.name)}</option>
                            ))}
                        </FormField>
                    )}
                    <div className="drawer-perms__bar">
                        {isOrgMixed && (
                            <div className="drawer-perms__tabs" role="tablist" aria-label="Permission scope">
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={activeScopeTab === "ORGANIZATION"}
                                    className={`drawer-perms__tab${activeScopeTab === "ORGANIZATION" ? " is-active" : ""}`}
                                    onClick={() => setActiveScopeTab("ORGANIZATION")}
                                >
                                    Organization
                                    <span className="drawer-perms__count">{orgSelected}/{orgPerms.length}</span>
                                </button>
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={activeScopeTab === "STORE"}
                                    className={`drawer-perms__tab${activeScopeTab === "STORE" ? " is-active" : ""}`}
                                    onClick={() => setActiveScopeTab("STORE")}
                                >
                                    Store
                                    <span className="drawer-perms__count">{storeSelected}/{storePerms.length}</span>
                                </button>
                            </div>
                        )}
                        <div className="ui-row">
                            <Button small variant="secondary" onClick={() => setPermissions(shown.map((p) => p.code), true)}>Select all</Button>
                            <Button small variant="secondary" onClick={() => setPermissions(shown.map((p) => p.code), false)}>Clear all</Button>
                        </div>
                    </div>
                    {shown.length ? (
                        <PermissionGrid
                            permissions={shown}
                            selected={[...chosen]}
                            onToggle={(code) => setPermissions([code], !chosen.has(code))}
                            onToggleModule={setPermissions}
                            showCodes={false}
                        />
                    ) : (
                        <p className="ui-block__hint">There is no permission you can give here</p>
                    )}
                </form>
            </SlideOverDrawer>
            {confirmDialog}
        </>
    );
}
