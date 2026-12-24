import { useCallback, useEffect, useState } from "react";
import { CalendarDays, IndianRupee, ReceiptText, TrendingUp, WalletCards } from "lucide-react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import SelectStoreNotice from "../../components/SelectStoreNotice";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import { ErrorState, PageSkeleton } from "../../components/ui/StateViews";
import Kpi from "../../owner/components/simple/Kpi";
import { getCustomerDues, searchCustomersByStore } from "../../services/customerService";
import { getCustomerDetails, getCustomerOrderHistory } from "../../services/reportService";
import EditCustomerDialog from "../components/EditCustomerDialog";
import { ReportPage, useReportsBase } from "../components/ReportParts";
import { reportDate, rupees } from "../components/reportFormat";
import "./CustomersPage.css";

const PER_PAGE = 10;

function mostUsedPayment(orders) {
    const times = {};
    orders.forEach(({ paymentMethod }) => { if (paymentMethod) times[paymentMethod] = (times[paymentMethod] ?? 0) + 1; });
    return Object.entries(times).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "—";
}

export default function CustomerDetailsPage() {
    const { id } = useParams();
    const location = useLocation();
    const base = useReportsBase();
    // The report API needs the store: the one named in the link, else the active store.
    const [searchParams] = useSearchParams();
    const { activeStoreId, hasPermission } = useAuth();
    const storeId = searchParams.get("storeId") || activeStoreId;

    const [customer, setCustomer] = useState(null);
    const [orders, setOrders] = useState([]);
    const [error, setError] = useState("");
    // The saved record and dues need CUSTOMERS.VIEW; the report itself does not.
    const [record, setRecord] = useState(null);
    const [due, setDue] = useState(null);
    const [editing, setEditing] = useState(false);
    const [search, setSearch] = useState("");
    const [page, setPage] = useState(1);

    const loadData = useCallback(async () => {
        if (!storeId) return;
        setError("");
        setCustomer(null);
        setRecord(null);
        setDue(null);
        try {
            const [details, history] = await Promise.all([getCustomerDetails(id, storeId), getCustomerOrderHistory(id, storeId)]);
            setCustomer(details);
            setOrders(Array.isArray(history) ? history : []);
            const [saved, dues] = await Promise.all([
                searchCustomersByStore(storeId, details.phone || "").catch(() => []),
                getCustomerDues(storeId).catch(() => null),
            ]);
            setRecord(saved.find((row) => String(row.id) === String(id)) || null);
            setDue(dues ? dues[id] || 0 : null);
        } catch (failure) {
            console.error("CustomerDetailsPage load error:", failure);
            setError(failure.response?.status === 404 ? "This customer has no orders in this store yet." : "Failed to load customer details. Please try again.");
        }
    }, [id, storeId]);
    useEffect(() => { loadData(); }, [loadData]);

    if (!storeId) return <SelectStoreNotice message="Choose a store at the top of the page to see this customer." />;

    const back = { to: location.state?.from || `${base}/customers`, label: "Back" };
    if (error) return <ReportPage title="Customer" back={back} printable={false}><ErrorState message={error} onRetry={loadData} /></ReportPage>;
    if (!customer) return <ReportPage title="Customer" back={back} printable={false}><PageSkeleton /></ReportPage>;

    const total = Number(customer.totalPurchaseAmount ?? 0);
    const count = Number(customer.totalOrders ?? 0);
    const newest = [...orders].sort((a, b) => new Date(b.orderDate) - new Date(a.orderDate));
    const biggest = Math.max(0, ...orders.map((o) => Number(o.totalAmount ?? 0)));

    const text = search.trim().toLowerCase();
    const found = newest.filter((o) => String(o.orderId).includes(text) || (o.paymentMethod ?? "").toLowerCase().includes(text));
    const pages = Math.max(1, Math.ceil(found.length / PER_PAGE));
    const current = Math.min(page, pages);
    const invoices = base.replace("/reports", "/sales/invoice");
    const columns = [
        { key: "orderId", header: "Bill", render: (o) => <Link to={`${invoices}/${o.orderId}`}>INV-{String(o.orderId).padStart(6, "0")}</Link> },
        { key: "orderDate", header: "Date", render: (o) => reportDate(o.orderDate) },
        { key: "paymentMethod", header: "Paid by" },
        { key: "totalAmount", header: "Amount", align: "right", render: (o) => rupees(o.totalAmount) },
    ];

    return (
        <ReportPage title={customer.customerName || "Customer"} note={[customer.phone, customer.address].filter(Boolean).join(", ") || "Customer"} back={back}
            actions={record && hasPermission("CUSTOMERS.UPDATE") && <Button variant="secondary" onClick={() => setEditing(true)}>Edit customer</Button>}>
            <div className="kpis">
                {due !== null && <Kpi icon={WalletCards} tone="amber" label="Dues" value={rupees(due)} note={due > 0 ? "Not paid yet" : "Nothing to collect"} />}
                <Kpi icon={IndianRupee} tone="blue" label="Total bought" value={rupees(total)} note={`Biggest bill ${rupees(biggest)}`} />
                <Kpi icon={ReceiptText} tone="green" label="Bills" value={count} note={`Mostly pays by ${mostUsedPayment(orders)}`} />
                <Kpi icon={TrendingUp} tone="violet" label="Average bill" value={rupees(count ? Math.round(total / count) : 0)} note="Total bought ÷ bills" />
                <Kpi icon={CalendarDays} tone="violet" label="Last bill" value={reportDate(newest[0]?.orderDate)} note="Most recent" />
            </div>
            <section className="panel">
                <header><h2>Bills</h2><span>{found.length}</span></header>
                <div className="rp-tools"><input type="search" aria-label="Search bills" placeholder="Search bill number or payment" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></div>
                <DataTable columns={columns} rows={found.slice((current - 1) * PER_PAGE, current * PER_PAGE)} rowKey={(o) => o.orderId} emptyMessage="No bills found" label="Bills" />
                {pages > 1 && (
                    <div className="rp-foot">
                        <span>Page {current} of {pages}</span>
                        <Button small variant="secondary" disabled={current === 1} onClick={() => setPage(current - 1)}>Previous</Button>
                        <Button small variant="secondary" disabled={current === pages} onClick={() => setPage(current + 1)}>Next</Button>
                    </div>
                )}
            </section>
            {editing && <EditCustomerDialog customer={record} storeId={storeId} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); loadData(); }} />}
        </ReportPage>
    );
}
