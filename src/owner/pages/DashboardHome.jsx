import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Boxes, Building2, CalendarCheck, ChevronLeft, ChevronRight, IndianRupee, Package, RefreshCw, Search, ShoppingBag, TrendingUp, Users } from "lucide-react";
import { useAuth } from "../../auth/AuthContext";
import SelectStoreNotice from "../../components/SelectStoreNotice";
import { getDashboard, getStoreDashboard, getStorePerformance } from "../../services/dashboardService";
import { listMyMemberships } from "../../services/organizationService";
import { count } from "../../utils/count";
import useLoad from "../components/organizations/useLoad";
import MyPlatformScopePanel from "../components/platformAdmins/MyPlatformScopePanel";
import StoreQuickActions from "../components/simple/StoreQuickActions";
import "./DashboardHome.css";

const number = (value) => Number(value || 0).toLocaleString("en-IN");
const money = (value) => `₹${Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

const isPrimaryAdminIn = (memberships) =>
  (memberships || []).some((m) => m?.status === "ACTIVE" && m.isPrimaryAdmin === true);

export default function DashboardHome() {
  const { user, hasPermission, activeStoreId, accessibleStores, platformScope } = useAuth();
  // P1: no legacy role-name identity. Cross-store performance is shown to the Platform Owner, and to a
  // Platform Admin whose backend-resolved scope (/platform-admins/me/scope) reaches stores and who
  // holds DASHBOARD.VIEW; the backend aggregates only over that scope and enforces it.
  const isPlatformOwner = user?.platformOwner === true;
  // AuthContext already loaded it, and the route shows this page only once it has. It is null for the
  // Platform Owner and when it could not be loaded.
  const ownScope = isPlatformOwner ? null : platformScope;
  // A Primary Admin compares all stores of their organization; the server sends only those.
  // The sign-in answer can be out of date, so it is asked again, but only of someone it can be true for: a
  // Primary Admin always holds ORG_REPORTS.VIEW in their organization. Holding it does not make one.
  const wasPrimaryAdmin = isPrimaryAdminIn(user?.organizationMemberships);
  const hasPlatformStores = (ownScope?.stores?.length || 0) > 0;
  const askPrimaryAdmin = !isPlatformOwner && !hasPlatformStores
    && (wasPrimaryAdmin || hasPermission?.("ORG_REPORTS.VIEW") === true);
  const loadPrimaryAdmin = useCallback(
    async () => askPrimaryAdmin && isPrimaryAdminIn(await listMyMemberships()),
    [askPrimaryAdmin]
  );
  const primaryAdmin = useLoad(loadPrimaryAdmin);
  const checkingPrimaryAdmin = askPrimaryAdmin && primaryAdmin.loading;
  const isPrimaryAdmin = primaryAdmin.error ? wasPrimaryAdmin : primaryAdmin.data === true;
  // Who gets the comparison; the permission itself is always DASHBOARD.VIEW in the open store.
  const canViewStorePerformance = hasPermission?.("DASHBOARD.VIEW") === true
    && (isPlatformOwner || isPrimaryAdmin || hasPlatformStores);
  const [dashboard, setDashboard] = useState(null);
  const [stores, setStores] = useState([]);
  // The store chosen in the top bar; store-level totals need the store performance view.
  const selectedStoreId = canViewStorePerformance && activeStoreId != null ? String(activeStoreId) : "";
  const [storeDashboard, setStoreDashboard] = useState(null);
  const [storeLoading, setStoreLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [sort, setSort] = useState("revenue");
  const [page, setPage] = useState(0);
  const pageSize = 10;

  const loadDashboard = useCallback(async () => {
    if (checkingPrimaryAdmin) return;
    setLoading(true);
    setError("");
    try {
      // P3 (M4): totals are loaded only for the validated active store.
      const dashboardData = activeStoreId != null ? await getDashboard(activeStoreId) : null;
      setDashboard(dashboardData);
      if (canViewStorePerformance) {
        try {
          const storeData = await getStorePerformance();
          setStores(Array.isArray(storeData) ? storeData : []);
        } catch (storeError) {
          setError(storeError.response?.data?.message || "Dashboard totals loaded, but store performance is unavailable.");
        }
      } else {
        setStores([]);
      }
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to load dashboard data.");
    } finally { setLoading(false); }
  }, [checkingPrimaryAdmin, canViewStorePerformance, activeStoreId]);

  useEffect(() => { loadDashboard(); }, [loadDashboard]);
  useEffect(() => { setPage(0); }, [search, type, sort]);
  useEffect(() => {
    setStoreDashboard(null);
    if (!selectedStoreId) {
      setStoreLoading(false);
      return undefined;
    }
    let cancelled = false;
    setStoreLoading(true);
    setError("");
    getStoreDashboard(selectedStoreId)
      .then((data) => { if (!cancelled) setStoreDashboard(data); })
      .catch((requestError) => {
        if (!cancelled) setError(requestError.response?.data?.message || "Unable to load the selected store dashboard.");
      })
      .finally(() => { if (!cancelled) setStoreLoading(false); });
    return () => { cancelled = true; };
  }, [selectedStoreId]);

  const filteredStores = useMemo(() => {
    const query = search.trim().toLowerCase();
    return stores.filter((store) => (!type || store.storeType === type) && (!query ||
      [store.storeName, store.storeCode, store.storeType].some((value) => String(value ?? "").toLowerCase().includes(query))))
      .slice()
      .sort((left, right) => Number(right[sort] || 0) - Number(left[sort] || 0));
  }, [search, sort, stores, type]);
  const pageCount = Math.max(1, Math.ceil(filteredStores.length / pageSize));
  const visibleStores = filteredStores.slice(page * pageSize, page * pageSize + pageSize);

  const organizationCards = dashboard ? [
    { label: "Total sales", value: money(dashboard.totalRevenue), icon: IndianRupee, tone: "blue" },
    { label: "Today's sales", value: money(dashboard.todaySales), icon: TrendingUp, tone: "green" },
    { label: "Today's bills", value: number(dashboard.todayOrders), icon: CalendarCheck, tone: "cyan" },
    { label: "Customers", value: number(dashboard.totalCustomers), icon: Users, tone: "cyan" },
    { label: "Store inventory items", value: number(dashboard.inventoryItems), icon: Package, tone: "violet" },
    { label: "Stock quantity", value: number(dashboard.stockQuantity), icon: Boxes, tone: "indigo" },
    { label: "Inventory selling value", value: money(dashboard.inventoryValue), icon: ShoppingBag, tone: "orange" },
    { label: "Low stock", value: number(dashboard.lowStockItems), icon: AlertTriangle, tone: "orange" },
    { label: "Out of stock", value: number(dashboard.outOfStockItems), icon: AlertTriangle, tone: "red" },
  ] : [];
  const storeCards = storeDashboard ? [
    { label: "Total sales", value: money(storeDashboard.revenue), icon: IndianRupee, tone: "blue" },
    { label: "Today's sales", value: money(storeDashboard.todayEarnings), icon: TrendingUp, tone: "green" },
    { label: "Today's bills", value: number(storeDashboard.todayOrders), icon: CalendarCheck, tone: "cyan" },
    { label: "Bills", value: number(storeDashboard.totalOrders), icon: ShoppingBag, tone: "green" },
    { label: "Customers", value: number(storeDashboard.totalCustomers), icon: Users, tone: "cyan" },
    { label: "Store inventory items", value: number(storeDashboard.inventoryItems), icon: Package, tone: "violet" },
    { label: "Stock quantity", value: number(storeDashboard.stockQuantity), icon: Boxes, tone: "indigo" },
    { label: "Inventory selling value", value: money(storeDashboard.inventoryValue), icon: Building2, tone: "orange" },
    { label: "Low stock", value: number(storeDashboard.lowStockItems), icon: AlertTriangle, tone: "orange" },
    { label: "Out of stock", value: number(storeDashboard.outOfStockItems), icon: AlertTriangle, tone: "red" },
  ] : [];
  const cards = storeDashboard ? storeCards : organizationCards;
  // Both totals views are for the one store chosen in the top bar.
  const storeName = storeDashboard?.storeName
    || (accessibleStores || []).find((store) => String(store.id) === String(activeStoreId))?.storeName;

  return <section className="erp-dashboard">
    <header className="erp-dashboard__header"><div><span>{activeStoreId != null ? "Store overview" : "Dashboard"}</span><h1>{storeName || "Dashboard"}</h1><p>{storeDashboard ? `${storeDashboard.storeCode || "No store code"} | ${storeDashboard.storeType?.replaceAll("_", " ") || "Store"}` : activeStoreId != null ? "Live totals for this store." : "Choose a store to see its totals."}</p></div><div className="erp-dashboard__actions"><button type="button" title="Refresh dashboard" onClick={loadDashboard} disabled={loading || storeLoading}><RefreshCw size={16} className={loading || storeLoading ? "is-spinning" : ""} />Refresh</button></div></header>
    <StoreQuickActions />
    {error && <div className="erp-dashboard__error">{error}</div>}
    <MyPlatformScopePanel scope={ownScope} />
    {loading && !dashboard ? <div className="erp-dashboard__state">Loading dashboard...</div> : <>
      {storeLoading ? <div className="erp-dashboard__state">Loading store dashboard...</div> : (!selectedStoreId && activeStoreId == null) ? <SelectStoreNotice message="Choose a store at the top of the page to view its dashboard totals." /> : <div className="erp-dashboard__kpis">{cards.map(({ label, value, icon: Icon, tone }) => <article className={`erp-kpi erp-kpi--${tone}`} key={label}><div className="erp-kpi__icon"><Icon size={19} /></div><div><span>{label}</span><strong>{value}</strong></div></article>)}</div>}
      {Number(storeDashboard?.outOfStockItems ?? dashboard?.outOfStockItems) > 0 && (
        <div className="erp-dashboard__focus"><div><span>Inventory attention</span><strong>{count(Number(storeDashboard?.outOfStockItems ?? dashboard?.outOfStockItems) || 0, "product")} out of stock</strong><p>{storeDashboard ? `Stock alerts for ${storeDashboard.storeName}.` : "Open Inventory to review affected stores and receive stock."}</p></div><AlertTriangle size={23} /></div>
      )}
      {canViewStorePerformance && !storeDashboard && <section className="store-performance">
        <header><div><h2>Store performance</h2><p>Sales and inventory health by active store.</p></div><span>{count(filteredStores.length, "store")}</span></header>
        <div className="store-performance__tools"><label><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search store or code" /></label><select value={type} onChange={(event) => setType(event.target.value)}><option value="">All store types</option>{[...new Set(stores.map((store) => store.storeType).filter(Boolean))].map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</select><div className="store-performance__rank" aria-label="Sort stores by metric"><span>Sort stores by</span>{[{ key: "revenue", label: "Sales" }, { key: "totalOrders", label: "Bills" }, { key: "totalStock", label: "Stock" }, { key: "inventoryValue", label: "Inventory value" }, { key: "outOfStockItems", label: "Out of stock" }].map((metric) => <button type="button" key={metric.key} className={sort === metric.key ? "is-active" : ""} onClick={() => setSort(metric.key)}>{metric.label}</button>)}</div></div>
        <div className="store-performance__table-wrap"><table><thead><tr><th>Store</th><th>Type</th><th>Bills</th><th>Sales</th><th>Not paid</th><th>Selling Value</th><th>Stock Qty</th><th>Low Stock</th><th>Out of Stock</th></tr></thead><tbody>{visibleStores.map((store) => <tr key={store.storeId}><td><strong>{store.storeName}</strong><small>{store.storeCode || "-"}</small></td><td><span className="store-type-badge">{store.storeType?.replaceAll("_", " ") || "-"}</span></td><td>{number(store.totalOrders)}</td><td><strong>{money(store.revenue)}</strong></td><td className={Number(store.unpaidAmount) > 0 ? "is-warning" : ""}>{money(store.unpaidAmount)}</td><td>{money(store.inventoryValue)}</td><td>{number(store.totalStock)}</td><td className={Number(store.lowStockItems) > 0 ? "is-warning" : ""}>{number(store.lowStockItems)}</td><td className={Number(store.outOfStockItems) > 0 ? "is-danger" : ""}>{number(store.outOfStockItems)}</td></tr>)}{!visibleStores.length && <tr><td colSpan="9" className="store-performance__empty">No stores match these filters.</td></tr>}</tbody></table></div>
        <footer><span>{filteredStores.length ? `${page * pageSize + 1}-${Math.min((page + 1) * pageSize, filteredStores.length)} of ${filteredStores.length}` : "0 stores"}</span><div><button title="Previous page" disabled={page === 0} onClick={() => setPage((current) => current - 1)}><ChevronLeft size={15} /></button><strong>{page + 1} / {pageCount}</strong><button title="Next page" disabled={page + 1 >= pageCount} onClick={() => setPage((current) => current + 1)}><ChevronRight size={15} /></button></div></footer>
      </section>}
    </>}
  </section>;
}
