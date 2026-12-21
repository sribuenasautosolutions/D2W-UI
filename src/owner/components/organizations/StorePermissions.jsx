import { useCallback, useMemo, useState } from "react";
import toast from "react-hot-toast";
import Button from "../../../components/ui/Button";
import FormField from "../../../components/ui/FormField";
import { ErrorState, TableSkeleton } from "../../../components/ui/StateViews";
import useConfirm from "../../../components/ui/useConfirm";
import {
    apiError,
    listPermissionCatalogue,
    listStorePermissions,
    setStorePermission,
} from "../../../services/organizationService";
import { listStoreRoles } from "../../../services/peopleSetupService";
import PermissionGrid from "../roles/PermissionGrid";
import { permissionLabel, permissionsForScope, words } from "../roles/roleLabels";
import { count } from "../../../utils/count";
import useLoad from "./useLoad";
import "../roles/roles.css";

/**
 * What one store may use. A store role only works for permissions switched on here. The server
 * changes one permission per request, so a save can be partly done; what failed stays selected.
 */
export default function StorePermissions({ store }) {
    const load = useCallback(async () => {
        const [catalogue, rows, roles] = await Promise.all([
            listPermissionCatalogue(),
            listStorePermissions(store.id),
            // Only used to say which roles a change affects.
            listStoreRoles(store.id).catch(() => null),
        ]);
        return {
            permissions: permissionsForScope(catalogue, "STORE"),
            on: rows.filter((row) => row.delegated === true).map((row) => row.permissionCode),
            roles,
        };
    }, [store.id]);
    const { data, loading, error, reload } = useLoad(load, "Unable to load store permissions");

    const [saved, setSaved] = useState(() => new Map()); // changes the server confirmed since loading
    const [wanted, setWanted] = useState(() => new Map()); // code → on/off as chosen on screen
    const [search, setSearch] = useState("");
    const [saving, setSaving] = useState(false);
    const [problems, setProblems] = useState([]);
    const [confirm, confirmDialog] = useConfirm();

    const current = useMemo(() => {
        const set = new Set(data?.on || []);
        saved.forEach((on, code) => (on ? set.add(code) : set.delete(code)));
        return set;
    }, [data, saved]);

    if (loading) return <TableSkeleton />;
    if (error) return <ErrorState message={error} onRetry={reload} />;

    const permissions = data.permissions;
    const labels = new Map(permissions.map((p) => [p.code, permissionLabel(p)]));
    const chosen = permissions.map((p) => p.code).filter((code) => wanted.get(code) ?? current.has(code));
    const changes = [...wanted].filter(([code, on]) => on !== current.has(code));
    const query = search.trim().toLowerCase();
    const shown = query
        ? permissions.filter((p) => [permissionLabel(p), p.code, p.module].some((v) => v?.toLowerCase().includes(query)))
        : permissions;

    const set = (codes, on) =>
        setWanted((now) => {
            const next = new Map(now);
            codes.forEach((code) => next.set(code, on));
            return next;
        });

    const save = async () => {
        const off = changes.filter(([, on]) => !on).map(([code]) => code);
        if (off.length) {
            const affected = data.roles?.filter((role) => role.permissions?.some((code) => off.includes(code)));
            const yes = await confirm({
                title: `Switch off ${count(off.length, "permission")}?`,
                message: (
                    <div className="ui-stack">
                        <p>{off.map((code) => labels.get(code)).join(", ")}</p>
                        {!affected ? (
                            <p>The roles of this store could not be checked. Any role that uses these loses them at once.</p>
                        ) : affected.length ? (
                            <>
                                <p>These roles lose them as soon as you save:</p>
                                <ul className="ui-rows">
                                    {affected.map((role) => (
                                        <li key={role.id}>
                                            <span className="ui-row__grow">{words(role.name)}</span>
                                            <span className="role-muted">{count(role.assignedUserCount || 0, "person", "people")}</span>
                                        </li>
                                    ))}
                                </ul>
                            </>
                        ) : (
                            <p>No active role in this store uses them.</p>
                        )}
                    </div>
                ),
                confirmLabel: "Save changes",
                danger: true,
            });
            if (!yes) return;
        }

        setSaving(true);
        setProblems([]);
        const failed = [];
        let done = 0;
        for (const [code, on] of changes) {
            try {
                await setStorePermission(store.id, code, on);
                done += 1;
                setSaved((now) => new Map(now).set(code, on));
            } catch (e) {
                failed.push(`${labels.get(code)}: ${apiError(e, "not saved")}`);
            }
        }
        setSaving(false);
        setProblems(failed);
        if (done) toast.success(`${count(done, "change")} saved.`);
    };

    return (
        <div className="ui-stack">
            <p className="org-muted">
                What {store.storeName} may use. A role in this store can only use what is switched on here.
            </p>
            {problems.length > 0 && (
                <div className="ui-note ui-note--attention" role="alert">
                    <p>{count(problems.length, "change was", "changes were")} not saved. Anything else you changed is saved.</p>
                    <ul>{problems.map((text) => <li key={text}>{text}</li>)}</ul>
                </div>
            )}
            <FormField label="Find a permission" value={search} onChange={(e) => setSearch(e.target.value)} />
            {shown.length ? (
                <PermissionGrid
                    permissions={shown}
                    selected={chosen}
                    onToggle={saving ? undefined : (code) => set([code], !chosen.includes(code))}
                    onToggleModule={saving ? undefined : set}
                    expandAll={Boolean(query)}
                />
            ) : (
                <p className="org-muted">No permission matches your search</p>
            )}
            <div className="org-bar">
                <span className="org-muted" role="status">
                    {chosen.length} of {permissions.length} switched on
                    {changes.length > 0 && ` · ${count(changes.length, "unsaved change")}`}
                </span>
                <span className="org-actions">
                    <Button variant="secondary" disabled={!changes.length || saving} onClick={() => setWanted(new Map())}>Undo changes</Button>
                    <Button disabled={!changes.length} loading={saving} loadingText="Saving…" onClick={save}>Save changes</Button>
                </span>
            </div>
            {confirmDialog}
        </div>
    );
}
