import {useCallback,useEffect,useMemo,useState,useRef,} from "react";
import {Search,Plus,Bell,ChevronDown,FileText,Wallet,TrendingUp,Store,} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";

import {
    getAllOrders,
    getOrdersByStore,
} from "../../services/orderService";
import SalesInvoiceTable from "../components/SalesInvoiceTable";
import apiclient from "../../services/apiclient";
import { getActiveStoresCached } from "../../services/storeService";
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

    const { user: authUser, hasPermission, hasPlatformStoreReach, activeStoreId } = useAuth();
    const user = authUser || readUser();

    const isPlatformSuperAdmin = user?.platformOwner === true || hasPlatformStoreReach;
    const canCreateSale = hasPermission?.("SALES.CREATE");


    const displayName =
        user?.fullName ||
        user?.name ||
        user?.username ||
        (isPlatformSuperAdmin ? "Super Admin" : "User");

    const initials =
        displayName
            .split(" ")
            .filter(Boolean)
            .slice(0, 2)
            .map((part) => part[0].toUpperCase())
            .join("") || "U";


    const [stores, setStores] = useState([]);

    const [selectedStoreId, setSelectedStoreId] =
        useState(
            isPlatformSuperAdmin
                ? ""
                : (activeStoreId != null ? String(activeStoreId) : "")
        );

    const [sales, setSales] = useState([]);

    const [search, setSearch] =
        useState("");

    const [fromDate, setFromDate] = useState("");
    const [toDate, setToDate] = useState("");

    const [loading, setLoading] =
        useState(false);

    const [error, setError] =
        useState("");


    // P3 (M4): store users follow the validated activeStoreId chosen in the store switcher.
    useEffect(() => {
        if (isPlatformSuperAdmin) return;
        setSelectedStoreId(activeStoreId != null ? String(activeStoreId) : "");
    }, [isPlatformSuperAdmin, activeStoreId]);

    /*
     * Load stores only for SUPER_ADMIN.
     */
    useEffect(() => {

        if (!isPlatformSuperAdmin) {
            return;
        }

        const loadStores = async () => {

            try {

               const response = await getActiveStoresCached();

                const data = response.data;

                if (Array.isArray(data)) {
                    setStores(data);
                } else if (
                    Array.isArray(data?.content)
                ) {
                    setStores(data.content);
                } else {
                    setStores([]);
                }

            } catch (requestError) {

                setError(
                    requestError.response?.data?.message ||
                    "Unable to load stores."
                );

            }

        };

        loadStores();

    }, [isPlatformSuperAdmin]);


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
        const cacheKey = `${user?.token || ""}:${selectedStoreId || "all"}`;
        const cached = salesCache.get(cacheKey);

        if (cached) {
            setSales(cached);
            setLoading(false);
        } else {
            setLoading(true);
        }
        setError("");

        try {
            const data = selectedStoreId
                ? await getOrdersByStore(selectedStoreId)
                : await getAllOrders();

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
        if (
            !isPlatformSuperAdmin &&
            !selectedStoreId
        ) {
            setSales([]);
            return;
        }

        loadSales();

    }, [
        isPlatformSuperAdmin,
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


   if (!isPlatformSuperAdmin && !selectedStoreId) {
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

                {isPlatformSuperAdmin && (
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
                {isPlatformSuperAdmin && (
                    <label className="sales-field sales-field-store">
                        <span>Store</span>
                        <select
                            value={selectedStoreId}
                            onChange={(e) => setSelectedStoreId(e.target.value)}
                        >
                            <option value="">All Stores</option>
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
                        isPlatformSuperAdmin={isPlatformSuperAdmin}
                        selectedStoreId={selectedStoreId}
                        onViewInvoice={handleViewInvoice}
                        onDownloadInvoice={(orderId) => navigate(`invoice/${orderId}?download=1`)}
                        onEditInvoice={(orderId) => navigate(`edit/${orderId}`)}
                        onDeleteInvoice={handleDeleteInvoice}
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
