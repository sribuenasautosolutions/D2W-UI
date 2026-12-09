import {useCallback,useEffect,useMemo,useState,useRef,} from "react";
import {Search,Plus,Bell,ChevronDown,FileText,Wallet,TrendingUp,Store,} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";

import {
    getOrdersByStore,
} from "../../services/orderService";
import SalesInvoiceTable from "../components/SalesInvoiceTable";
import apiclient from "../../services/apiclient";
import SelectStoreNotice from "../../components/SelectStoreNotice";
import "./SalesPage.css";
const localDateValue = (value = new Date()) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const offset = date.getTimezoneOffset() * 60_000;
    return new Date(date.getTime() - offset).toISOString().slice(0, 10);
};
const readUser = () => {
    try {
        return JSON.parse(localStorage.getItem("user"));
    } catch {
        return null;
    }
};
const formatMoney = (value) => {
    return `₹ ${Number(value || 0).toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;
};

const SALES_PAGE_SIZE = 25;
const salesCache = new Map();
export default function SalesPage() {

    const navigate = useNavigate();

    const { user: authUser, hasPermission, hasPlatformStoreReach, activeStoreId, accessibleStores, switchActiveStore } = useAuth();
    const user = authUser || readUser();

    // FND-20: cross-store reach (Platform Owner or a Platform Admin whose scope reaches stores) only
    // decides the store selector and all-store listing. It is not Super Administrator identity, and it
    // grants no sales permission; the backend authorizes each store's data.
    const hasCrossStoreReach = user?.platformOwner === true || hasPlatformStoreReach === true;
    const canCreateSale = hasPermission?.("SALES.CREATE");
    // Store RBAC F2: permanent invoice deletion is Platform Owner only (backend enforces it too).
    const canPermanentlyDeleteInvoice = authUser?.platformOwner === true;


    const displayName =
        user?.fullName ||
        user?.name ||
        user?.username ||
        (user?.platformOwner === true ? "Platform Owner" : "User");

    const initials =
        displayName
            .split(" ")
            .filter(Boolean)
            .slice(0, 2)
            .map((part) => part[0].toUpperCase())
            .join("") || "U";


    // Only backend-authorized reachable stores (a Platform Admin's scoped stores, or
    // /access-control/stores), never the global store list. There is no "all stores" listing: the
    // global GET /orders is not a store-scoped endpoint, so invoices are always loaded per store.
    const stores = useMemo(
        () => (Array.isArray(accessibleStores) ? accessibleStores : []),
        [accessibleStores]
    );

    const [selectedStoreId, setSelectedStoreId] =
        useState(activeStoreId != null ? String(activeStoreId) : "");

    const [sales, setSales] = useState([]);

    const [search, setSearch] =
        useState("");

    const [fromDate, setFromDate] = useState("");
    const [toDate, setToDate] = useState("");

    const [loading, setLoading] =
        useState(false);

    const [error, setError] =
        useState("");


    // P3 (M4): every user follows the validated activeStoreId chosen in the store switcher; the
    // store menu below switches the active store, so permissions and invoices always match it.
    useEffect(() => {
        setSelectedStoreId(activeStoreId != null ? String(activeStoreId) : "");
    }, [activeStoreId]);



    /*
     * Load sales according to role/store.
     * Called automatically on mount and whenever
     * the selected store changes — React re-renders
     * handle the "refresh" for us.
     */
   const loadSeq = useRef(0);
const loadSales = useCallback(
    async () => {
        const seq = ++loadSeq.current;
        if (!selectedStoreId) return;
        // Cached invoices are separated by user, login session and store. (user.token does not exist,
        // so the former key was ":<storeId>" for every user and could show another user's data.)
        const sessionToken = localStorage.getItem("token") || "";
        const cacheKey = `${user?.userId ?? user?.id ?? "anonymous"}:${sessionToken}:${selectedStoreId}`;
        const cached = salesCache.get(cacheKey);

        if (cached) {
            setSales(cached);
            setLoading(false);
        } else {
            setLoading(true);
        }
        setError("");

        try {
            const data = await getOrdersByStore(selectedStoreId);

            if (seq !== loadSeq.current) return;
            salesCache.set(cacheKey, data);
            setSales(data);
        } catch (requestError) {
            if (seq !== loadSeq.current) return;
            if (!cached) setSales([]);
            setError(
                requestError.response?.data?.message ||
                "Unable to load sales invoices."
            );
        } finally {
            if (seq === loadSeq.current) setLoading(false);
        }
    },
    [selectedStoreId, user]
);


    useEffect(() => {

        /*
         * STORE_OWNER must have a store.
         */
        if (!selectedStoreId) {
            setSales([]);
            return;
        }

        loadSales();

    }, [
        hasCrossStoreReach,
        selectedStoreId,
        loadSales,
    ]);


    /*
     * Search existing backend response.
     * No backend calculation here.
     */
    const visibleSales = useMemo(() => {

        const query =
            search.trim().toLowerCase();

        const filtered = sales.filter((sale) => {
            const saleDate = localDateValue(sale.orderDate);
            const matchesDate = (!fromDate || saleDate >= fromDate)
                && (!toDate || saleDate <= toDate);
            const matchesSearch = !query || [
                sale.orderId,
                sale.customerName,
                sale.phone,
                sale.paymentMethod,
                sale.storeName,
                sale.storeCode,
            ].some((value) =>
                String(value ?? "")
                    .toLowerCase()
                    .includes(query)
            );
            return matchesDate && matchesSearch;

        });

        return filtered.sort((a, b) => {
            const timeA = a.orderDate ? new Date(a.orderDate).getTime() : 0;
            const timeB = b.orderDate ? new Date(b.orderDate).getTime() : 0;
            if (timeB !== timeA) return timeB - timeA;
            return (b.orderId || 0) - (a.orderId || 0);
        });

    }, [fromDate, sales, search, toDate]);


    /*
     * Summary values are only for display.
     * They do NOT replace backend financial calculations.
     * 
     */
    const [pageNumber, setPageNumber] = useState(1);
        useEffect(() => {
            setPageNumber(1);
        }, [search, fromDate, toDate, selectedStoreId]);
        const totalPages = Math.max(1, Math.ceil(visibleSales.length / SALES_PAGE_SIZE));
        const currentPage = Math.min(pageNumber, totalPages);
        const pagedSales = useMemo(
            () => visibleSales.slice((currentPage - 1) * SALES_PAGE_SIZE, currentPage * SALES_PAGE_SIZE),
            [visibleSales, currentPage]
        );
    const completedInvoiceCount = visibleSales.filter(sale => sale.orderStatus !== "DRAFT").length;
    const totalSalesValue = useMemo(() => {

        return visibleSales.filter(sale => sale.orderStatus !== "DRAFT").reduce(
            (sum, sale) =>
                sum +
                Number(
                    sale.totalAmount || 0
                ),
            0
        );

    }, [visibleSales]);


    /*
     * Display-only helper used by the value bar animation.
     * Nothing is recalculated on the backend.
     */
    const allSalesValue = useMemo(() => {

        return sales.filter(sale => sale.orderStatus !== "DRAFT").reduce(
            (sum, sale) =>
                sum +
                Number(
                    sale.totalAmount || 0
                ),
            0
        );

    }, [sales]);


    const valueShare = allSalesValue > 0
        ? Math.min(
            100,
            Math.max(
                0,
                (totalSalesValue / allSalesValue) * 100
            )
        )
        : 0;


    const selectedStore = useMemo(() => {

        return stores.find(
            (store) =>
                String(
                    store.id ??
                    store.storeId
                ) === selectedStoreId
        );

    }, [stores,selectedStoreId,]);


    const handleViewInvoice = (orderId) => {
        navigate(
            `invoice/${orderId}`
        );
    };

    const handleDeleteInvoice = async (sale) => {
        const invoiceNumber = `INV-${String(sale.orderId).padStart(6, "0")}`;
        const confirmed = window.confirm(
            `Permanently delete ${invoiceNumber} for ${sale.customerName || "this customer"}?\n\n` +
            `This removes the invoice, its line items, payments, ledger entries, returns, amendments, and linked stock transactions. Inventory will be adjusted to account for returned items. This cannot be undone.`
        );
        if (!confirmed) return;
        try {
            const response = await apiclient.delete(`/orders/${sale.orderId}`);
            salesCache.clear();
            const details = response.data?.deletedRecords || response.data;
            const summary = details && typeof details === "object"
                ? Object.entries(details).map(([name, count]) => `${name}: ${count}`).join(", ")
                : response.data?.message || `${invoiceNumber} deleted.`;
            window.alert(`Invoice deleted successfully.\n\n${summary}`);
            await loadSales();
        } catch (requestError) {
            window.alert(requestError.response?.data?.message || "Unable to delete the invoice.");
        }
    };


   if (!selectedStoreId) {
       return <SelectStoreNotice message="Choose a store from the store switcher in the sidebar to view its sales invoices." />;
   }

   return (
    <section className="sales-page">

        {/* HEADER: Title on left, New Sale button on right */}
        <div className="sales-header-row">
            <h1 className="sales-header-title">Sales Invoices</h1>
            {canCreateSale && (
                <button
                    type="button"
                    className="sales-new-sale-button"
                    onClick={() => navigate("new")}
                >
                    <Plus size={16} />
                    New Sale
                </button>
            )}
        </div>

        {/* KPI CARDS */}
            <div className="sales-kpis">

                <div className="sales-kpi sales-kpi-blue">
                    <div className="sales-kpi-icon">
                        <FileText size={18} />
                    </div>
                    <div className="sales-kpi-body">
                        <span className="sales-kpi-label">Total Invoices</span>
                        <strong className="sales-kpi-value">{visibleSales.length}</strong>
                    </div>
                </div>

                <div className="sales-kpi sales-kpi-green sales-kpi-wide">
                    <div className="sales-kpi-icon">
                        <Wallet size={18} />
                    </div>
                    <div className="sales-kpi-body">
                        <span className="sales-kpi-label">Total Revenue</span>
                        <strong className="sales-kpi-value">{formatMoney(totalSalesValue)}</strong>
                        <div className="sales-kpi-track">
                            <span
                                className="sales-kpi-fill"
                                style={{ width: `${valueShare}%` }}
                            />
                        </div>
                    </div>
                </div>

                <div className="sales-kpi sales-kpi-purple">
                    <div className="sales-kpi-icon">
                        <TrendingUp size={18} />
                    </div>
                    <div className="sales-kpi-body">
                        <span className="sales-kpi-label">Avg. Order Value</span>
                        <strong className="sales-kpi-value">
                            {completedInvoiceCount
                                ? formatMoney(totalSalesValue / completedInvoiceCount)
                                : formatMoney(0)}
                        </strong>
                    </div>
                </div>

                {hasCrossStoreReach && (
                    <div className="sales-kpi sales-kpi-amber">
                        <div className="sales-kpi-icon">
                            <Store size={18} />
                        </div>
                        <div className="sales-kpi-body">
                            <span className="sales-kpi-label">Active Stores</span>
                            <strong className="sales-kpi-value">{stores.length}</strong>
                        </div>
                    </div>
                )}

            </div>

        {/* FILTER BAR */}
        <div className="sales-filterbar">
            <div className="sales-filter-dates">
                <label className="sales-field">
                    <span>From</span>
                    <input
                        type="date"
                        value={fromDate}
                        max={toDate || undefined}
                        onChange={(e) => setFromDate(e.target.value)}
                    />
                </label>

                <label className="sales-field">
                    <span>To</span>
                    <input
                        type="date"
                        value={toDate}
                        min={fromDate || undefined}
                        onChange={(e) => setToDate(e.target.value)}
                    />
                </label>

                <button
                    type="button"
                    className="sales-clear-btn"
                    onClick={() => {
                        setFromDate("");
                        setToDate("");
                    }}
                >
                    All dates
                </button>
            </div>

            <div className="sales-filterbar-right">
                {hasCrossStoreReach && (
                    <label className="sales-field sales-field-store">
                        <span>Store</span>
                        <select
                            value={selectedStoreId}
                            onChange={(e) => {
                                if (e.target.value && e.target.value !== selectedStoreId) {
                                    switchActiveStore?.(Number(e.target.value)).catch(() => {});
                                }
                            }}
                        >
                            {stores.map((store) => (
                                <option
                                    key={store.id ?? store.storeId}
                                    value={store.id ?? store.storeId}
                                >
                                    {store.storeName}
                                    {store.storeCode ? ` (${store.storeCode})` : ""}
                                </option>
                            ))}
                        </select>
                    </label>
                )}

                <div className="sales-search">
                    <Search size={16} />
                    <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search invoice, customer, phone..."
                    />
                </div>
            </div>
        </div>

        {/* TABLE PANEL */}
        <div className="sales-panel">
            {loading ? (
                <div className="sales-loading">Loading sales invoices...</div>
                        ) : (
                <>
                    <SalesInvoiceTable
                        sales={pagedSales}
                        selectedStoreId={selectedStoreId}
                        onViewInvoice={handleViewInvoice}
                        onDownloadInvoice={(orderId) => navigate(`invoice/${orderId}?download=1`)}
                        onEditInvoice={(orderId) => navigate(`edit/${orderId}`)}
                        onDeleteInvoice={handleDeleteInvoice}
                        canEditInvoice={canCreateSale === true}
                        canPermanentlyDelete={canPermanentlyDeleteInvoice}
                    />
                    {visibleSales.length > SALES_PAGE_SIZE && (
                        <div className="sales-pager">
                            <button
                                type="button"
                                onClick={() => setPageNumber(currentPage - 1)}
                                disabled={currentPage <= 1}
                            >
                                Previous
                            </button>
                            <span>
                                Page {currentPage} of {totalPages} · {visibleSales.length} invoices
                            </span>
                            <button
                                type="button"
                                onClick={() => setPageNumber(currentPage + 1)}
                                disabled={currentPage >= totalPages}
                            >
                                Next
                            </button>
                        </div>
                    )}
                </>
            )}
        </div>

    </section>
);

}
