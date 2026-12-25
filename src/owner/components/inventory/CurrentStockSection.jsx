import { formatDate } from "../../../utils/formatDate";
import { useCallback, useEffect, useRef, useState, lazy, Suspense } from "react";
import { TableSkeleton } from "../../../components/ui/StateViews";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ArrowDown,
  ArrowUp,
  Boxes,
  Car,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Download,
  History,
  Layers3,
  MapPin,
  MoreVertical,
  Package,
  PackageSearch,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Upload,
  X,
} from "lucide-react";

import api from "../../../services/api";
import { getActiveStoresCached } from "../../../services/storeService";
import { useAuth } from "../../../auth/AuthContext";
import { costText } from "../../../utils/purchaseCost";
import {
  getCurrentStockPage,
  getLocalStockFilterOptions,
  getManagementBatches,
  getProductDetails,
  getProductLocations,
} from "../../../services/storeInventoryPanelService";

import OpeningStockManualEntry from "./OpeningStockManualEntry";
import FetchCompatibilityPanel from "./FetchCompatibilityPanel";
import BoodmoReviewSection from "./BoodmoReviewSection";
import { getStoreReviewItems } from "../../../services/boodmoReviewService";
const BulkUploadSection = lazy(() => import("./BulkUploadSection"));

import SelectStoreNotice from "../../../components/SelectStoreNotice";
import "./CurrentStockSection.css";

const TABS = [
  { id: "overview", label: "Overview", icon: PackageSearch },
  { id: "sale-history", label: "Sale History", icon: History },
  { id: "batches", label: "Batches", icon: Layers3 },
  { id: "locations", label: "Locations", icon: MapPin },
  { id: "fitment", label: "Vehicle Fitment", icon: Car },
];

const STATUS_OPTIONS = [
  { value: "", label: "All", dot: "" },
  { value: "IN_STOCK", label: "In stock", dot: "stock-dot-green" },
  { value: "LOW_STOCK", label: "Low stock", dot: "stock-dot-yellow" },
  { value: "OUT_OF_STOCK", label: "Out of stock", dot: "stock-dot-red" },
];

export const TOOLBAR_BUTTON =
  "h-10 inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 transition-colors";

const TOOLBAR_BUTTON_ACTIVE =
  "border-blue-400 bg-blue-50 text-blue-600 hover:bg-blue-50";

export function readUser() {
  try {
    return JSON.parse(localStorage.getItem("user")) || {};
  } catch {
    return {};
  }
}

export function display(value) {
  if (value === null || value === undefined || value === "") return "-";
  return value;
}

export function money(value) {
  if (value === null || value === undefined || value === "") return "-";
  const numericValue = Number(value);
  if (Number.isNaN(numericValue)) return "-";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(numericValue);
}

export function statusOf(item) {
  const quantity = Number(item?.quantity || 0);
  const minimumStock = Number(item?.minimumStock || 0);

  const statusKey =
    item?.stockStatus ||
    (quantity <= 0
      ? "OUT_OF_STOCK"
      : quantity <= minimumStock
        ? "LOW_STOCK"
        : "IN_STOCK");

  if (statusKey === "OUT_OF_STOCK") return { key: "out", label: "Out of stock" };
  if (statusKey === "LOW_STOCK") return { key: "low", label: "Low stock" };
  return { key: "in", label: "In stock" };
}

function errorMessage(error, fallbackMessage) {
  return error?.response?.data?.message || fallbackMessage;
}

