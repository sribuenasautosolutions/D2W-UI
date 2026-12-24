import { useCallback, useEffect, useState } from "react";
import { IndianRupee, ReceiptText, Store } from "lucide-react";
import { useAuth } from "../../auth/AuthContext";
import DataTable from "../../components/ui/DataTable";
import { EmptyState, ErrorState, PageSkeleton } from "../../components/ui/StateViews";
import Kpi from "../../owner/components/simple/Kpi";
import { getStorePerformance } from "../../services/dashboardService";
import { ReportPage } from "../components/ReportParts";
import { rupees } from "../components/reportFormat";

const COLUMNS = [
    { key: "storeName", header: "Store", render: (s) => <span className="who"><span><b>{s.storeName}</b><small>{s.storeCode}</small></span></span> },
    { key: "totalOrders", header: "Orders", align: "right", render: (s) => s.totalOrders ?? 0 },
    { key: "revenue", header: "Sales", align: "right", render: (s) => rupees(s.revenue) },
    { key: "average", header: "Average bill", align: "right", render: (s) => rupees(s.totalOrders ? Math.round(s.revenue / s.totalOrders) : 0) },
    { key: "lowStockItems", header: "Low stock", align: "right", render: (s) => s.lowStockItems ?? 0 },
];

/** Sales of every store. The server sends only stores where this person may see the dashboard. */
export default function StoreWiseReportPage() {
    const { accessibleStores } = useAuth();
    const [rows, setRows] = useState(null);
    const [error, setError] = useState("");

    const load = useCallback(async () => {
        setError("");
        try {
            const data = await getStorePerformance();
            setRows([...(Array.isArray(data) ? data : [])].sort((a, b) => (b.revenue || 0) - (a.revenue || 0)));
        } catch (failure) {
            // 403 means no store where this person has a role with the dashboard.
            if (failure.response?.status === 403) setRows([]);
            else setError("Could not load the store sales. Please try again.");
        }
    }, []);
    useEffect(() => { load(); }, [load]);

    const total = (key) => (rows || []).reduce((sum, s) => sum + Number(s[key] || 0), 0);
    let body = <PageSkeleton />;
    if (error) body = <ErrorState message={error} onRetry={load} />;
    else if (rows?.length === 0) body = <EmptyState title="No store sales to show" message="You need a role in a store to see its sales." />;
    else if (rows)
        body = (
            <>
                <div className="kpis">
                    <Kpi icon={IndianRupee} tone="blue" label="Total sales" value={rupees(total("revenue"))} note="All time" />
                    <Kpi icon={ReceiptText} tone="green" label="Orders" value={total("totalOrders").toLocaleString("en-IN")} note="Paid and unpaid" />
                    <Kpi icon={Store} tone="violet" label="Stores shown" value={rows.length} note={`${accessibleStores?.length || rows.length} in total`} />
                </div>
                <section className="panel">
                    <header><h2>Sales of each store</h2></header>
                    <DataTable columns={COLUMNS} rows={rows} rowKey={(s) => s.storeId} label="Sales of each store" />
                </section>
            </>
        );
    return <ReportPage title="Stores report" note="All time, stores where you have a role" printable={Boolean(rows?.length)}>{body}</ReportPage>;
}
