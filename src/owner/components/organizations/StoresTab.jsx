import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, Boxes, HandCoins, IndianRupee, PackageSearch, Store, UsersRound } from "lucide-react";
import toast from "react-hot-toast";
import Button from "../../../components/ui/Button";
import DataTable from "../../../components/ui/DataTable";
import { ErrorState, LoadingState } from "../../../components/ui/StateViews";
import useConfirm from "../../../components/ui/useConfirm";
import {
    apiError,
    deleteStore,
    getStore,
    listInactiveStores,
    listOrganizationStores,
    setStoreActive,
} from "../../../services/organizationService";
import AddStoreDialog from "../simple/AddStoreDialog";
import JobAccess from "../simple/JobAccess";
import Kpi from "../simple/Kpi";
import { money } from "../simple/money";
import StoreCards from "../simple/StoreCards";
import { getPermittedStorePerformance } from "../../../services/dashboardService";
import { count } from "../../../utils/count";
import StoreFormDrawer from "../stores/StoreFormDrawer";
import { deleteStoreQuestion } from "../stores/storeShared";
import StoreRoles from "../roles/StoreRoles";
import StorePermissions from "./StorePermissions";
import StoreStaff from "./StoreStaff";
import LimitRequest from "./LimitRequest";
import useLoad from "./useLoad";
import { useAuth } from "../../../auth/AuthContext";
import { useOwnerStoreSwitch } from "../../../utils/ownerWorkspace";

function createBlockedReason(organization, quota, canEditQuotas) {
    if (organization.isActive === false) return "This organization is switched off.";
    if (quota.data && quota.data.storeQuotaStatus !== "AVAILABLE") {
        return quota.data.storeQuotaStatus === "NOT_CONFIGURED"
            ? canEditQuotas ? "Set a store limit before adding stores." : "No store limit is set. Ask the Platform Owner to set one, then you can add stores."
            : canEditQuotas ? "The store limit is reached." : "The store limit is reached. Ask the Platform Owner to raise it.";
    }
    return "";
}

const STORE_COLUMNS = [
    { key: "storeName", header: "Name" },
    { key: "storeCode", header: "Code" },
    { key: "storeType", header: "Type", render: (s) => (s.storeType === "WAREHOUSE" ? "Warehouse" : "Main store") },
];
const NO_SALES = [];
const VIEWS = { jobs: "roles", roles: "roles & permissions", permissions: "store features" };

/**
 * This organization's stores, managed in place: staff, roles, permissions, details and status.
 * One store's own view is in the address (?store=12&view=roles), so the browser's Back button works.
 */
