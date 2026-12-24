import { useCallback, useEffect, useState } from "react";
import { IndianRupee, ReceiptText, TrendingUp, UsersRound } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import SelectStoreNotice from "../../components/SelectStoreNotice";
import DataTable from "../../components/ui/DataTable";
import { ErrorState, PageSkeleton } from "../../components/ui/StateViews";
import Kpi from "../../owner/components/simple/Kpi";
import { getCustomerReport, getCustomerList } from "../../services/reportService";
import { ReportPage, useReportsBase } from "../components/ReportParts";
import { rupees } from "../components/reportFormat";

export default function CustomerReportPage() {
    const base = useReportsBase();
    const [searchParams] = useSearchParams();
    const { activeStoreId } = useAuth();
    const storeId = searchParams.get("storeId") || activeStoreId;
    const [report, setReport] = useState(null);
    const [customers, setCustomers] = useState([]);
    const [error, setError] = useState("");
    const [search, setSearch] = useState("");

    const load = useCallback(async () => {
        // P3 (M4): store-specific report; nothing is loaded without a validated store.
        if (!storeId) return;
        setError("");
        setReport(null);
        try {
            const [reportData, customerData] = await Promise.all([getCustomerReport(storeId), getCustomerList(storeId)]);
            setReport(reportData);
            setCustomers(Array.isArray(customerData) ? customerData : []);
        } catch (failure) {
            console.error("Customer report load failed:", failure);
            setError("Failed to load customer report. Please try again.");
        }
    }, [storeId]);
    useEffect(() => { load(); }, [load]);

    if (!storeId) return <SelectStoreNotice message="Choose a store at the top of the page to view its customer report." />;

    const text = search.trim().toLowerCase();
    const shown = customers.filter((c) => [c.customerName, c.phone].some((v) => (v ?? "").toLowerCase().includes(text)));
    const columns = [
        { key: "customerName", header: "Customer", render: (c) => <Link to={`${base}/customers/${c.customerId}`}>{c.customerName}</Link> },
        { key: "phone", header: "Phone" },
        { key: "totalOrders", header: "Orders", align: "right", render: (c) => c.totalOrders ?? 0 },
        { key: "totalPurchaseAmount", header: "Bought", align: "right", render: (c) => rupees(c.totalPurchaseAmount) },
    ];

    let body = <PageSkeleton />;
    if (error) body = <ErrorState message={error} onRetry={load} />;
    else if (report)
        body = (
            <>
                <div className="kpis">
                    <Kpi icon={IndianRupee} tone="blue" label="Total bought" value={rupees(report.totalPurchaseAmount)} note="By all customers" />
                    <Kpi icon={UsersRound} tone="violet" label="Customers" value={report.totalCustomers ?? 0} note="In this store" />
                    <Kpi icon={ReceiptText} tone="green" label="Orders" value={report.totalOrders ?? 0} note="From all customers" />
                    <Kpi icon={TrendingUp} tone="violet" label="Average per customer" value={rupees(customers.length ? Math.round(report.totalPurchaseAmount / customers.length) : 0)} note={`Total bought ÷ ${customers.length} who bought`} />
                </div>
                <section className="panel">
                    <header><h2>Customers</h2><span>{shown.length}</span></header>
                    <div className="rp-tools"><input type="search" aria-label="Search customers" placeholder="Search name or phone" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
                    <DataTable columns={columns} rows={shown} rowKey={(c) => c.customerId} emptyMessage="No customers found" label="Customers" />
                </section>
            </>
        );
    return <ReportPage title="Customer report" note="Who buys, and how much" printable={Boolean(report)}>{body}</ReportPage>;
}
