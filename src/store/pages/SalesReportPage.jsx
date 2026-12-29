import { useEffect, useRef, useState, useCallback } from "react";
import { Download, IndianRupee, ReceiptText, TrendingUp, UsersRound } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import SelectStoreNotice from "../../components/SelectStoreNotice";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import { ErrorState, PageSkeleton } from "../../components/ui/StateViews";
import Kpi from "../../owner/components/simple/Kpi";
import { ReportPage, ReportTabs } from "../components/ReportParts";
import { reportDate as fmtDate, rupees as fmt } from "../components/reportFormat";
import {
  getSalesReport,
  getSalesOrders,
  getTopProducts,
  getTopCategories,
  getTopBrands,
  getTopVehicles,
} from "../../services/reportService";

// ── Helpers ──────────────────────────────────────────────
// The date on this computer. toISOString() would give the UTC date, a day early in India until 5:30 am.
const dayStr = (d) => d.toLocaleDateString("en-CA");
function todayStr()       { return dayStr(new Date()); }
function firstOfMonthStr(){ const d = new Date(); d.setDate(1); return dayStr(d); }

function getQuickRange(label) {
  const now  = new Date();
  const fmt0 = dayStr;
  switch (label) {
    case "Today":      return { from: fmt0(now), to: fmt0(now) };
    case "Yesterday":  { const d = new Date(now); d.setDate(d.getDate() - 1); return { from: fmt0(d), to: fmt0(d) }; }
    case "This Week":  { const m = new Date(now); m.setDate(now.getDate() - ((now.getDay() + 6) % 7)); return { from: fmt0(m), to: fmt0(now) }; }
    case "This Month": return { from: fmt0(new Date(now.getFullYear(), now.getMonth(), 1)), to: fmt0(now) };
    default:           return null;
  }
}