function csvCell(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

// Validate the manually entered prices before submitting opening stock.
function defaultValidatePrices(row, errors) {
  (row.enteredPriceFields || []).forEach((field) => {
    if (!Number.isFinite(Number(row[field])) || Number(row[field]) <= 0)
      errors.push(`${field} must be greater than zero`);
  });
}

function SortIndicator({ active, direction }) {
  return (
    <span className="sort-indicator" aria-hidden="true">
      <ArrowUp size={11} className={active && direction === "ASC" ? "sort-arrow-active" : ""} />
      <ArrowDown size={11} className={active && direction === "DESC" ? "sort-arrow-active" : ""} />
    </span>
  );
}

export function InfoGrid({ rows, columns = 4 }) {
  return (
    <div className={`stock-info-grid stock-info-grid-${columns}`}>
      {rows.map(([label, value]) => (
        <div className="stock-field" key={label}>
          <span>{label}</span>
          <strong>{display(value)}</strong>
        </div>
      ))}
    </div>
  );
}

export const productManageRoute = (inventoryId, storeId, isPlatformSuperAdmin) => {
  const query = storeId ? `?storeId=${encodeURIComponent(storeId)}` : "";
  const base = isPlatformSuperAdmin ? "/owner" : "/store";
  return `${base}/inventory/products/${inventoryId}/manage${query}`;
};

export default function CurrentStockSection() {
  const navigate = useNavigate();
  const location = useLocation();
  const overview = location.state?.inventoryOverview;
  const { user, activeStoreId, hasPermission, hasPlatformStoreReach } = useAuth();

  const isSuperAdmin = user?.platformOwner === true || hasPlatformStoreReach;
  const canManage = hasPermission("INVENTORY.ADJUST");
  const canReviewVehicles = hasPermission("VEHICLES.MANAGE");

  const [stores, setStores] = useState([]);
  const [brands, setBrands] = useState([]);
  const [categories, setCategories] = useState([]);

  const [storeId, setStoreId] = useState(
    overview?.storeId || (activeStoreId != null ? String(activeStoreId) : "")
  );

  useEffect(() => {
    if (!overview?.storeId && activeStoreId != null) {
      setStoreId(String(activeStoreId));
      setPage(0);
    }
  }, [activeStoreId, overview?.storeId]);

  const [view, setView] = useState(overview ? "detail" : "table");

  const [result, setResult] = useState({
    content: [],
    totalElements: 0,
    totalPages: 1,
    number: 0,
    size: 20,
  });

  const [selectedId, setSelectedId] = useState(overview?.inventoryId || null);
  const [details, setDetails] = useState(null);

  const [batches, setBatches] = useState([]);
  const [locations, setLocations] = useState({ content: [], totalElements: 0 });
  const [saleHistory, setSaleHistory] = useState([]);
  const [vehicleFitment, setVehicleFitment] = useState([]);
  const [fitmentReload, setFitmentReload] = useState(0);
  // Vehicle Fitment tab: "fitments" or "review" (Boodmo rows that need a person), and the pending count from the backend.
  const [fitmentView, setFitmentView] = useState("fitments");
  const [reviewCount, setReviewCount] = useState(null);
  // Store-wide Boodmo review: rows of every product in the store that wait for a decision.
  const [storeReviewCount, setStoreReviewCount] = useState(null);
  useEffect(() => {
    setFitmentView("fitments");
    setReviewCount(null);
  }, [selectedId]);

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [brandFilter, setBrandFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(20);

  const [sortBy, setSortBy] = useState("lastStockUpdated");
  const [sortDirection, setSortDirection] = useState("DESC");

  const [tab, setTab] = useState("overview");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);

  const [importExportOpen, setImportExportOpen] = useState(false);
  const [addItemOpen, setAddItemOpen] = useState(false);

  const searchInputRef = useRef(null);
  const filtersRef = useRef(null);
  const importExportRef = useRef(null);

  /* Load stores for SUPER_ADMIN */
  useEffect(() => {
    if (!isSuperAdmin) return;
    getActiveStoresCached()
      .then(({ data }) => {
        setStores(Array.isArray(data?.content) ? data.content : Array.isArray(data) ? data : []);
      })
      .catch((e) => setError(errorMessage(e, "Unable to load stores.")));
  }, [isSuperAdmin]);

  /* Filter options come from local products stocked in the selected store. */
  useEffect(() => {
    let active = true;
    getLocalStockFilterOptions(storeId).then(data => {
      if (active) { setBrands(data.brands || []); setCategories(data.categories || []); }
    }).catch(() => {
      if (active) setError("Unable to load local product filters.");
    });
    return () => { active = false; };
  }, [storeId]);

  /* Click outside filters */
  useEffect(() => {
    const h = (event) => {
      if (filtersOpen && filtersRef.current && !filtersRef.current.contains(event.target)) {
        setFiltersOpen(false);
      }
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [filtersOpen]);

  /* Click outside kebab */
  useEffect(() => {
    const h = (event) => {
      if (importExportOpen && importExportRef.current && !importExportRef.current.contains(event.target)) {
        setImportExportOpen(false);
      }
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [importExportOpen]);

  /* Ctrl+K focuses search */
  useEffect(() => {
    const h = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const loadPage = useCallback(async () => {
    // P3 (M4): store users never load stock without an explicit, validated store.
    if (!isSuperAdmin && !storeId) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setError("");
      const data = await getCurrentStockPage(storeId, {
        search: search.trim() || undefined,
        status: status || undefined,
        brand: brandFilter || undefined,
        categoryName: categoryFilter || undefined,
        onlyAvailable: status !== "OUT_OF_STOCK",
        page,
        size,
        sortBy,
        direction: sortDirection,
      });
      const safeData = {
        content: Array.isArray(data?.content) ? data.content : [],
        totalElements: data?.totalElements || 0,
        totalPages: data?.totalPages || 1,
        number: data?.number || 0,
        size: data?.size || size,
      };
      setResult(safeData);
      if (!selectedId && safeData.content.length > 0) {
        setSelectedId(safeData.content[0].inventoryId);
      }
    } catch (requestError) {
      setResult({ content: [], totalElements: 0, totalPages: 1, number: 0, size });
      setError(errorMessage(requestError, "Unable to load current stock."));
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin, storeId, search, status, brandFilter, categoryFilter, page, size, sortBy, sortDirection]);

  useEffect(() => {
    const timer = setTimeout(() => loadPage(), 250);
    return () => clearTimeout(timer);
  }, [loadPage]);

  const loadDetails = useCallback(async () => {
    if (!selectedId || view !== "detail") return;
    const selectedRow = result.content.find((item) => item.inventoryId === selectedId);
    const detailStoreId = storeId || selectedRow?.storeId;
    if (!detailStoreId) return;
    try {
      const data = await getProductDetails(detailStoreId, selectedId);
      if (data?.inventoryId === selectedId) setDetails(data);
    } catch (requestError) {
      setError(errorMessage(requestError, "Unable to load product details."));
    }
  }, [selectedId, view, storeId]);

  useEffect(() => { loadDetails(); }, [loadDetails]);

  useEffect(() => {
    if (!selectedId || view !== "detail") return;
    const el = document.querySelector(`[data-inventory-id="${selectedId}"]`);
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedId, view]);

  useEffect(() => {
    if (!selectedId || view !== "detail") return;

    if (tab === "batches") {
      getManagementBatches(selectedId)
        .then((data) => setBatches(Array.isArray(data) ? data : []))
        .catch((e) => setError(errorMessage(e, "Unable to load batches.")));
    }
    if (tab === "locations") {
      getProductLocations(selectedId, 0, 100)
        .then((data) => setLocations(data || { content: [], totalElements: 0 }))
        .catch((e) => setError(errorMessage(e, "Unable to load locations.")));
    }
    if (tab === "sale-history") {
      api.get(`/inventory-transactions/${selectedId}/sales-history`, { params: { page: 0, size: 100 } })
        .then(({ data }) => setSaleHistory(Array.isArray(data) ? data : data?.content || []))
        .catch((e) => setError(errorMessage(e, "Unable to load sale history.")));
    }
    if (tab === "fitment") {
      const selectedRow = result.content.find((item) => item.inventoryId === selectedId);
      const partNumber = selectedRow?.partNumber?.trim();
      if (!partNumber) { setVehicleFitment([]); setError("Part number is not available for this product."); return; }
      api.get("/fitment/product-by-part-number", { params: { partNumber } })
        .then(({ data }) => setVehicleFitment(Array.isArray(data) ? data : data?.content || []))
        .catch((e) => setError(errorMessage(e, "Unable to load vehicle fitment.")));
    }
  }, [selectedId, tab, view, fitmentReload]);

  const toggleSort = (field) => {
    setSortBy((current) => {
      if (current === field) {
        setSortDirection((d) => (d === "ASC" ? "DESC" : "ASC"));
        return current;
      }
      setSortDirection("ASC");
      return field;
    });
    setPage(0);
  };

  const goToManagePage = () => {
    if (!selectedId) return;
    const selectedRow = result.content.find((row) => row.inventoryId === selectedId);
    const detailStoreId = storeId || selectedRow?.storeId;
    navigate(productManageRoute(selectedId, detailStoreId, isSuperAdmin), {
      state: { returnTo: location.pathname + location.search },
    });
  };

  const changeFilter = (setter) => (event) => {
    setter(event.target.value);
    setPage(0);
  };

  const clearAdvancedFilters = () => {
    setBrandFilter("");
    setCategoryFilter("");
    setPage(0);
  };

  const exportStock = async () => {
    if (exporting) return;
    try {
      setExporting(true);
      setError("");
      const firstPage = await getCurrentStockPage(storeId, {
        search: search.trim() || undefined, status: status || undefined,
        brand: brandFilter || undefined, categoryName: categoryFilter || undefined,
        onlyAvailable: status !== "OUT_OF_STOCK", page: 0, size: 100, sortBy, direction: sortDirection,
      });
      const rows = [...(firstPage?.content || [])];
      for (let nextPage = 1; nextPage < (firstPage?.totalPages || 1); nextPage += 1) {
        const nextResult = await getCurrentStockPage(storeId, {
          search: search.trim() || undefined, status: status || undefined,
          brand: brandFilter || undefined, categoryName: categoryFilter || undefined,
          onlyAvailable: status !== "OUT_OF_STOCK", page: nextPage, size: 100, sortBy, direction: sortDirection,
        });
        rows.push(...(nextResult?.content || []));
      }
      const csvLines = [
        ["Part Number", "Item Name", "Brand", "Quantity", "Purchase Price", "Selling Price", "MRP", "Store","Rack Number", "Status"].map(csvCell).join(","),
        
...rows.map((item) => [
  item.partNumber,
  item.itemName,
  item.brandName,
  item.quantity,
  costText(item.purchasePrice, String),
  item.sellingPrice,
  item.mrp,
  item.storeName,
  item.rackNumber ?? "",
  statusOf(item).label,
].map(csvCell).join(",")),

      ];
      const blob = new Blob([`\uFEFF${csvLines.join("\r\n")}`], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `current-stock-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (requestError) {
      setError(errorMessage(requestError, "Unable to export current stock."));
    } finally {
      setExporting(false);
    }
  };

  // The store's pending Boodmo review count for the toolbar; loaded again after every fitment change or decision.
  useEffect(() => {
    if (!storeId || !canReviewVehicles) {
      setStoreReviewCount(null);
      return undefined;
    }
    let active = true;
    getStoreReviewItems(storeId, { size: 1 })
      .then((data) => active && setStoreReviewCount(data?.pendingCount ?? 0))
      .catch(() => active && setStoreReviewCount(null));
    return () => { active = false; };
  }, [storeId, canReviewVehicles, fitmentReload]);

  const selectedRow = result.content.find((row) => row.inventoryId === selectedId);
  const current = details?.inventoryId === selectedId ? details : selectedRow;
  const currentStatus = statusOf(current);

  const showStoreColumn = isSuperAdmin;
  const columnCount = showStoreColumn ? 10 : 9;
  const activeFilterCount = [brandFilter, categoryFilter].filter(Boolean).length;

  const badgeClasses = {
    in: "stock-badge stock-badge-in",
    low: "stock-badge stock-badge-low",
    out: "stock-badge stock-badge-out",
  };

  if (!isSuperAdmin && !storeId) {
    return <SelectStoreNotice message="Choose a store at the top of the page to view its current stock." />;
  }

  return (
    <section className={
      "current-stock-shell" +
      (view === "bulk-upload" ? " is-bulk-view" : "")
    }>
      {/* Toolbar */}
      {view !== "bulk-upload" && view !== "boodmo-review" && (
      <div className="stock-toolbar">
        <div className="stock-search-wrapper">
          <Search size={16} className="stock-search-icon" />
          <input
            ref={searchInputRef}
            value={search}
            onChange={changeFilter(setSearch)}
            placeholder="Search item, part number, brand or SKU"
            className="stock-search-input"
          />
          <kbd className="stock-search-shortcut">Ctrl K</kbd>
        </div>

        <div className="stock-filter-wrapper" ref={filtersRef}>
          <button
            type="button"
            onClick={() => setFiltersOpen((c) => !c)}
            aria-expanded={filtersOpen}
            className={`${TOOLBAR_BUTTON} ${activeFilterCount > 0 || filtersOpen ? TOOLBAR_BUTTON_ACTIVE : ""}`}
          >
            <SlidersHorizontal size={16} />
            Filters
            {activeFilterCount > 0 && <span className="stock-filter-count">{activeFilterCount}</span>}
          </button>

          {filtersOpen && (
            <div className="stock-filter-menu">
              <div className="stock-filter-menu-header">
                <h4>Filters</h4>
                <button type="button" onClick={() => setFiltersOpen(false)} aria-label="Close filters">
                  <X size={16} />
                </button>
              </div>
              <label className="stock-filter-field">
                <span>Brand</span>
                <select value={brandFilter} onChange={changeFilter(setBrandFilter)}>
                  <option value="">All brands</option>
                  {brands.map((brand) => {
                    return <option key={brand} value={brand}>{brand}</option>;
                  })}
                </select>
              </label>
              <label className="stock-filter-field">
                <span>Category</span>
                <select value={categoryFilter} onChange={changeFilter(setCategoryFilter)}>
                  <option value="">All categories</option>
                  {categories.map((category) => {
                    return <option key={category} value={category}>{category}</option>;
                  })}
                </select>
              </label>
              <div className="stock-filter-footer">
                <button type="button" onClick={clearAdvancedFilters} className="stock-clear-button">Clear filters</button>
                <button type="button" onClick={() => setFiltersOpen(false)} className="stock-done-button">Done</button>
              </div>
            </div>
          )}
        </div>

        {view === "table" && (
          <div className="stock-status-filter" role="group" aria-label="Filter by status">
            {STATUS_OPTIONS.map((option) => {
              const active = status === option.value;
              return (
                <button
                  key={option.value || "all"}
                  type="button"
                  onClick={() => { setStatus(option.value); setPage(0); }}
                  aria-pressed={active}
                  className={active ? "stock-status-option active" : "stock-status-option"}
                >
                  {option.dot && <span className={`stock-status-dot ${option.dot}`} />}
                  {option.label}
                </button>
              );
            })}
          </div>
        )}

        <div className="stock-toolbar-right">
          {isSuperAdmin && view === "table" && (
            <select
              aria-label="Filter by store"
              value={storeId}
              onChange={(event) => { setStoreId(event.target.value); setBrandFilter(""); setCategoryFilter(""); setPage(0); }}
              className="stock-store-select"
            >
              <option value="">All stores</option>
              {stores.map((store) => (
                <option key={store.id} value={store.id}>{store.storeName}</option>
              ))}
            </select>
          )}

          {view === "table" && storeId && canReviewVehicles && (
            <button
              type="button"
              onClick={() => setView("boodmo-review")}
              className={TOOLBAR_BUTTON}
              title="Boodmo rows of this store's products that wait for a decision"
            >
              <Car size={15} />
              Boodmo review ({storeReviewCount ?? "…"})
            </button>
          )}

          {view === "table" && (
            <button
              type="button"
              onClick={() => setAddItemOpen(true)}
              disabled={!storeId}
              title={!storeId ? "Select a specific store first" : undefined}
              className={`${TOOLBAR_BUTTON} stock-add-item-btn`}
            >
              <Plus size={15} />
              Add Item
            </button>
          )}

          {view === "table" && (
            <div className="stock-menu-wrapper" ref={importExportRef}>
              <button
                type="button"
                className="stock-kebab-button"
                onClick={() => setImportExportOpen((o) => !o)}
                aria-haspopup="menu"
                aria-expanded={importExportOpen}
                aria-label="More actions"
              >
                <MoreVertical size={16} />
              </button>

              {importExportOpen && (
                <div className="stock-menu-dropdown" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    disabled={exporting}
                    onClick={() => { setImportExportOpen(false); exportStock(); }}
                  >
                    <Download size={15} />
                    {exporting ? "Exporting..." : "Export stock"}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { setImportExportOpen(false); setView("bulk-upload"); }}
                  >
                    <Upload size={15} />
                    Import stock
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      )}

      {error && (
        <div className="stock-alert" role="alert">
          <CircleAlert size={17} />
          <span>{error}</span>
          <button type="button" title="Dismiss" aria-label="Dismiss error" onClick={() => setError("")}>
            <X size={15} />
          </button>
        </div>
      )}

      {/* Bulk upload view — replaces the table entirely */}
      {view === "bulk-upload" && (
        <div className="stock-bulk-view">
          <Suspense fallback={<TableSkeleton />}>
            <BulkUploadSection onClose={() => setView("table")} />
          </Suspense>
        </div>
      )}

      {/* Store-wide Boodmo review — replaces the table; the backend limits it to this store's active products */}
      {view === "boodmo-review" && storeId && (
        <div className="stock-table-card flex flex-col gap-3 p-4" style={{ overflowY: "auto" }}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="m-0 text-base font-semibold text-slate-900">
              Boodmo review · {storeReviewCount ?? "…"} pending in this store
            </h3>
            <button type="button" className={TOOLBAR_BUTTON} onClick={() => setView("table")}>
              <ChevronLeft size={15} />
              Back to stock
            </button>
          </div>
          <BoodmoReviewSection
            storeId={storeId}
            onCountChange={setStoreReviewCount}
            onFitmentsChanged={() => setFitmentReload((n) => n + 1)}
          />
        </div>
      )}

      {/* Table view */}
      {view === "table" && (
        <div className="stock-table-card">
          <div className="stock-table-scroll">
            <table className="stock-main-table">
              <colgroup>
                <col /><col /><col /><col /><col /><col /><col /><col />
                {showStoreColumn && <col />}
                <col />
              </colgroup>
              <thead>
                <tr>
                  <th>
                    <button type="button" className="stock-sort-button" onClick={() => toggleSort("partNumber")}>
                      <span>Part number</span>
                      <SortIndicator active={sortBy === "partNumber"} direction={sortDirection} />
                    </button>
                  </th>
                  <th>Item name</th>
                  <th>Brand</th>
                  <th>Rack No.</th>
                  <th>Quantity</th>
                  <th>Purchase price</th>
                  <th>Selling price</th>
                  <th>
                    <button type="button" className="stock-sort-button" onClick={() => toggleSort("mrp")}>
                      <span>MRP</span>
                      <SortIndicator active={sortBy === "mrp"} direction={sortDirection} />
                    </button>
                  </th>
                  {showStoreColumn && <th>Store</th>}
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {result.content.map((item) => {
                  const itemStatus = statusOf(item);
                  return (
                    <tr
                      key={item.inventoryId}
                      onClick={() => {
                        setSelectedId(item.inventoryId);
                        setDetails(null);
                        setTab("overview");
                        setView("detail");
                      }}
                    >
                      <td title={item.partNumber}>{display(item.partNumber)}</td>
                      <td>
                        <div className="stock-item-name-cell">
                          <span className="stock-item-icon"><Package size={16} /></span>
                          <span className="stock-item-name" title={item.itemName}>{display(item.itemName)}</span>
                        </div>
                      </td>
                      <td title={item.brandName}>{display(item.brandName)}</td>
                      <td title={item.rackNumber}>{display(item.rackNumber)}</td>
                      <td className="stock-quantity-cell">{display(item.quantity)}</td>
                      <td>{costText(item.purchasePrice, money)}</td>
                      <td>{money(item.sellingPrice)}</td>
                      <td>{money(item.mrp)}</td>
                      {showStoreColumn && (
                        <td>
                          <div className="stock-store-name">{display(item.storeName)}</div>
                          <div className="stock-store-code">{display(item.storeCode)}</div>
                        </td>
                      )}
                      <td>
                        <span className={badgeClasses[itemStatus.key]}>{itemStatus.label}</span>
                      </td>
                    </tr>
                  );
                })}
                {!loading && !result.content.length && (
                  <tr>
                    <td colSpan={columnCount} className="stock-table-empty">
                      No available stock matches these filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <Pagination result={result} page={page} size={size} setPage={setPage} setSize={setSize} />
        </div>
      )}

      {/* Detail view */}
      {view === "detail" && (
        <div className="stock-workspace">
          <aside className="stock-browser">
            <div className="stock-list-scroll">
              {result.content.map((item) => {
                const itemStatus = statusOf(item);
                const isSelected = selectedId === item.inventoryId;
                return (
                  <button
                    type="button"
                    key={item.inventoryId}
                    data-inventory-id={item.inventoryId}
                    className={`stock-list-row ${isSelected ? "selected" : ""}`}
                    onClick={() => { setSelectedId(item.inventoryId); setDetails(null); setTab("overview"); }}
                  >
                    <span className="stock-row-icon"><Boxes size={18} /></span>
                    <span className="stock-row-copy">
                      <strong title={item.partNumber}>{display(item.partNumber)}</strong>
                      <small title={item.itemName}>{display(item.itemName)}</small>
                    </span>
                    <span className="stock-row-meta">
                      <span className={badgeClasses[itemStatus.key]}>{itemStatus.label}</span>
                      <strong>Qty {display(item.quantity)}</strong>
                    </span>
                  </button>
                );
              })}
              {!loading && !result.content.length && (
                <div className="stock-message">No inventory matches these filters.</div>
              )}
            </div>
          </aside>

          <div className="stock-detail-panel">
            {!current ? (
              <div className="stock-empty">
                <PackageSearch size={30} />
                <strong>Select an inventory item</strong>
              </div>
            ) : (
              <>
                <header className="stock-product-header">
                  <div className="stock-product-identity">
                    <div className="stock-product-avatar"><Boxes size={24} /></div>
                    <div className="stock-product-heading">
                      <div className="stock-title-line">
                        <h2>{display(current.itemName)}</h2>
                        <span className={badgeClasses[currentStatus.key]}>{currentStatus.label}</span>
                      </div>
                      <p>{display(current.brandName)} · Part No. {display(current.partNumber)}</p>
                    </div>
                  </div>
                  <div className="stock-header-actions">
                    {canManage && (
                      <button type="button" onClick={goToManagePage} className="stock-edit-button">
                        <Pencil size={15} />
                        Edit
                      </button>
                    )}
                    <button
                      type="button"
                      title="Close"
                      aria-label="Close"
                      onClick={() => { setView("table"); setTab("overview"); }}
                      className="stock-close-button"
                    >
                      <X size={17} />
                    </button>
                  </div>
                </header>

                <nav className="stock-tabs" role="tablist">
                  {TABS.map(({ id, label, icon: Icon }) => (
                    <button
                      type="button"
                      key={id}
                      role="tab"
                      aria-selected={tab === id}
                      className={tab === id ? "active" : ""}
                      onClick={() => setTab(id)}
                    >
                      <Icon size={16} />
                      {label}
                    </button>
                  ))}
                </nav>

                <div className="stock-tab-body">
                  {tab === "overview" && (
                    <div className="stock-overview-content">
                      <div className="stock-section-heading">
                        <div>
                          <h3>Product information</h3>
                          <p>Catalogue and inventory details</p>
                        </div>
                      </div>
                      <InfoGrid
                        columns={4}
                        rows={[
                          ["Item name", current.itemName],
                          ["Brand", current.brandName],
                          ["Part number", current.partNumber],
                          ["HSN code", current.hsncode],
                          ["Rack No.", current.rackNumber],
                        ]}
                      />
                      <div className="stock-summary-cards">
                        <div className="stock-summary-card">
                          <span>Available quantity</span>
                          <strong>{current.quantity || 0}</strong>
                        </div>
                        <div className="stock-summary-card">
                          <span>Damaged quantity</span>
                          <strong>{current.damagedQuantity || 0}</strong>
                        </div>
                      </div>
                    </div>
                  )}
                  {tab === "sale-history" && <div className="stock-tab-content"><SaleHistoryTable sales={saleHistory} /></div>}
                  {tab === "batches" && <div className="stock-tab-content"><BatchTable batches={batches} /></div>}
                  {tab === "locations" && <div className="stock-tab-content"><LocationTable locations={locations?.content || []} /></div>}
                  {tab === "fitment" && (
                    <div className="stock-tab-content flex flex-col gap-3" style={{ overflowY: "auto" }}>
                      {/* Boodmo fetch: only for global products, which the backend can match; it checks the permission too. */}
                      {current?.productId && (hasPermission("VEHICLES.MANAGE") || hasPermission("INVENTORY.UPDATE") || hasPermission("CATALOGUE.UPDATE")) && (
                        <FetchCompatibilityPanel
                          storeId={storeId || current?.storeId}
                          productItemId={current.productId}
                          hasFitments={vehicleFitment.length > 0}
                          onFinished={() => setFitmentReload((n) => n + 1)}
                        />
                      )}
                      {/* Boodmo review: same condition as the fetch. The backend decides who may approve or reject. */}
                      {current?.productId && (hasPermission("VEHICLES.MANAGE") || hasPermission("INVENTORY.UPDATE") || hasPermission("CATALOGUE.UPDATE")) && (
                        <>
                          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Vehicle fitment views">
                            {[
                              ["fitments", `Fitments (${vehicleFitment.length})`],
                              ["review", `Needs review (${reviewCount ?? "…"})`],
                            ].map(([id, label]) => (
                              <button
                                key={id}
                                type="button"
                                role="tab"
                                aria-selected={fitmentView === id}
                                className={`${TOOLBAR_BUTTON} ${fitmentView === id ? TOOLBAR_BUTTON_ACTIVE : ""}`}
                                onClick={() => setFitmentView(id)}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                          <BoodmoReviewSection
                            key={current.productId}
                            storeId={storeId || current?.storeId}
                            productItemId={current.productId}
                            reloadKey={fitmentReload}
                            hidden={fitmentView !== "review"}
                            onCountChange={setReviewCount}
                            onFitmentsChanged={() => setFitmentReload((n) => n + 1)}
                          />
                        </>
                      )}
                      {(fitmentView === "fitments" || !(current?.productId && (hasPermission("VEHICLES.MANAGE") || hasPermission("INVENTORY.UPDATE") || hasPermission("CATALOGUE.UPDATE")))) && (
                        <div className="min-h-0 flex-1">
                          <VehicleFitmentTable
                            fitments={vehicleFitment}
                            onManageFitment={hasPermission("VEHICLES.VIEW") ? () => navigate("/owner/vehicles") : undefined}
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Add Item drawer — renders OpeningStockManualEntry inside a slide-over */}
      {addItemOpen && (
        <>
          <div className="stock-drawer-overlay" onClick={() => setAddItemOpen(false)} aria-hidden="true" />
          <aside className="stock-drawer stock-drawer--wide" role="dialog" aria-modal="true" aria-label="Add Item">
            <header className="stock-drawer-header">
              <div>
                <span className="stock-drawer-eyebrow">Inventory</span>
                <h2 className="stock-drawer-title">Add Item</h2>
              </div>
              <button
                type="button"
                className="stock-drawer-close"
                onClick={() => setAddItemOpen(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </header>

            <div className="stock-drawer-body stock-drawer-body--embedded">
              <OpeningStockManualEntry
              compact
              storeId={storeId || null}
              validatePrices={defaultValidatePrices}
              onCreated={() => { setAddItemOpen(false); loadPage(); }}
              onSelectApproved={() => {
                setAddItemOpen(false);
                loadPage();
              }}
            />
            </div>
          </aside>
        </>
      )}
    </section>
  );
}

/* ================================================================
   Sub-components — unchanged
   ================================================================ */

function Pagination({ result, page, size, setPage, setSize, compact = false }) {
  const totalElements = result?.totalElements || 0;
  const totalPages = result?.totalPages || 1;
  const firstItem = totalElements === 0 ? 0 : page * size + 1;
  const lastItem = Math.min((page + 1) * size, totalElements);

  return (
    <footer className="stock-pagination">
      <span>{totalElements ? `${firstItem}-${lastItem} of ${totalElements}` : "0 items"}</span>
      <div className="stock-pagination-controls">
        {!compact && (
          <select value={size} onChange={(e) => { setSize(Number(e.target.value)); setPage(0); }} aria-label="Rows per page">
            <option value={10}>10 / page</option>
            <option value={20}>20 / page</option>
            <option value={50}>50 / page</option>
          </select>
        )}
        <button type="button" title="Previous page" aria-label="Previous page" disabled={page <= 0} onClick={() => setPage(page - 1)}>
          <ChevronLeft size={17} />
        </button>
        <strong>{page + 1}</strong>
        <button type="button" title="Next page" aria-label="Next page" disabled={page + 1 >= totalPages} onClick={() => setPage(page + 1)}>
          <ChevronRight size={17} />
        </button>
      </div>
    </footer>
  );
}

function BatchTable({ batches }) {
  return (
    <div className="stock-inner-table-wrapper">
      <table className="stock-inner-table">
        <thead>
          <tr><th>Batch</th><th>Received</th><th>Available</th><th>Purchase</th><th>Selling</th><th>MRP</th><th>Rack</th></tr>
        </thead>
        <tbody>
          {batches.map((batch) => (
            <tr key={batch.batchId}>
              <td><strong>{display(batch.batchNumber)}</strong></td>
              <td>{formatDate(batch.receivedDate, "-")}</td>
              <td>{display(batch.availableQuantity)}</td>
              <td>{costText(batch.purchasePrice, money)}</td>
              <td>{money(batch.sellingPrice)}</td>
              <td>{money(batch.mrp)}</td>
              <td>{display(batch.rackNumber)}</td>
            </tr>
          ))}
          {!batches.length && <tr><td colSpan={7} className="stock-table-empty">No batches found.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function LocationTable({ locations }) {
  return (
    <div className="stock-inner-table-wrapper">
      <table className="stock-inner-table">
        <thead><tr><th>Store</th><th>Store location</th><th>Quantity</th><th>MRP</th></tr></thead>
        <tbody>
          {locations.map((location) => (
            <tr key={location.inventoryId}>
              <td><strong>{display(location.storeName)}</strong></td>
              <td>{display(location.storeLocation || location.address)}</td>
              <td>{display(location.availableQuantity)}</td>
              <td>{money(location.mrp)}</td>
            </tr>
          ))}
          {!locations.length && <tr><td colSpan={4} className="stock-table-empty">No locations found.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function SaleHistoryTable({ sales }) {
  return (
    <div className="stock-inner-table-wrapper">
      <table className="stock-inner-table">
        <thead><tr><th>Invoice</th><th>Date</th><th>Qty sold</th><th>Sale price</th><th>Total</th></tr></thead>
        <tbody>
          {sales.map((sale, index) => (
            <tr key={sale.id || index}>
              <td><strong>{display(sale.remarks)}</strong></td>
              <td>{formatDate(sale.createdAt, "-")}</td>
              <td>{display(sale.quantity)}</td>
              <td>{money(sale.salePrice)}</td>
              <td>{money(sale.totalAmount)}</td>
            </tr>
          ))}
          {!sales.length && <tr><td colSpan={5} className="stock-table-empty">No sale history found.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function VehicleFitmentTable({ fitments, onManageFitment }) {
  return (
    <div className="stock-inner-table-wrapper">
      <table className="stock-inner-table">
        <thead><tr><th>Make</th><th>Model</th><th>Variant</th><th>Year</th></tr></thead>
        <tbody>
          {fitments.map((fitment, index) => (
            <tr key={fitment.id || index}>
              <td><strong>{display(fitment.make)}</strong></td>
              <td>{display(fitment.model)}</td>
              <td>{display(fitment.variantFullName)}</td>
              <td>{fitment.year || fitment.toYear ? `${fitment.year || "-"} - ${fitment.year || "-"}` : "-"}</td>
            </tr>
          ))}
          {!fitments.length && (
            <tr>
              <td colSpan={4} className="stock-table-empty">
                <div className="flex flex-col items-center justify-center gap-2 py-2">
                  <span>No vehicle fitment found.</span>
                  {onManageFitment && (
                    <button type="button" className={TOOLBAR_BUTTON} onClick={onManageFitment}>
                      <Car className="h-3.5 w-3.5" /> Manage Vehicle Fitment
                    </button>
                  )}
                </div>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
