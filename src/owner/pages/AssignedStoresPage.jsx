import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import toast from "react-hot-toast";
import { useAuth } from "../../auth/AuthContext";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import Dialog from "../../components/ui/Dialog";
import FilterBar from "../../components/ui/FilterBar";
import PageHeader from "../../components/ui/PageHeader";
import useConfirm from "../../components/ui/useConfirm";
import { apiError, getStore, listStorePage, setStoreActive } from "../../services/organizationService";
import { count } from "../../utils/count";
import { resolveAuthContextFlags } from "../../utils/navigationResolver";
import StorePermissions from "../components/organizations/StorePermissions";
import useLoad from "../components/organizations/useLoad";
import StatusBadge from "../components/platformAdmins/StatusBadge";
import StoreFormDrawer from "../components/stores/StoreFormDrawer";
import "../components/organizations/organizations.css";

const typeName = (store) => (store.storeType === "WAREHOUSE" ? "Warehouse" : "Main store");

function StoreDetails({ store, onClose }) {
    const address = [store.address, store.district, store.state, store.pincode, store.country].filter(Boolean).join(", ");
    const facts = [
        ["Code", store.storeCode],
        ["Type", typeName(store)],
        ["Owner", store.ownerName],
        ["Email", store.email],
        ["Phone", store.phone],
        ["GSTIN", store.gstno],
        ["Address", address],
    ];
    return (
        <Dialog title={store.storeName} onClose={onClose} footer={<Button variant="secondary" onClick={onClose}>Close</Button>}>
            <dl className="ui-dl">
                {facts.map(([label, value]) => (
                    <div key={label} style={{ display: "contents" }}>
                        <dt>{label}</dt>
                        <dd>{value || "Not set"}</dd>
                    </div>
                ))}
            </dl>
        </Dialog>
    );
}

/**
 * The stores a person may see, across organizations. Mainly for Platform Admins given single stores,
 * who have no organization page. The server decides which stores are listed. Adding and deleting
 * stores, their staff and their roles stay on the organization's own page.
 */