function downloadReport({ salesReport, salesOrders, topProducts, topCategories, topBrands, period }) {
  const rows = salesOrders.slice(0, 50).map(o =>
    `<tr>
      <td>${invoiceNo(o)}</td>
      <td>${fmtDate(o.orderDate)}</td>
      <td>${o.customerName ?? "—"}</td>
      <td>${o.phone ?? "—"}</td>
      <td>${fmt(o.totalAmount)}</td>
      <td>${paidBy(o)}</td>
    </tr>`
  ).join("");

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Sales Report</title></head><body>
    <h1>Sales Report</h1>
    <p>Dates: ${period}</p>
    <p>Generated: ${fmtDate(new Date())}</p>
    <h2>Summary</h2>
    <table border="1" cellpadding="6">
      <tr><th>Total Orders</th><th>Total Revenue</th><th>Avg Order Value</th><th>Customers</th></tr>
      <tr>
        <td>${salesReport?.totalOrders ?? 0}</td>
        <td>${fmt(salesReport?.totalRevenue)}</td>
        <td>${salesReport?.totalOrders > 0 ? fmt(Math.round((salesReport.totalRevenue ?? 0) / salesReport.totalOrders)) : "₹0"}</td>
        <td>${salesReport?.totalCustomers ?? 0}</td>
      </tr>
    </table>
    <h2>Sales Orders (top 50)</h2>
    <table border="1" cellpadding="6">
      <thead><tr><th>Invoice</th><th>Date</th><th>Customer</th><th>Mobile</th><th>Amount</th><th>Payment</th></tr></thead>
      <tbody>${rows || "<tr><td colspan='6'>No orders found</td></tr>"}</tbody>
    </table>
    <h2>Top Products</h2>
    <table border="1" cellpadding="6">
      <thead><tr><th>#</th><th>Product</th><th>Qty Sold</th><th>Revenue</th></tr></thead>
      <tbody>${topProducts.slice(0, 10).map((p, i) => `<tr><td>${i + 1}</td><td>${p.productName}</td><td>${p.quantitySold}</td><td>${fmt(p.revenue)}</td></tr>`).join("") || "<tr><td colspan='4'>No data</td></tr>"}</tbody>
    </table>
    <h2>Top Categories</h2>
    <table border="1" cellpadding="6">
      <thead><tr><th>#</th><th>Category</th><th>Qty Sold</th><th>Revenue</th></tr></thead>
      <tbody>${topCategories.slice(0, 10).map((c, i) => `<tr><td>${i + 1}</td><td>${c.categoryName}</td><td>${c.quantitySold}</td><td>${fmt(c.revenue)}</td></tr>`).join("") || "<tr><td colspan='4'>No data</td></tr>"}</tbody>
    </table>
    <h2>Top Brands</h2>
    <table border="1" cellpadding="6">
      <thead><tr><th>#</th><th>Brand</th><th>Qty Sold</th><th>Revenue</th></tr></thead>
      <tbody>${topBrands.slice(0, 10).map((b, i) => `<tr><td>${i + 1}</td><td>${b.brandName}</td><td>${b.quantitySold}</td><td>${fmt(b.revenue)}</td></tr>`).join("") || "<tr><td colspan='4'>No data</td></tr>"}</tbody>
    </table>
  </body></html>`;

  const blob = new Blob([html], { type: "text/html" });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement("a");
  a.href     = url;
  a.download = `Sales_Report_${todayStr()}.html`;
  a.click();
  URL.revokeObjectURL(url);
}

// ── Constants ─────────────────────────────────────────────
const QUICK_RANGES  = ["Today", "Yesterday", "This Week", "This Month"];
const ITEMS_PER_PAGE = 10;
const TABS = [["orders", "Bills"], ["products", "Parts"], ["categories", "Categories"], ["brands", "Brands"], ["vehicles", "Vehicles"]];
const invoiceNo = (order) => `INV-${String(order.orderId).padStart(6, "0")}`;
const DUE_LABELS = { UNPAID: "Unpaid", PARTIALLY_PAID: "Partially Paid" };
const paidBy = (order) => DUE_LABELS[order.paymentStatus]
  || (Number(order.balanceAmount) > 0 ? "Not fully paid" : order.paymentMethod || "Not set");
const ORDER_COLUMNS = [
  { key: "invoice", header: "Bill", render: invoiceNo },
  { key: "orderDate", header: "Date", render: (o) => fmtDate(o.orderDate) },
  { key: "customerName", header: "Customer" },
  { key: "phone", header: "Phone" },
  { key: "paymentMethod", header: "Paid by", render: paidBy },
  { key: "totalAmount", header: "Amount", align: "right", render: (o) => fmt(o.totalAmount) },
];
const bestColumns = (nameKey, header) => [
  { key: nameKey, header },
  { key: "quantitySold", header: "Sold", align: "right", render: (r) => r.quantitySold ?? 0 },
  { key: "revenue", header: "Sales", align: "right", render: (r) => fmt(r.revenue) },
];

// ── Main Component ────────────────────────────────────────
export default function SalesReportPage() {
  const [searchParams] = useSearchParams();
  const { activeStoreId } = useAuth();
  const storeId        = searchParams.get("storeId") || activeStoreId;

  const [salesReport,   setSalesReport]   = useState({ totalOrders: 0, totalRevenue: 0, totalCustomers: 0 });
  const [salesOrders,   setSalesOrders]   = useState([]);
  const [topProducts,   setTopProducts]   = useState([]);
  const [topCategories, setTopCategories] = useState([]);
  const [topBrands,     setTopBrands]     = useState([]);
  const [topVehicles,   setTopVehicles]   = useState([]);
  const [loading,       setLoading]       = useState(true);
  const [loadedStore,   setLoadedStore]   = useState(null);
  const latestLoad = useRef(0);
  const [error,         setError]         = useState(null);

  const [fromDate,    setFromDate]    = useState(firstOfMonthStr);
  const [toDate,      setToDate]      = useState(todayStr);
  const [activeQuick, setActiveQuick] = useState("This Month");
  const [search,      setSearch]      = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [activeTab,   setActiveTab]   = useState("orders");

  const fetchAll = useCallback(async () => {
    // P3 (M4): no request without an explicit, validated store.
    if (!storeId) {
      setLoading(false);
      setError(null);
      return;
    }
    // Dates can change faster than the server answers; only the newest answer is shown.
    const load = ++latestLoad.current;
    const dates = { from: fromDate || undefined, to: toDate || undefined };
    setLoading(true);
    setError(null);
    try {
      const [report, orders, products, categories, brands, vehicles] = await Promise.all([
        getSalesReport(storeId, dates),
        getSalesOrders(storeId, dates),
        getTopProducts(storeId, dates),
        getTopCategories(storeId, dates),
        getTopBrands(storeId, dates),
        getTopVehicles(storeId, dates),
      ]);
      if (load !== latestLoad.current) return;
      setSalesReport(report);
      setSalesOrders(orders);
      setTopProducts(products);
      setTopCategories(categories);
      setTopBrands(brands);
      setTopVehicles(vehicles);
      setLoadedStore(storeId);
    } catch (err) {
      if (load !== latestLoad.current) return;
      console.error(err);
      setError("Failed to load Sales Report. Please try again.");
    } finally {
      if (load === latestLoad.current) setLoading(false);
    }
  }, [storeId, fromDate, toDate]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // ── Guards ──────────────────────────────────────────────
  if (!storeId) return <SelectStoreNotice message="Choose a store at the top of the page to view its sales report." />;
  // The full loading page is only for a new store; a date change keeps the page and its date boxes.
  if (loading && loadedStore !== storeId) return <ReportPage title="Sales report" note="Bills, income and best sellers" printable={false}><PageSkeleton /></ReportPage>;
  if (error) return <ReportPage title="Sales report" note="Bills, income and best sellers" printable={false}><ErrorState message={error} onRetry={fetchAll} /></ReportPage>;

  // ── Derived ─────────────────────────────────────────────
  const avgOrderValue = salesReport.totalOrders > 0
    ? Math.round(salesReport.totalRevenue / salesReport.totalOrders)
    : 0;

  const bestProduct  = topProducts[0]   ?? null;
  const bestBrand    = topBrands[0]     ?? null;
  const bestCategory = topCategories[0] ?? null;
  const bestVehicle  = topVehicles[0]   ?? null;

  // How the bills were paid
  const payMap = {};
  salesOrders.forEach(o => { const method = paidBy(o); payMap[method] = (payMap[method] ?? 0) + 1; });

  // Filtered + paginated orders
  const filteredOrders = salesOrders.filter(o => {
    const q    = search.toLowerCase();
    const nm   = (o.customerName ?? "").toLowerCase().includes(q);
    const inv  = invoiceNo(o).toLowerCase().includes(q);
    return nm || inv;
  });
  const period = activeQuick !== "Custom" ? activeQuick
    : `${fromDate ? fmtDate(fromDate) : "Start"} to ${toDate ? fmtDate(toDate) : "now"}`;

  const totalPages      = Math.max(1, Math.ceil(filteredOrders.length / ITEMS_PER_PAGE));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const pagedOrders     = filteredOrders.slice(
    (safeCurrentPage - 1) * ITEMS_PER_PAGE,
    safeCurrentPage * ITEMS_PER_PAGE
  );

  const best = [
    ["Best part", bestProduct, "productName"], ["Best brand", bestBrand, "brandName"],
    ["Best category", bestCategory, "categoryName"], ["Best vehicle", bestVehicle, "vehicleName"],
  ].filter(([, row, key]) => row?.[key]);
  const lists = {
    products: [topProducts, bestColumns("productName", "Part")],
    categories: [topCategories, bestColumns("categoryName", "Category")],
    brands: [topBrands, bestColumns("brandName", "Brand")],
    vehicles: [topVehicles, bestColumns("vehicleName", "Vehicle")],
  };
  const changeDates = (from, to, quick) => { setFromDate(from); setToDate(to); setActiveQuick(quick); setCurrentPage(1); };

  // ── Render ───────────────────────────────────────────────
  return (
    <ReportPage
      title="Sales report"
      note="Bills, income and best sellers"
      actions={<Button variant="secondary" onClick={() => downloadReport({ salesReport, salesOrders, topProducts, topCategories, topBrands, period })}><Download size={16} aria-hidden="true" /> Download</Button>}
    >
      <section className="panel" aria-label="Report dates">
        <header><h2>Dates</h2><span aria-live="polite">{loading ? "Loading…" : period}</span></header>
        <div className="rp-tools">
          <div className="seg" role="group" aria-label="Dates">
            {QUICK_RANGES.map(q => <button key={q} type="button" aria-pressed={activeQuick === q} onClick={() => { const range = getQuickRange(q); changeDates(range.from, range.to, q); }}>{q}</button>)}
          </div>
          <label>From <input type="date" value={fromDate} max={toDate || undefined} onChange={e => changeDates(e.target.value, toDate, "Custom")} /></label>
          <label>To <input type="date" value={toDate} min={fromDate || undefined} onChange={e => changeDates(fromDate, e.target.value, "Custom")} /></label>
        </div>
      </section>

      <div className="kpis" aria-busy={loading}>
        <Kpi icon={IndianRupee} tone="blue" label="Total sales" value={fmt(salesReport.totalRevenue)} note={salesReport.unpaidAmount > 0 ? `${fmt(salesReport.unpaidAmount)} not paid yet` : period} />
        <Kpi icon={ReceiptText} tone="green" label="Bills" value={salesReport.totalOrders ?? 0} note={period} />
        <Kpi icon={TrendingUp} tone="violet" label="Average bill" value={fmt(avgOrderValue)} note="Total sales ÷ bills" />
        <Kpi icon={UsersRound} tone="violet" label="Customers" value={salesReport.totalCustomers ?? 0} note="Who bought in these dates" />
      </div>

      {(best.length > 0 || Object.keys(payMap).length > 0) && (
        <div className="split">
          {best.length > 0 && (
            <section className="panel">
              <header><h2>Best sellers</h2><span>{period}</span></header>
              <dl className="rp-best">
                {best.map(([label, row, key]) => <div key={label}><dt>{label}</dt><dd>{row[key]}<small>{row.quantitySold ?? 0} sold, {fmt(row.revenue)}</small></dd></div>)}
              </dl>
            </section>
          )}
          {Object.keys(payMap).length > 0 && (
            <section className="panel">
              <header><h2>Paid by</h2><span>Bills</span></header>
              <dl className="rp-best">
                {Object.entries(payMap).map(([method, count]) => <div key={method}><dt>{method}</dt><dd>{count}</dd></div>)}
              </dl>
            </section>
          )}
        </div>
      )}

      <section className="panel">
        <header><h2>Details</h2></header>
        <ReportTabs tabs={TABS} active={activeTab} onChange={(key) => { setActiveTab(key); setCurrentPage(1); }} label="Sales details" />
        {activeTab === "orders" ? (
          <>
            <div className="rp-tools">
              <input type="search" aria-label="Search bills" placeholder="Search bill or customer" value={search} onChange={e => { setSearch(e.target.value); setCurrentPage(1); }} />
            </div>
            <DataTable columns={ORDER_COLUMNS} rows={pagedOrders} rowKey={(o) => o.orderId} emptyMessage="No bills in these dates" label="Bills" />
            <div className="rp-foot">
              <span>{filteredOrders.length} bills, page {safeCurrentPage} of {totalPages}</span>
              <Button small variant="secondary" disabled={safeCurrentPage === 1} onClick={() => setCurrentPage(safeCurrentPage - 1)}>Previous</Button>
              <Button small variant="secondary" disabled={safeCurrentPage === totalPages} onClick={() => setCurrentPage(safeCurrentPage + 1)}>Next</Button>
            </div>
          </>
        ) : (
          <DataTable columns={lists[activeTab][1]} rows={lists[activeTab][0].map((row, index) => ({ ...row, index }))} rowKey={(row) => row.index} emptyMessage="Nothing sold in these dates" label="Best sellers" />
        )}
      </section>
    </ReportPage>
  );
}
