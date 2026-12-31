import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import Button from "../../../components/ui/Button";
import Dialog from "../../../components/ui/Dialog";
import useConfirm from "../../../components/ui/useConfirm";
import { EmptyState, ErrorState, TableSkeleton } from "../../../components/ui/StateViews";
import { apiError, listOrganizationStores, listPermissionCatalogue } from "../../../services/organizationService";
import {
    addStoreRoleTemplateToStores,
    createStoreRoleTemplate,
    listStoreRoleTemplates,
    setStoreRoleTemplateActive,
    updateStoreRoleTemplate,
} from "../../../services/storeRoleTemplateService";
import { count } from "../../../utils/count";
import PermissionGrid from "../roles/PermissionGrid";
import RoleFormDrawer from "../roles/RoleFormDrawer";
import { permissionsForScope, words } from "../roles/roleLabels";
import { newStoreHint, storesWithoutTemplate } from "../roles/roleRules";
import useLoad from "./useLoad";
import "../roles/roles.css";

/** Choose stores, then show what happened in each one. */
function AddToStoresDialog({ organization, template, stores, onClose, onChanged }) {
    const choices = storesWithoutTemplate(stores, template);
    const [chosen, setChosen] = useState(() => new Set());
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState("");
    const [result, setResult] = useState(null);

    const toggle = (id) =>
        setChosen((current) => {
            const next = new Set(current);
            if (!next.delete(id)) next.add(id);
            return next;
        });

    const save = async () => {
        setBusy(true);
        setProblem("");
        try {
            setResult(await addStoreRoleTemplateToStores(organization.id, template.id, [...chosen]));
            onChanged();
        } catch (error) {
            setProblem(apiError(error, "The role was not added to any store"));
        } finally {
            setBusy(false);
        }
    };

    return (
        <Dialog
            title={`Add ${template.name} to stores`}
            onClose={busy ? undefined : onClose}
            footer={
                result || !choices.length ? (
                    <Button variant="secondary" onClick={onClose}>Close</Button>
                ) : (
                    <>
                        <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
                        <Button onClick={save} loading={busy} disabled={!chosen.size}>{chosen.size ? `Add to ${count(chosen.size, "store")}` : "Add"}</Button>
                    </>
                )
            }
        >
            {result ? (
                <div className="org-stack" role="status">
                    {result.added.length > 0 && (
                        <div>
                            <strong>Added</strong>
                            <ul className="org-list">
                                {result.added.map((s) => (
                                    <li key={s.storeId}>
                                        <span>
                                            {s.storeName}
                                            {s.leftOut.length > 0 && (
                                                <span className="org-muted" style={{ display: "block" }}>
                                                    Left out, because they are turned off for this store: {s.leftOut.map(words).join(", ")}
                                                </span>
                                            )}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                    {result.skipped.length > 0 && (
                        <div>
                            <strong>Not added</strong>
                            <ul className="org-list">
                                {result.skipped.map((s) => (
                                    <li key={s.storeId}>
                                        <span>
                                            {s.storeName}
                                            <span className="org-muted" style={{ display: "block" }}>{s.reason}</span>
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                    {result.added.length > 0 && <p className="org-muted">Nobody has this role yet. Give it to a person under People.</p>}
                </div>
            ) : choices.length ? (
                <>
                    <p className="org-muted">Each store gets its own copy. Changing one store never changes another.</p>
                    <ul className="org-list">
                        {choices.map((s) => (
                            <li key={s.id}>
                                <label className="org-actions">
                                    <input type="checkbox" checked={chosen.has(s.id)} disabled={busy} onChange={() => toggle(s.id)} />
                                    {s.storeName}
                                </label>
                            </li>
                        ))}
                    </ul>
                    {choices.length > 1 && chosen.size < choices.length && (
                        <Button small variant="secondary" disabled={busy} onClick={() => setChosen(new Set(choices.map((s) => s.id)))}>Select all</Button>
                    )}
                    {problem && <p className="org-error" role="alert">{problem}</p>}
                </>
            ) : (
                <p className="org-muted">{stores.length ? "Every active store already has this role." : "This organization has no active store yet."}</p>
            )}
        </Dialog>
    );
}

/**
 * Shared store roles: a name and starting permissions, reused in many stores. They give nobody access.
 * Each store works with its own copy, which is changed under Stores and given to people under People.
 */
export default function StoreRoleTemplatesTab({ organization }) {
    const [confirm, confirmDialog] = useConfirm();
    const [selectedId, setSelectedId] = useState(null);
    const [form, setForm] = useState(null); // { template? }
    const [adding, setAdding] = useState(null);
    const [busy, setBusy] = useState(false);
    const canChange = organization.isActive !== false;

    const load = useCallback(async () => {
        const [templates, catalogue, stores] = await Promise.all([
            listStoreRoleTemplates(organization.id),
            listPermissionCatalogue(),
            listOrganizationStores(organization.id),
        ]);
        return { templates, permissions: permissionsForScope(catalogue, "STORE"), stores: stores.filter((s) => s.isActive !== false) };
    }, [organization.id]);
    const { data, loading, error, reload } = useLoad(load, "Unable to load the store roles");

    if (loading && !data) return <TableSkeleton />;
    if (error) return <ErrorState message={error} onRetry={reload} />;

    const { templates, permissions, stores } = data;
    const selected = templates.find((t) => t.id === selectedId) || templates[0] || null;

    const switchTo = async (template, active) => {
        const yes = await confirm({
            title: `Switch ${active ? "on" : "off"} ${template.name}?`,
            message: active
                ? "It can be added to stores again, and new stores get it."
                : "It can no longer be added to stores, and new stores do not get it. Stores that already have it keep their own copy, and nobody loses access.",
            confirmLabel: active ? "Activate" : "Deactivate",
        });
        if (!yes) return;
        setBusy(true);
        try {
            await setStoreRoleTemplateActive(organization.id, template.id, active);
            toast.success(active ? "Switched on" : "Switched off");
            reload();
        } catch (requestError) {
            toast.error(apiError(requestError, "The change was not saved"));
        } finally {
            setBusy(false);
        }
    };

    const createButton = canChange && <Button disabled={!permissions.length} onClick={() => setForm({})}>Create store role</Button>;

    return (
        <div className="ui-stack">
            <div className="ui-row">
                <p className="ui-row__grow ui-block__hint">
                    Make a role once and add it to many stores. It gives nobody access until a store&apos;s own copy is given to a person.
                </p>
                {templates.length > 0 && createButton}
            </div>

            {!templates.length ? (
                <EmptyState title="No shared store roles" message="For example, Invoice Manager or Inventory Manager.">{createButton}</EmptyState>
            ) : (
                <div className="role-layout">
                    <ul className="role-list role-card" aria-label="Shared store roles">
                        {templates.map((t) => (
                            <li key={t.id}>
                                <button type="button" className="role-item" aria-current={t.id === selected.id || undefined} onClick={() => setSelectedId(t.id)}>
                                    <span className="role-item__body">
                                        <span className="role-item__name-row">
                                            <strong>{t.name}</strong>
                                            {!t.active && <span className="ui-badge ui-badge--warning">Off</span>}
                                        </span>
                                        <span className="ui-table__sub">{count(t.permissions.length, "permission")} · {count(t.stores.length, "store")}</span>
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>

                    <section className="role-detail role-card" aria-label={selected.name}>
                        <div className="ui-row">
                            <div className="ui-row__grow">
                                <div className="ui-row">
                                    <h2>{selected.name}</h2>
                                    {!selected.active && <span className="ui-badge ui-badge--warning">Off</span>}
                                </div>
                                <p className="ui-block__hint">{organization.name} · {count(selected.stores.length, "store")}</p>
                            </div>
                            {canChange && (
                                <span className="ui-page-header__actions">
                                    {selected.active && <Button onClick={() => setAdding(selected)}>Add to stores</Button>}
                                    <Button variant="secondary" onClick={() => setForm({ template: selected })}>Edit</Button>
                                    <Button variant="secondary" disabled={busy} onClick={() => switchTo(selected, !selected.active)}>
                                        {selected.active ? "Deactivate" : "Activate"}
                                    </Button>
                                </span>
                            )}
                        </div>

                        <h3 className="ui-block__title">Stores using it</h3>
                        {selected.stores.length ? (
                            <>
                                <p className="ui-block__hint">Each store has its own copy. Changing one store does not change the others.</p>
                                <ul className="ui-rows">
                                    {selected.stores.map((s) => (
                                        <li key={s.roleId}>
                                            <span className="ui-row__grow">
                                                {s.storeName}
                                                {s.roleName !== selected.name && <span className="ui-table__sub"> Named {s.roleName} there</span>}
                                                {!s.active && <span className="ui-table__sub"> Inactive</span>}
                                            </span>
                                            {stores.some((store) => String(store.id) === String(s.storeId)) ? (
                                                <Link className="ui-link" to={`/owner/organizations/${organization.id}/stores?store=${s.storeId}&view=roles&role=${s.roleId}`}>
                                                    Permissions in this store
                                                </Link>
                                            ) : (
                                                <span className="ui-table__sub">Store switched off</span>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            </>
                        ) : (
                            <p className="ui-block__hint">No store uses it yet.</p>
                        )}

                        <h3 className="ui-block__title">Starting permissions</h3>
                        <p className="ui-block__hint">{newStoreHint(selected)}</p>
                        <PermissionGrid key={selected.id} permissions={permissions} selected={selected.permissions} showCodes={false} />
                    </section>
                </div>
            )}

            {form && (
                <RoleFormDrawer
                    role={form.template}
                    scope="STORE"
                    place={`Shared store role · ${organization.name}`}
                    roles={templates}
                    permissions={permissions}
                    note={form.template?.stores.length ? "Stores that already have this role keep their own name and permissions. Changes apply to stores you add later." : undefined}
                    onSave={async (values) => {
                        const saved = form.template
                            ? await updateStoreRoleTemplate(organization.id, form.template.id, values)
                            : await createStoreRoleTemplate(organization.id, values);
                        setSelectedId(saved.id);
                    }}
                    onClose={() => setForm(null)}
                    onSaved={() => {
                        setForm(null);
                        reload();
                    }}
                />
            )}
            {adding && (
                <AddToStoresDialog organization={organization} template={adding} stores={stores} onClose={() => setAdding(null)} onChanged={reload} />
            )}
            {confirmDialog}
        </div>
    );
}