export default function AssignedStoresPage() {
    const { user, permissions, platformScope, hasPermission } = useAuth();
    const flags = resolveAuthContextFlags({ user, permissions, platformScope });
    const canEdit = hasPermission("STORES.UPDATE");
    const canSetPermissions = hasPermission("STORE_PERMISSIONS.DELEGATE");

    const [params, setParams] = useSearchParams();
    const [searchText, setSearchText] = useState("");
    const [query, setQuery] = useState({ search: "", status: "ALL", page: 0 });
    const [details, setDetails] = useState(null);
    const [editing, setEditing] = useState(null);
    const [confirm, confirmDialog] = useConfirm();

    useEffect(() => {
        const timer = setTimeout(() => {
            const search = searchText.trim();
            setQuery((q) => (q.search === search ? q : { ...q, search, page: 0 }));
        }, 300);
        return () => clearTimeout(timer);
    }, [searchText]);

    const load = useCallback(() => listStorePage(query), [query]);
    const { data, loading, error, reload } = useLoad(load, "Unable to load stores");

    // The permissions view is in the address, so the browser's Back button and a refresh both work.
    const openedId = canSetPermissions ? params.get("store") : null;
    const loadOpened = useCallback(() => (openedId ? getStore(openedId) : Promise.resolve(null)), [openedId]);
    const opened = useLoad(loadOpened, "Unable to open the store");

    const organizationNames = useMemo(() => {
        const names = new Map();
        for (const o of platformScope?.organizations || []) names.set(String(o.id), o.name);
        for (const m of user?.organizationMemberships || []) {
            if (m?.organizationId != null && m.organizationName) names.set(String(m.organizationId), m.organizationName);
        }
        return names;
    }, [platformScope, user]);

    const hasPage = (id) =>
        flags.canViewOrganizationWorkspace && (platformScope?.organizations || []).some((o) => String(o.id) === String(id));

    const organizationOf = (store) => {
        if (store.organizationId == null) return <span className="org-muted">None</span>;
        const name = store.organizationName || organizationNames.get(String(store.organizationId)) || `Organization #${store.organizationId}`;
        return hasPage(store.organizationId) ? <Link to={`/owner/organizations/${store.organizationId}/stores`}>{name}</Link> : name;
    };

    const closeForm = useCallback(() => setEditing(null), []);

    const edit = async (store) => {
        try {
            setEditing(await getStore(store.id));
        } catch (e) {
            toast.error(apiError(e, "Unable to open the store"));
        }
    };

    const setActive = async (store, active) => {
        if (
            !active &&
            !(await confirm({
                title: "Deactivate store",
                message: `Deactivate ${store.storeName}? Its staff cannot work in it until it is activated again.`,
                confirmLabel: "Deactivate",
            }))
        ) {
            return;
        }
        try {
            await setStoreActive(store.id, active);
            toast.success(active ? "Store activated." : "Store deactivated.");
            reload();
        } catch (e) {
            toast.error(apiError(e, active ? "Unable to activate the store" : "Unable to deactivate the store"));
        }
    };

    if (openedId) {
        return (
            <div className="ui-page">
                <PageHeader
                    title={opened.data ? `${opened.data.storeName}: store permissions` : "Store permissions"}
                    actions={
                        <Button variant="secondary" onClick={() => setParams({})}>
                            <ArrowLeft size={16} aria-hidden="true" /> Stores
                        </Button>
                    }
                />
                {opened.error && <p className="org-error" role="alert">{opened.error}</p>}
                {opened.data && <StorePermissions key={opened.data.id} store={opened.data} />}
            </div>
        );
    }

    const columns = [
        {
            key: "storeName",
            header: "Name",
            render: (s) => (
                <>
                    {s.storeName} <span className="org-muted">{s.storeCode}</span>
                </>
            ),
        },
        { key: "organization", header: "Organization", render: organizationOf },
        { key: "status", header: "Status", render: (s) => <StatusBadge status={s.isActive === false ? "INACTIVE" : "ACTIVE"} /> },
        {
            key: "actions",
            header: "",
            align: "right",
            render: (s) => (
                <span className="org-actions" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                    {canSetPermissions && s.isActive !== false && (
                        <Button small variant="secondary" onClick={() => setParams({ store: String(s.id) })}>Permissions</Button>
                    )}
                    {canEdit && <Button small variant="secondary" onClick={() => edit(s)}>Edit</Button>}
                    {canEdit && (
                        <Button small variant="secondary" onClick={() => setActive(s, s.isActive === false)}>
                            {s.isActive === false ? "Activate" : "Deactivate"}
                        </Button>
                    )}
                </span>
            ),
        },
    ];

    const pages = data?.totalPages || 0;
    const goTo = (page) => setQuery((q) => ({ ...q, page }));
    const filtering = Boolean(query.search) || query.status !== "ALL";

    return (
        <div className="ui-page">
            <PageHeader title="Stores" subtitle="Stores you have been given access to. Choose a store to see its details." />
            <FilterBar
                search={{ value: searchText, onChange: setSearchText, placeholder: "Search stores" }}
                filters={[
                    {
                        key: "status",
                        label: "Status",
                        value: query.status,
                        onChange: (status) => setQuery((q) => ({ ...q, status, page: 0 })),
                        options: [
                            { value: "ALL", label: "All statuses" },
                            { value: "ACTIVE", label: "Active" },
                            { value: "INACTIVE", label: "Inactive" },
                        ],
                    },
                ]}
                onReset={() => {
                    setSearchText("");
                    setQuery({ search: "", status: "ALL", page: 0 });
                }}
                canReset={Boolean(searchText) || query.status !== "ALL"}
            />
            <DataTable
                label="Stores"
                columns={columns}
                rows={data?.content || []}
                onRowClick={setDetails}
                loading={loading}
                error={error}
                onRetry={reload}
                emptyMessage={filtering ? "No store matches your search." : "No store is assigned to your account."}
                footer={
                    pages > 1 && (
                        <>
                            <span className="ui-num">Page {query.page + 1} of {pages} · {count(data.totalElements, "store")}</span>
                            <span className="org-actions">
                                <Button small variant="secondary" disabled={query.page === 0} onClick={() => goTo(query.page - 1)}>Previous</Button>
                                <Button small variant="secondary" disabled={query.page >= pages - 1} onClick={() => goTo(query.page + 1)}>Next</Button>
                            </span>
                        </>
                    )
                }
            />
            {details && <StoreDetails store={details} onClose={() => setDetails(null)} />}
            {editing && (
                <StoreFormDrawer
                    store={editing}
                    onClose={closeForm}
                    onSaved={() => {
                        closeForm();
                        reload();
                    }}
                />
            )}
            {confirmDialog}
        </div>
    );
}
