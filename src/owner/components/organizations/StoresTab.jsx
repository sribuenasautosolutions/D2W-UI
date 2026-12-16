import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import Button from "../../../components/ui/Button";
import DataTable from "../../../components/ui/DataTable";
import useConfirm from "../../../components/ui/useConfirm";
import {
    apiError,
    deleteStore,
    getStore,
    listOrganizationStores,
    setStoreActive,
} from "../../../services/organizationService";
import StoreFormDrawer from "../stores/StoreFormDrawer";
import { deleteStoreQuestion } from "../stores/storeShared";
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

/**
 * This organization's active stores and their staff, managed in place. Inactive stores stay on the Stores page: the
 * backend's full store list does not say which organization a store belongs to.
 */
export default function StoresTab({ organization, quota, access, onChanged, isPlatformOwner, canAddStaff }) {
    const [form, setForm] = useState(null); // { store } while the form is open
    const [staffOf, setStaffOf] = useState(null);
    const [confirm, confirmDialog] = useConfirm();
    const { openStore } = useOwnerStoreSwitch();

    const load = useCallback(() => listOrganizationStores(organization.id), [organization.id]);
    const { data: stores = [], loading, error, reload } = useLoad(load, "Unable to load stores");
    const blocked = createBlockedReason(organization, quota);

    const refresh = () => {
        reload();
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
            message: `Deactivate ${store.storeName}? It moves to the Stores page, where it can be activated again.`,
            confirmLabel: "Deactivate",
        });
        if (yes) run(() => setStoreActive(store.id, false), "Store deactivated.", "Unable to deactivate the store");
    };

    const remove = async (store) => {
        if (await confirm(deleteStoreQuestion(store))) {
            run(() => deleteStore(store.id), "Store deleted.", "Unable to delete the store");
        }
    };

    const columns = [
        { key: "storeName", header: "Name" },
        { key: "storeCode", header: "Code" },
        { key: "storeType", header: "Type", render: (s) => (s.storeType === "WAREHOUSE" ? "Warehouse" : "Main store") },
        {
            key: "actions",
            header: "",
            align: "right",
            render: (s) => (
                <span className="org-actions">
                    {isPlatformOwner && <Button small onClick={() => openStore(s.id)}>Open store</Button>}
                    <Button small variant="secondary" onClick={() => setStaffOf(s)}>Employees</Button>
                    {access.canEditStore && <Button small variant="secondary" onClick={() => edit(s)}>Edit</Button>}
                    {access.canChangeStoreStatus && (
                        <Button small variant="secondary" onClick={() => deactivate(s)}>Deactivate</Button>
                    )}
                    {access.canDeleteStore && <Button small variant="danger" onClick={() => remove(s)}>Delete</Button>}
                </span>
            ),
        },
    ];

    if (staffOf) {
        return (
            <StoreStaff
                organization={organization}
                store={staffOf}
                isPlatformOwner={isPlatformOwner}
                canAdd={canAddStaff}
                onBack={() => setStaffOf(null)}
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

            {/* Inactive stores and store permission delegation still live on the store settings page. */}
            {isPlatformOwner && (
                <p className="org-muted">
                    Inactive stores and store permissions: <Link to="/owner/stores">Store settings</Link>
                </p>
            )}

            {form && (
                <StoreFormDrawer
                    store={form.store}
                    organizations={[{ id: organization.id, name: organization.name }]}
                    onClose={closeForm}
                    onSaved={(created) => {
                        closeForm();
                        refresh();
                        if (created) setStaffOf(created);
                    }}
                />
            )}
            {confirmDialog}
        </div>
    );
}