export default function StoresTab({ mode = "stores", organization, quota, access, onChanged, isPlatformOwner, canAddStaff }) {
    const [form, setForm] = useState(null); // { store } while the form is open
    const [params, setParams] = useSearchParams();
    const show = (view, store) => setParams(view ? { store: String(store.id), view } : {});
    const [confirm, confirmDialog] = useConfirm();
    const { openStore } = useOwnerStoreSwitch();
    const { accessibleStores, reloadAccessibleStores } = useAuth();
    const canOpen = (store) => isPlatformOwner || (accessibleStores || []).some((s) => Number(s.id) === Number(store.id));

    const load = useCallback(() => listOrganizationStores(organization.id), [organization.id]);
    const { data: stores = [], loading, error, reload } = useLoad(load, "Unable to load stores");

    const storeKey = stores.map((s) => String(s.id)).join(",");
    const loadSales = useCallback(
        async () => (storeKey ? getPermittedStorePerformance(storeKey.split(",")) : NO_SALES),
        [storeKey]
    );
    const sales = useLoad(loadSales);

    const blocked = createBlockedReason(organization, quota, access.canEditQuotas);
    const loadInactive = useCallback(
        () => (access.canChangeStoreStatus ? listInactiveStores(organization.id) : Promise.resolve([])),
        [organization.id, access.canChangeStoreStatus]
    );
    const inactive = useLoad(loadInactive, "Unable to load inactive stores");

    // ?add=1 (from Home or a finished setup) opens the form once the stores and the limit are known.
    const askedToAdd = params.get("add") === "1" && !loading && !quota.loading;
    const mayAdd = access.canCreateStore && !blocked;
    useEffect(() => {
        if (!askedToAdd) return;
        setParams({}, { replace: true });
        if (mayAdd) setForm({ store: null });
        else if (blocked) toast.error(blocked);
    }, [askedToAdd, mayAdd, blocked, setParams]);

    const refresh = () => {
        reload();
        inactive.reload();
        sales.reload();
        reloadAccessibleStores();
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

    // Sales only for the stores the backend lets this person see.
    const salesOf = Object.fromEntries((sales.data || []).map((s) => [String(s.storeId), s]));
    const shown = stores.map((s) => salesOf[String(s.id)]).filter(Boolean);
    const total = (key) => shown.reduce((all, s) => all + (Number(s[key]) || 0), 0);

    const mainActions = (s) => [
        canOpen(s) && ["Open store", () => openStore(s.id, { store: s })],
        ["Staff", () => show("staff", s)],
    ].filter(Boolean);
    const moreActions = (s) => [
        access.canEditStore && ["Edit details", () => edit(s)],
        access.canDelegateStorePermissions && ["Store features", () => show("permissions", s)],
        access.canChangeStoreStatus && ["Deactivate", () => deactivate(s)],
        access.canDeleteStore && ["Delete", () => remove(s), true],
    ].filter(Boolean);

    const opened = stores.find((s) => String(s.id) === params.get("store"));
    const view = opened ? params.get("view") : null;

    if ((view === "jobs" && access.canManageStoreRoles && isPlatformOwner) || (view === "roles" && access.canViewStoreRoles) || (view === "permissions" && access.canDelegateStorePermissions)) {
        return (
            <div className="org-stack">
                <span className="org-actions">
                    <Button small variant="secondary" onClick={() => show(null)}><ArrowLeft size={16} aria-hidden="true" /> Stores</Button>
                    <strong>{opened.storeName}: {VIEWS[view]}</strong>
                </span>
                {view === "jobs" ? (
                    <JobAccess key={opened.id} organization={organization} store={opened} canEdit={access.canManageStoreRoles} onDetails={() => show("roles", opened)} />
                ) : view === "roles" ? (
                    <StoreRoles
                        store={opened}
                        managesOrganizationRoles={access.canManageStoreRoles}
                        ownsOrganization={access.isPrimaryAdmin}
                        initialRoleId={Number(params.get("role")) || null}
                    />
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

    if (mode === "dashboard") {
        return (
            <div className="org-stack simple">
                {quota.data && (
                    <div className="kpis">
                        <Kpi
                            icon={IndianRupee}
                            tone="blue"
                            label="Total sales"
                            value={money(total("revenue"))}
                            note={shown.length > 0 ? `${count(total("totalOrders"), "order")}` : "Across all stores"}
                        />
                        <Kpi
                            icon={Store}
                            tone="green"
                            label="Stores"
                            value={quota.data.usedStores}
                            note={quota.data.maxStores == null ? "No limit set" : `${quota.data.maxStores} allowed`}
                        />
                        <Kpi
                            icon={UsersRound}
                            tone="violet"
                            label="People"
                            value={quota.data.usedMembers}
                            note={quota.data.maxMembers == null ? "No limit set" : `${quota.data.maxMembers} allowed`}
                        />
                        <Kpi
                            icon={Boxes}
                            tone="amber"
                            label="Stock value"
                            value={money(total("inventoryValue"))}
                            note={shown.length > 0 ? `${total("lowStockItems")} low stock` : "At selling price"}
                        />
                    </div>
                )}

                {sales.error && <ErrorState message="Could not load the store sales. Please try again." onRetry={sales.reload} />}

                <section className="panel">
                    <header>
                        <h2 className="org-title">Stores</h2>
                        <Link to={`/owner/organizations/${organization.id}/stores`}>Manage stores</Link>
                    </header>
                    {loading ? (
                        <LoadingState message="Loading stores…" />
                    ) : error ? (
                        <ErrorState message={error} onRetry={reload} />
                    ) : stores.length === 0 ? (
                        <p className="panel__empty">No stores yet. Open Stores to add your first store.</p>
                    ) : (
                        <div className="dt-wrap">
                            <table className="dt">
                                <thead>
                                    <tr>
                                        <th>Store</th>
                                        <th className="num">Sales</th>
                                        <th className="num">Orders</th>
                                        <th className="num">Stock value</th>
                                        <th className="num"></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {stores.map((store) => {
                                        const st = salesOf[String(store.id)];
                                        return (
                                            <tr key={store.id} onClick={() => canOpen(store) && openStore(store.id)}>
                                                <td>
                                                    <span className="who">
                                                        <i className="mono tint--blue" aria-hidden="true">
                                                            <Store size={16} />
                                                        </i>
                                                        <span>
                                                            <b>{store.storeName}</b>
                                                            <small>{store.storeCode || "No code"}</small>
                                                        </span>
                                                    </span>
                                                </td>
                                                <td className="num">{st ? money(st.revenue) : "—"}</td>
                                                <td className="num">{st ? st.totalOrders ?? 0 : "—"}</td>
                                                <td className="num">{st ? money(st.inventoryValue) : "—"}</td>
                                                <td className="num">
                                                    {canOpen(store) && (
                                                        <Button
                                                            small
                                                            variant="secondary"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                openStore(store.id);
                                                            }}
                                                        >
                                                            Open
                                                        </Button>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </section>
            </div>
        );
    }

    return (
        <div className="org-stack simple">
            {sales.error && <ErrorState message="Could not load the store sales. Please try again." onRetry={sales.reload} />}
            <div className="org-bar">
                <h2 className="org-title">Stores</h2>
                {access.canCreateStore &&
                    (blocked ? (
                        <span className="org-actions">
                            <span className="org-muted">{blocked}</span>
                            {organization.isActive !== false && <LimitRequest organization={organization} quota={quota} access={access} />}
                        </span>
                    ) : (
                        <Button onClick={() => setForm({ store: null })}>Add store</Button>
                    ))}
            </div>

            {loading ? <LoadingState message="Loading stores…" /> : error ? <ErrorState message={error} onRetry={reload} /> : stores.length ? (
                <StoreCards stores={stores} salesOf={salesOf} main={mainActions} more={moreActions} />
            ) : (
                <p className="ui-note">No stores yet. Add the first store to start selling.</p>
            )}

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

            {form && !form.store && (
                <AddStoreDialog
                    organization={organization}
                    stores={stores}
                    isPlatformOwner={isPlatformOwner}
                    canSetUpOwner={isPlatformOwner || Boolean(access?.canCreateStores || access?.canManageStoreRoles || access?.canManageRoles)}
                    onClose={closeForm}
                    onSaved={() => {
                        closeForm();
                        refresh();
                    }}
                />
            )}
            {form?.store && (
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
