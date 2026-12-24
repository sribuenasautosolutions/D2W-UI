import { useCallback, useEffect, useState } from "react";
import { PackageX, TriangleAlert } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import SelectStoreNotice from "../../components/SelectStoreNotice";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import { ErrorState, PageSkeleton } from "../../components/ui/StateViews";
import Kpi from "../../owner/components/simple/Kpi";
import { getLowStockReport, getLowStockItems } from "../../services/reportService";
import { ReportPage } from "../components/ReportParts";

const state = (stock) => (stock <= 0 ? "Out of stock" : "Low stock");

export default function LowStockReportPage() {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const { activeStoreId } = useAuth();
    const storeId = searchParams.get("storeId") || activeStoreId;
    const [error, setError] = useState("");
    const [report, setReport] = useState(null);
    const [items, setItems] = useState([]);

    const loadReport = useCallback(async () => {
        setError("");
        // P3 (M4): no request without an explicit, validated store.
        if (!storeId) return;
        try {
            const [reportData, itemData] = await Promise.all([getLowStockReport(storeId), getLowStockItems(storeId)]);
            setReport(reportData);
            setItems(Array.isArray(itemData) ? itemData : []);
        } catch (failure) {
            setError(failure.response?.data?.message || "Unable to load low-stock report.");
        }
    }, [storeId]);
    useEffect(() => { loadReport(); }, [loadReport]);

    if (!storeId) return <SelectStoreNotice message="Choose a store at the top of the page to view its low-stock report." />;

    const columns = [
        { key: "productName", header: "Part", render: (i) => <b className="font-medium">{i.productName || "—"}</b> },
        { key: "storeName", header: "Store" },
        { key: "currentStock", header: "In stock", align: "right" },
        { key: "minimumStock", header: "Keep at least", align: "right" },
        { key: "state", header: "Status", render: (i) => <span className="pill pill--amber">{state(i.currentStock)}</span> },
        {
            key: "act", header: "", align: "right",
            render: (i) => <Button small variant="secondary" onClick={() => navigate(`/store/inventory/products/${i.inventoryId}/manage?storeId=${storeId}&section=adjustment`)}>Adjust stock</Button>,
        },
    ];

    let body = <PageSkeleton />;
    if (error) body = <ErrorState message={error} onRetry={loadReport} />;
    else if (report)
        body = (
            <>
                <div className="kpis">
                    <Kpi icon={TriangleAlert} tone="amber" label="Low stock parts" value={report.lowStockItems ?? report.totalLowStockItems ?? items.length} note="Buy these soon" />
                    {report.outOfStockItems != null && <Kpi icon={PackageX} tone="amber" label="Out of stock" value={report.outOfStockItems} note="Buy these first" />}
                </div>
                <section className="panel">
                    <header><h2>Parts to buy</h2><span>{items.length}</span></header>
                    <DataTable columns={columns} rows={items} rowKey={(i) => i.inventoryId} emptyMessage="No part is low in stock" label="Low stock parts" />
                </section>
            </>
        );
    return <ReportPage title="Low stock report" note="Parts that are running out" printable={Boolean(report)}>{body}</ReportPage>;
}
