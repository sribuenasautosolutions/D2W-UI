import { useCallback, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import toast from "react-hot-toast";
import Button from "../../../components/ui/Button";
import DataTable from "../../../components/ui/DataTable";
import useConfirm from "../../../components/ui/useConfirm";
import {
    apiError,
    deleteStore,
    getStore,
    listInactiveStores,
    listOrganizationStores,
    setStoreActive,
} from "../../../services/organizationService";
import StoreFormDrawer from "../stores/StoreFormDrawer";
import { deleteStoreQuestion } from "../stores/storeShared";
import StoreRoles from "../roles/StoreRoles";
import StorePermissions from "./StorePermissions";
import StoreStaff from "./StoreStaff";
import useLoad from "./useLoad";
import { useOwnerStoreSwitch } from "../../../utils/ownerWorkspace";

function createBlockedReason(organization, quota) {
    if (organization.isActive === false) return "This organization is inactive.";
    if (quota.data && quota.data.storeQuotaStatus !== "AVAILABLE") {
        return quota.data.storeQuotaStatus === "NOT_CONFIGURED"
            ? "Set a store limit before adding stores."
            : "The store limit is reached.";
    }
    return "";
}

const STORE_COLUMNS = [
    { key: "storeName", header: "Name" },
    { key: "storeCode", header: "Code" },
    { key: "storeType", header: "Type", render: (s) => (s.storeType === "WAREHOUSE" ? "Warehouse" : "Main store") },
];
const VIEWS = { roles: "store roles", permissions: "store permissions" };

/**
 * This organization's stores, managed in place: staff, roles, permissions, details and status.
 * One store's own view is in the address (?store=12&view=roles), so the browser's Back button works.
 */
export default function StoresTab({ organization, quota, access, onChanged, isPlatformOwner, canAddStaff }) {
    const [form, setForm] = useState(null); // { store } while the form is open
    const [params, setParams] = useSearchParams();
    const show = (view, store) => setParams(view ? { store: String(store.id), view } : {});
    const [confirm, confirmDialog] = useConfirm();
    const { openStore } = useOwnerStoreSwitch();

    const load = useCallback(() => listOrganizationStores(organization.id), [organization.id]);
    const { data: stores = [], loading, error, reload } = useLoad(load, "Unable to load stores");
    const blocked = createBlockedReason(organization, quota);
    const loadInactive = useCallback(
        () => (access.canChangeStoreStatus ? listInactiveStores(organization.id) : Promise.resolve([])),
        [organization.id, access.canChangeStoreStatus]
    );
    const inactive = useLoad(loadInactive, "Unable to load inactive stores");

    const refresh = () => {
        reload();
        inactive.reload();
        onChanged();
    };
    const closeForm = useCallback(() => setForm(null), []);

    const edit = async (store) => {
        try {
            setForm({ store: await getStore(store.id) });
        } catch (e) {
            toast.error(apiError(e, "Unable to open the store"));
        }
    };

    const run = async (action, done, failed) => {
        try {
            await action();
            toast.success(done);
            refresh();
        } catch (e) {
            toast.error(apiError(e, failed));
        }
    };

    const deactivate = async (store) => {
        const yes = await confirm({
            title: "Deactivate store",
            message: `Deactivate ${store.storeName}? It moves to Inactive stores below, where it can be activated again.`,
            confirmLabel: "Deactivate",
        });
        if (yes) run(() => setStoreActive(store.id, false), "Store deactivated.", "Unable to deactivate the store");
    };

    const remove = async (store) => {
        if (await confirm(deleteStoreQuestion(store))) {
            run(() => deleteStore(store.id), "Store deleted.", "Unable to delete the store");
        }
    };

    const activate = (store) =>
        run(() => setStoreActive(store.id, true), "Store activated.", "Unable to activate the store");

    const inactiveColumns = [
        ...STORE_COLUMNS,
        {
            key: "actions",
            header: "",
            align: "right",
            render: (s) => (
                <span className="org-actions">
                    <Button small variant="secondary" onClick={() => activate(s)}>Activate</Button>
                    {access.canEditStore && <Button small variant="secondary" onClick={() => edit(s)}>Edit</Button>}
                    {access.canDeleteStore && <Button small variant="danger" onClick={() => remove(s)}>Delete</Button>}
                </span>
            ),
        },
    ];

    const columns = [
        ...STORE_COLUMNS,
        {
            key: "actions",
            header: "",
            align: "right",
            render: (s) => (
                <span className="org-actions">
                    {isPlatformOwner && <Button small onClick={() => openStore(s.id, { store: s })}>Open store</Button>}
                    <Button small variant="secondary" onClick={() => show("staff", s)}>Staff</Button>
                    {access.canViewStoreRoles && <Button small variant="secondary" onClick={() => show("roles", s)}>Roles</Button>}
                    {access.canDelegateStorePermissions && (
                        <Button small variant="secondary" onClick={() => show("permissions", s)}>Permissions</Button>
                    )}
                    {access.canEditStore && <Button small variant="secondary" onClick={() => edit(s)}>Edit</Button>}
                    {access.canChangeStoreStatus && (
                        <Button small variant="secondary" onClick={() => deactivate(s)}>Deactivate</Button>
                    )}
                    {access.canDeleteStore && <Button small variant="danger" onClick={() => remove(s)}>Delete</Button>}
                </span>
            ),
        },
    ];

    const opened = stores.find((s) => String(s.id) === params.get("store"));
    const view = opened ? params.get("view") : null;

    if ((view === "roles" && access.canViewStoreRoles) || (view === "permissions" && access.canDelegateStorePermissions)) {
        return (
            <div className="org-stack">
                <span className="org-actions">
                    <Button small variant="secondary" onClick={() => show(null)}><ArrowLeft size={16} aria-hidden="true" /> Stores</Button>
                    <strong>{opened.storeName}: {VIEWS[view]}</strong>
                </span>
                {view === "roles" ? (
                    <StoreRoles store={opened} managesOrganizationRoles={access.canManageStoreRoles} />
                ) : (
                    <StorePermissions key={opened.id} store={opened} />
                )}
            </div>
        );
    }

    if (view === "staff") {
        return (
            <StoreStaff
                organization={organization}
                store={opened}
                isPlatformOwner={isPlatformOwner}
                canAdd={canAddStaff}
                canRemove={access.canManageStoreAccess}
                onBack={() => show(null)}
                onChanged={onChanged}
            />
        );
    }

    return (
        <div className="org-stack">
            <div className="org-bar">
                <p className="org-muted">Active stores of this organization. Open a store to work inside it.</p>
                {access.canCreateStore &&
                    (blocked ? (
                        <span className="org-muted">{blocked}</span>
                    ) : (
                        <Button onClick={() => setForm({ store: null })}>Add store</Button>
                    ))}
            </div>

            <DataTable
                label={`Stores of ${organization.name}`}
                columns={columns}
                rows={stores}
                loading={loading}
                error={error}
                onRetry={reload}
                emptyMessage="No active stores yet."
            />

            {(inactive.error || inactive.data?.length > 0) && (
                <>
                    <h3 className="ui-panel__title">Inactive stores</h3>
                    <DataTable
                        label={`Inactive stores of ${organization.name}`}
                        columns={inactiveColumns}
                        rows={inactive.data || []}
                        error={inactive.error}
                        onRetry={inactive.reload}
                    />
                </>
            )}

            {form && (
                <StoreFormDrawer
                    store={form.store}
                    organizations={[{ id: organization.id, name: organization.name }]}
                    onClose={closeForm}
                    onSaved={() => {
                        closeForm();
                        refresh();
                    }}
                />
            )}
            {confirmDialog}
        </div>
    );
}
