import { useEffect, useState, useCallback } from "react";
import { Boxes, IndianRupee, PackageX, TrendingUp, TriangleAlert } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import SelectStoreNotice from "../../components/SelectStoreNotice";
import DataTable from "../../components/ui/DataTable";
import { ErrorState, PageSkeleton } from "../../components/ui/StateViews";
import Kpi from "../../owner/components/simple/Kpi";
import { ReportPage, ReportTabs } from "../components/ReportParts";
import { rupees, stockState } from "../components/reportFormat";
import {
  getInventoryReport,
  getInventoryItems,
  getLowStockItems,
  getStorePerformance,
  getProfitReport,
} from "../../services/inventoryService";

// ── Constants ─────────────────────────────────────────────
const TABS = [["inventory", "All parts"], ["lowstock", "Low stock"], ["out", "Out of stock"], ["stores", "Stores"]];
const status = (item) => { const [text, tone] = stockState(item.stockStatus, item.quantity); return <span className={`pill pill--${tone}`}>{text}</span>; };
const STOCK = [
  { key: "productName", header: "Part" },
  { key: "storeName", header: "Store" },
  { key: "quantity", header: "In stock", align: "right" },
  { key: "minimumStock", header: "Keep at least", align: "right" },
  { key: "stockStatus", header: "Status", render: status },
];
const STORES = [
  { key: "storeName", header: "Store" },
  { key: "totalOrders", header: "Orders", align: "right" },
  { key: "revenue", header: "Sales", align: "right", render: (s) => rupees(s.revenue) },
];

// ── Main Component ────────────────────────────────────────
export default function InventoryReportPage() {
  const [searchParams] = useSearchParams();
  const { activeStoreId } = useAuth();
  const storeId        = searchParams.get("storeId") || activeStoreId;

  const [inventoryReport,  setInventoryReport]  = useState(null);
  const [inventoryTotal, setInventoryTotal] = useState(0);
  const [inventoryItems,   setInventoryItems]   = useState([]);
  const [lowStockItems,    setLowStockItems]    = useState([]);
  const [storePerformance, setStorePerformance] = useState([]);
  const [profitReport,     setProfitReport]     = useState(null);

  const [loading,    setLoading]    = useState(true);
  const [error,      setError]      = useState(null);
  const [activeTab,  setActiveTab]  = useState("inventory");
  const [search,     setSearch]     = useState("");

  const fetchAll = useCallback(async () => {
    // The server only answers for one named store.
    if (!storeId) return;
    setLoading(true);
    setError(null);
    try {
      const [report, items, lowStock, stores, profit] = await
      Promise.all([
  getInventoryReport(storeId || undefined),
  getInventoryItems(storeId || undefined),
  getLowStockItems(storeId || undefined),
  getStorePerformance(storeId || undefined),
  getProfitReport(storeId || undefined),
]);

      setInventoryReport(report);
      // The server sends one page of parts: { content, totalElements }.
      setInventoryItems((items?.content ?? items ?? []).map((i) => ({ ...i, productName: i.itemName ?? i.productName })));
      setInventoryTotal(items?.totalElements ?? 0);
      setLowStockItems(Array.isArray(lowStock)   ? lowStock  : []);
      setStorePerformance(Array.isArray(stores)  ? stores    : []);
      setProfitReport(profit);
    } catch (err) {
      console.error("Inventory report load failed:", err);
      setError(err.response?.data?.message || "Failed to load inventory report. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [storeId]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // ── Guards ──────────────────────────────────────────────
  if (!storeId) return <SelectStoreNotice message="Choose a store at the top of the page to view its stock report." />;
  if (loading) return <ReportPage title="Stock report" note="Quantity, value and profit" printable={false}><PageSkeleton /></ReportPage>;
  if (error) return <ReportPage title="Stock report" note="Quantity, value and profit" printable={false}><ErrorState message={error} onRetry={fetchAll} /></ReportPage>;

  const matches = (item) => (item.productName ?? "").toLowerCase().includes(search.trim().toLowerCase());
  const lists = {
    inventory: [inventoryItems.filter(matches), STOCK, "No parts found"],
    lowstock: [lowStockItems.map((i) => ({ stockStatus: "LOW_STOCK", ...i, quantity: i.currentStock ?? i.quantity })).filter((i) => i.quantity > 0).filter(matches), STOCK, "No part is low in stock"],
    out: [inventoryItems.filter((i) => i.quantity === 0).filter(matches), STOCK, "No part is out of stock"],
    stores: [storePerformance, STORES, "No store sales yet"],
  };
  const [rows, columns, emptyMessage] = lists[activeTab];
  const profit = profitReport?.totalProfit ?? 0;
  const show = (value) => value ?? "—";

  // ── Render ───────────────────────────────────────────────
  return (
    <ReportPage title="Stock report" note="Quantity, value and profit">
      <div className="kpis">
        <Kpi icon={IndianRupee} tone="blue" label="Stock value" value={rupees(inventoryReport?.inventoryValue)} note={`Can sell for ${rupees(inventoryReport?.potentialSalesValue)}${inventoryReport?.unknownCostQuantity > 0 ? `. Not included: ${inventoryReport.unknownCostQuantity} pieces with unknown cost` : ""}`} />
        <Kpi icon={Boxes} tone="violet" label="Parts" value={show(inventoryReport?.totalProducts)} note={`${show(inventoryReport?.totalStockQuantity)} pieces in stock`} />
        {profitReport && <Kpi icon={TrendingUp} tone={profit >= 0 ? "green" : "amber"} label={profit >= 0 ? "Profit" : "Loss"} value={rupees(Math.abs(profit))} note={`Without GST: sales ${rupees(profitReport.totalRevenue)}, cost ${rupees(profitReport.totalCost)}`} />}
        {profitReport?.unknownCostSaleLines > 0 && <Kpi icon={TriangleAlert} tone="amber" label="Sales with unknown cost" value={rupees(profitReport.unknownCostRevenue)} note={`${profitReport.unknownCostSaleLines} sale ${profitReport.unknownCostSaleLines === 1 ? "line" : "lines"} without GST, not included in the profit`} />}
        <Kpi icon={TriangleAlert} tone="amber" label="Low stock" value={show(inventoryReport?.lowStockItems)} note="Buy these soon" />
        <Kpi icon={PackageX} tone="amber" label="Out of stock" value={show(inventoryReport?.outOfStockItems)} note="No pieces left" />
      </div>
      <section className="panel">
        <header><h2>Parts</h2><span>{inventoryTotal > inventoryItems.length && ["inventory", "out"].includes(activeTab) ? `Checked the first ${inventoryItems.length} of ${inventoryTotal} parts` : rows.length}</span></header>
        <ReportTabs tabs={TABS} active={activeTab} onChange={setActiveTab} label="Stock lists" />
        {activeTab !== "stores" && <div className="rp-tools"><input type="search" aria-label="Search parts" placeholder="Search part name" value={search} onChange={(e) => setSearch(e.target.value)} /></div>}
        <DataTable columns={columns} rows={rows.map((row, index) => ({ ...row, index }))} rowKey={(row) => row.index} emptyMessage={emptyMessage} label="Stock" />
      </section>
    </ReportPage>
  );
}
