import { displayBillStatus } from "../../../utils/vendorBillStatus";
import { formatDate } from "../../../utils/formatDate";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, ArrowLeft, Calculator, CirclePlus, Download, Filter, Lock,
  MoreHorizontal, MoreVertical, PackageCheck, ReceiptText, RotateCcw, ScanLine, Search, Trash2, Upload, X,
} from "lucide-react";
import api from "../../../services/api";
import { useAuth } from "../../../auth/AuthContext";
import { getActiveStoresCached } from "../../../services/storeService";
import { hasCost } from "../../../utils/purchaseCost";
import VendorBillBulkUploader from "./VendorBillBulkUploader";
import UploadBillModal from "./UploadBillModal";
import VendorPurchaseInvoiceView from "./VendorPurchaseInvoiceView";
import VendorBillPaymentModal from "./VendorBillPaymentModal";
import VendorModal from "./VendorModal";
import { VENDOR_PHONE_ERROR, cleanVendorPhone, isValidVendorPhone } from "../../../utils/vendorPhone";
import "./VendorPurchasesSection.css";

/* =========================================================
   Row model
   ========================================================= */
const emptyRow = () => ({
  key: `${Date.now()}-${Math.random()}`,
  itemId: null,
  partNumber: "",
  itemName: "",
  stockUnit: "PCS",
  packSize: null,
  contentsUnit: null,
  brandName: "",
  categoryName: "",
  masterName: "",
  description: "",
  oemNumber: "",
  quantity: "",
  damagedQuantity: "",
  rejectedQuantity: "",
  purchasePrice: "",
  discountPercentage: "",
  splDiscountPercentage: "",
  bulkDiscountPercentage: "",
  mrp: "",
  gstPercentage: "18",
  rackNumber: "",
  hsnCode: "",
  sellingPrice: "",
  productId: null,
  localProductId: null,
  selectedPartNumber: null,
  availableStock: null,
  discountAmount: "",
  priceSource: "MRP",
});


function isValidGstValue(value) {
  const trimmed = (value || "").trim();
  if (!trimmed) return true;
  return /^[A-Za-z0-9]{1,15}$/.test(trimmed);
}

function formatMoney(value) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency", currency: "INR", maximumFractionDigits: 2,
  }).format(Number(value || 0));
}

function sortLabel(mode) {
  return { NEWEST: "Newest", OLDEST: "Oldest", AMOUNT_HIGH: "Amount high", AMOUNT_LOW: "Amount low" }[mode];
}

/* =========================================================
   Amount formula
   ---------------------------------------------------------
   GST_INCLUSIVE → lineTotal = PP × qty
   GST_EXCLUSIVE → lineTotal = (PP + PP × GST%) × qty
   ========================================================= */
function computeRowAmounts(row, columnMode = "GST_INCLUSIVE") {
  const acceptedQuantity = Math.max(
    0,
    Number(row.quantity || 0)
      - Number(row.damagedQuantity || 0)
      - Number(row.rejectedQuantity || 0)
  );

  const purchasePrice = Math.max(0, Number(row.purchasePrice || 0));
  const gstPct = Math.max(0, Number(row.gstPercentage || 0));
  const gstFactor = gstPct / 100;

  let taxableRate;
  let gstPerUnit;
  let lineTotal;

  if (columnMode === "GST_EXCLUSIVE") {
    gstPerUnit = purchasePrice * gstFactor;
    taxableRate = purchasePrice;
    lineTotal = (purchasePrice + gstPerUnit) * acceptedQuantity;
  } else {
    lineTotal = purchasePrice * acceptedQuantity;
    taxableRate = gstFactor > 0 ? purchasePrice / (1 + gstFactor) : purchasePrice;
    gstPerUnit = purchasePrice - taxableRate;
  }

  const taxableAmount = taxableRate * acceptedQuantity;
  const gstAmount = gstPerUnit * acceptedQuantity;
  const baseRate = Math.max(0, Number(row.sellingPrice || 0));
  const combinedDiscPct = Math.min(99.99, Math.max(0, Number(row.discountPercentage || 0)));
  const computedDiscAmt =
    baseRate > 0 && acceptedQuantity > 0 && combinedDiscPct > 0
      ? Number(((baseRate * acceptedQuantity * combinedDiscPct) / 100).toFixed(2))
      : 0;
  const discountAmount =
    row.discountAmount !== "" && row.discountAmount != null
      ? Math.max(0, Number(row.discountAmount) || 0)
      : computedDiscAmt;

  return {
    acceptedQuantity,
    taxableRate,
    gstPerUnit,
    taxableAmount: Number(taxableAmount.toFixed(2)),
    gstAmount: Number(gstAmount.toFixed(2)),
    discountAmount: Number(discountAmount.toFixed(2)),
    lineTotal: Number(lineTotal.toFixed(2)),
  };
}

/* =========================================================
   Auto price calculation between MRP / Purchase Price / Selling Price
   ---------------------------------------------------------
   When the user types a value into ANY of the three and all three
   were previously blank, the others are auto-filled, except the
   Purchase Price: it is optional and only ever typed. The MRP, the
   Selling Price and the Discount % are not what was paid to the vendor.
   After that, editing one field only changes that field.
   ========================================================= */
function isPriceGroupEmpty(row) {
  return row.purchasePrice === "" && row.mrp === "" && row.sellingPrice === "";
}

function getEffectiveDiscountFactor(row, billBulkPct = 0) {
  const clamp = (v) => Math.min(99.99, Math.max(0, Number(v || 0)));
  const d1 = clamp(row.discountPercentage);
  const d2 = clamp(row.splDiscountPercentage);
  const d3 = clamp(billBulkPct);
  return (1 - d1 / 100) * (1 - d2 / 100) * (1 - d3 / 100);
}

/* The purchase price after the bill's bulk discount, in paise like the saved price. */
function withBulkDiscount(row, billBulkPct = 0) {
  const bulk = Math.min(99.99, Math.max(0, Number(billBulkPct) || 0));
  const price = Number(row.purchasePrice);
  if (row.purchasePrice === "" || !(price > 0) || bulk === 0) return row;
  return { ...row, purchasePrice: Math.max(0.01, Math.round((price * (1 - bulk / 100) + 1e-9) * 100) / 100) };
}

function getCombinedDiscountPercentage(row, billBulkPct = 0) {
  const factor = getEffectiveDiscountFactor(row, billBulkPct);
  return Number(((1 - factor) * 100).toFixed(2));
}

function calculatePricesFromSource(row, source, sourceValue, priceMode = "GST_EXCLUSIVE") {
  const sourcePrice = Number(sourceValue);

  const gst = Math.min(
    100,
    Math.max(0, Number(row.gstPercentage || 0))
  );

  const gstFactor = 1 + gst / 100;

  if (!Number.isFinite(sourcePrice) || sourcePrice <= 0) {
    return null;
  }

  const discountFactor = getEffectiveDiscountFactor(row);
  const existingMrp = Number(row.mrp);
  const hasExistingMrp = Number.isFinite(existingMrp) && existingMrp > 0;
  const isExclusive = priceMode === "GST_EXCLUSIVE";

  let mrp;
  let sellingPrice;
  let purchasePrice;

  if (source === "SELLING_PRICE") {
    sellingPrice = sourcePrice;
    mrp = hasExistingMrp ? existingMrp : Number((sourcePrice * gstFactor).toFixed(2));
    purchasePrice = isExclusive
      ? Number((sourcePrice * discountFactor).toFixed(2))
      : Number((mrp * discountFactor).toFixed(2));
  } else if (source === "MRP") {
    mrp = sourcePrice;
    sellingPrice = sourcePrice / gstFactor;
    purchasePrice = isExclusive
      ? Number((sellingPrice * discountFactor).toFixed(2))
      : Number((mrp * discountFactor).toFixed(2));
  } else if (source === "PURCHASE_PRICE") {
    purchasePrice = sourcePrice;
    if (isExclusive) {
      sellingPrice = Number((sourcePrice / discountFactor).toFixed(2));
      mrp = hasExistingMrp ? existingMrp : Number((sellingPrice * gstFactor).toFixed(2));
    } else {
      mrp = Number((sourcePrice / discountFactor).toFixed(2));
      sellingPrice = mrp / gstFactor;
    }
  } else {
    return null;
  }

  return {
    mrp: Number(mrp || 0).toFixed(2),
    sellingPrice: Number(sellingPrice || 0).toFixed(2),
    ...(purchasePrice === undefined ? {} : { purchasePrice: Number(purchasePrice).toFixed(2) }),
  };
}

function isCompleteRow(row) {
  return Boolean(
    row.partNumber.trim()
    && row.itemName.trim()
    && Number(row.quantity) > 0
    && Number(row.damagedQuantity || 0) + Number(row.rejectedQuantity || 0) < Number(row.quantity)
    && (row.purchasePrice === "" || Number(row.purchasePrice) > 0)
    && (row.mrp === "" || Number(row.mrp) >= 0)
    && (row.sellingPrice === "" || Number(row.sellingPrice) >= 0)
  );
}

function isEmptyRow(row) {
  return !row.partNumber.trim()
    && !row.itemName.trim()
    && !row.brandName.trim()
    && !row.categoryName.trim()
    && !row.masterName.trim()
    && row.quantity === ""
    && Number(row.damagedQuantity || 0) === 0
    && Number(row.rejectedQuantity || 0) === 0
    && row.purchasePrice === ""
    && row.mrp === ""
    && row.sellingPrice === ""
    && !row.hsnCode.trim()
    && !row.rackNumber.trim();
}

function withTrailingEmptyRow(rows, defaults = {}) {
  return rows.length > 0 && isCompleteRow(rows.at(-1))
    ? [...rows, { ...emptyRow(), ...defaults }]
    : rows;
}

/* =========================================================
   Excel-Style Resizable Columns Hook
   ========================================================= */
const ITEM_TABLE_COLUMNS = [
  { id: "slNo", label: "Sl. No.", defaultWidth: 60, minWidth: 40, maxWidth: 120, locked: true },
  { id: "partNumber", label: "Part No.", defaultWidth: 110, minWidth: 80, maxWidth: 350, locked: true },
  { id: "itemName", label: "Item Name", defaultWidth: 150, minWidth: 100, maxWidth: 500, locked: true },
  { id: "brandName", label: "Brand", defaultWidth: 90, minWidth: 60, maxWidth: 250 },
  { id: "hsnCode", label: "HSN", defaultWidth: 70, minWidth: 50, maxWidth: 160 },
  { id: "quantity", label: "Qty", defaultWidth: 60, minWidth: 45, maxWidth: 150 },
  { id: "purchasePrice", label: "Purchase Price", defaultWidth: 130, minWidth: 105, maxWidth: 300 },
  { id: "mrp", label: "MRP", defaultWidth: 85, minWidth: 60, maxWidth: 200 },
  { id: "sellingPrice", label: "Rate", defaultWidth: 98, minWidth: 75, maxWidth: 200 },
  { id: "discountPercent", label: "Disc %", defaultWidth: 66, minWidth: 45, maxWidth: 150 },
  { id: "discountAmount", label: "Disc (₹)", defaultWidth: 80, minWidth: 60, maxWidth: 160 },
  { id: "splDiscountPercent", label: "Spl Disc %", defaultWidth: 84, minWidth: 65, maxWidth: 150, extra: true },
  { id: "gstPercent", label: "GST", defaultWidth: 102, minWidth: 84, maxWidth: 170 },
  { id: "rackLocation", label: "Rack", defaultWidth: 70, minWidth: 50, maxWidth: 180 },
  { id: "amount", label: "Amount", defaultWidth: 100, minWidth: 70, maxWidth: 250, locked: true },
  { id: "action", label: "", defaultWidth: 36, minWidth: 36, maxWidth: 60, resizable: false, locked: true },
];

const DEFAULT_VISIBLE_COLUMNS = ITEM_TABLE_COLUMNS.reduce((acc, col) => {
  acc[col.id] = !col.extra;
  return acc;
}, {});

const VISIBLE_COLS_STORAGE_KEY = "vendor_purchases_visible_cols_v1";

const TOTAL_DEFAULT_WIDTH = ITEM_TABLE_COLUMNS.reduce((sum, col) => sum + col.defaultWidth, 0);

function useResizableColumns({ tableKey, columnsConfig, tableRef }) {
  const getUserId = () => {
    try {
      const u = JSON.parse(localStorage.getItem("user"));
      return u?.id || "guest";
    } catch {
      return "guest";
    }
  };

  const storageKey = `d2w_col_widths_${tableKey}_${getUserId()}`;

  const defaultWidths = useMemo(() => {
    const map = {};
    columnsConfig.forEach((col) => {
      map[col.id] = col.defaultWidth;
    });
    return map;
  }, [columnsConfig]);

  const [hasCustomWidths, setHasCustomWidths] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        return columnsConfig.some(
          (col) => typeof parsed[col.id] === "number" && parsed[col.id] !== col.defaultWidth
        );
      }
    } catch {}
    return false;
  });

  const [columnWidths, setColumnWidths] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        const merged = { ...defaultWidths };
        columnsConfig.forEach((col) => {
          if (typeof parsed[col.id] === "number" && !isNaN(parsed[col.id])) {
            merged[col.id] = Math.max(
              col.minWidth || 30,
              Math.min(col.maxWidth || 800, parsed[col.id])
            );
          }
        });
        return merged;
      }
    } catch {
      /* ignore */
    }
    return defaultWidths;
  });

  const resizingRef = useRef(null);

  const startResize = useCallback(
    (colId, e) => {
      e.preventDefault();
      e.stopPropagation();

      const col = columnsConfig.find((c) => c.id === colId);
      if (!col || col.resizable === false) return;

      // If not yet customized, capture real rendered widths from DOM so dragging never snaps
      let currentWidths = { ...columnWidths };
      if (!hasCustomWidths && tableRef?.current) {
        const ths = tableRef.current.querySelectorAll("thead th");
        if (ths.length === columnsConfig.length) {
          columnsConfig.forEach((c, idx) => {
            const rendered = Math.round(ths[idx].getBoundingClientRect().width);
            if (rendered > 0) {
              currentWidths[c.id] = rendered;
            }
          });
          setColumnWidths(currentWidths);
        }
        setHasCustomWidths(true);
      }

      const startX = e.clientX;
      const startWidth = currentWidths[colId] || col.defaultWidth;

      resizingRef.current = {
        colId,
        startX,
        startWidth,
        minWidth: col.minWidth || 40,
        maxWidth: col.maxWidth || 800,
        initialWidths: currentWidths,
      };

      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";

      const handleMouseMove = (moveEvent) => {
        if (!resizingRef.current) return;
        const { colId: activeColId, startX: origX, startWidth: origW, minWidth, maxWidth, initialWidths } =
          resizingRef.current;
        const delta = moveEvent.clientX - origX;
        const newWidth = Math.max(minWidth, Math.min(maxWidth, Math.round(origW + delta)));
        setColumnWidths((prev) => ({
          ...(initialWidths || prev),
          [activeColId]: newWidth,
        }));
      };

      const handleMouseUp = () => {
        if (resizingRef.current) {
          setHasCustomWidths(true);
          setColumnWidths((latest) => {
            try {
              localStorage.setItem(storageKey, JSON.stringify(latest));
            } catch {}
            return latest;
          });
        }
        resizingRef.current = null;
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        window.removeEventListener("mousemove", handleMouseMove);
        window.removeEventListener("mouseup", handleMouseUp);
      };

      window.addEventListener("mousemove", handleMouseMove);
      window.addEventListener("mouseup", handleMouseUp);
    },
    [columnWidths, columnsConfig, hasCustomWidths, storageKey, tableRef]
  );

  const resetColumn = useCallback(
    (colId) => {
      const col = columnsConfig.find((c) => c.id === colId);
      if (!col) return;
      setColumnWidths((prev) => {
        const updated = {
          ...prev,
          [colId]: col.defaultWidth,
        };
        const allMatchDefaults = columnsConfig.every(
          (c) => !updated[c.id] || updated[c.id] === c.defaultWidth
        );
        if (allMatchDefaults) {
          setHasCustomWidths(false);
          try {
            localStorage.removeItem(storageKey);
          } catch {}
        } else {
          try {
            localStorage.setItem(storageKey, JSON.stringify(updated));
          } catch {}
        }
        return updated;
      });
    },
    [columnsConfig, storageKey]
  );

  const resetAllColumns = useCallback(() => {
    setColumnWidths(defaultWidths);
    setHasCustomWidths(false);
    try {
      localStorage.removeItem(storageKey);
    } catch {}
  }, [defaultWidths, storageKey]);

  const totalTableWidth = useMemo(() => {
    return Object.values(columnWidths).reduce((sum, w) => sum + (Number(w) || 0), 0);
  }, [columnWidths]);

  return {
    columnWidths,
    hasCustomWidths,
    startResize,
    resetColumn,
    resetAllColumns,
    totalTableWidth,
  };
}

/* =========================================================
   Main component
   ========================================================= */
function ManualStockReceipt() {
  const { user, hasPermission, hasPlatformStoreReach, activeStoreId } = useAuth();
  const isSuperAdmin = user?.platformOwner === true || hasPlatformStoreReach;
  // Pure permission-based authorization for bill creation
  const canCreateBill = hasPermission?.("PURCHASE_ORDERS.CREATE");

  const [rows, setRows] = useState([emptyRow()]);
  const [stores, setStores] = useState([]);
  const [storeId, setStoreId] = useState(activeStoreId != null ? String(activeStoreId) : "");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  const [gstMode, setGstMode] = useState("CGST_SGST");
  const [gstPercentage, setGstPercentage] = useState("18");
  const [columnPriceMode, setColumnPriceMode] = useState("GST_INCLUSIVE");
  const [bulkDiscountPct, setBulkDiscountPct] = useState("");
  const [colsMenuOpen, setColsMenuOpen] = useState(false);
  const colsMenuRef = useRef(null);

  const [visibleCols, setVisibleCols] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(VISIBLE_COLS_STORAGE_KEY) || "null");
      if (saved && typeof saved === "object") {
        const merged = { ...DEFAULT_VISIBLE_COLUMNS, ...saved };
        ITEM_TABLE_COLUMNS.forEach((col) => {
          if (col.locked) merged[col.id] = true;
        });
        return merged;
      }
    } catch {
      // ignore storage errors
    }
    return { ...DEFAULT_VISIBLE_COLUMNS };
  });

  useEffect(() => {
    try {
      localStorage.setItem(VISIBLE_COLS_STORAGE_KEY, JSON.stringify(visibleCols));
    } catch {
      // ignore storage errors
    }
  }, [visibleCols]);

  useEffect(() => {
    if (!colsMenuOpen) return undefined;
    const handleOutside = (e) => {
      if (colsMenuRef.current && !colsMenuRef.current.contains(e.target)) {
        setColsMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [colsMenuOpen]);

  const toggleColumn = (colId) => {
    const col = ITEM_TABLE_COLUMNS.find((c) => c.id === colId);
    if (!col || col.locked) return;
    setVisibleCols((prev) => ({ ...prev, [colId]: !prev[colId] }));
  };

  const resetVisibleColumns = () => {
    setVisibleCols({ ...DEFAULT_VISIBLE_COLUMNS });
  };

  const isColVisible = (colId) => visibleCols[colId] !== false;

  const visibleItemColumns = useMemo(
    () => ITEM_TABLE_COLUMNS.filter((col) => visibleCols[col.id] !== false),
    [visibleCols]
  );

  const visibleDefaultWidth = useMemo(
    () => visibleItemColumns.reduce((sum, col) => sum + col.defaultWidth, 0),
    [visibleItemColumns]
  );

  const itemsTableRef = useRef(null);

  const {
    columnWidths: itemColWidths,
    hasCustomWidths: hasItemCustomWidths,
    startResize: startItemColResize,
    resetColumn: resetItemCol,
    resetAllColumns: resetAllItemCols,
  } = useResizableColumns({
    tableKey: "vendor_purchases_items",
    columnsConfig: visibleItemColumns,
    tableRef: itemsTableRef,
  });

  const visibleTableTotalWidth = useMemo(
    () => visibleItemColumns.reduce((sum, col) => sum + (itemColWidths[col.id] ?? col.defaultWidth), 0),
    [visibleItemColumns, itemColWidths]
  );

  const [vendors, setVendors] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [screen, setScreen] = useState("list");
  const [billSearch, setBillSearch] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [sortMode, setSortMode] = useState("NEWEST");
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [selectedBill, setSelectedBill] = useState(null);
  const [paymentModalBill, setPaymentModalBill] = useState(null);
  const [uploadBillModalOpen, setUploadBillModalOpen] = useState(false);
  const [editingBillId, setEditingBillId] = useState(null);
  const [editReason, setEditReason] = useState("");
  const [vendorId, setVendorId] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [paymentStatus, setPaymentStatus] = useState("PAID");
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [paidAmountInput, setPaidAmountInput] = useState("");

  const [vendorModalOpen, setVendorModalOpen] = useState(false);
  const [vendorSaving, setVendorSaving] = useState(false);
  const [vendorModalMessage, setVendorModalMessage] = useState(null);
  const [vendorModalStoreId, setVendorModalStoreId] = useState("");
  const [vendorForm, setVendorForm] = useState({
    vendorName: "", phone: "", email: "", gstNumber: "", address: "",
    contactPerson: "", state: "", pincode: "",
  });
  const [suggestions, setSuggestions] = useState({});
  const [suggestionFocus, setSuggestionFocus] = useState(null);
  const [importPreview, setImportPreview] = useState(null);

  const firstInputRefs = useRef({});
  const suggestionRequestRefs = useRef({});
  const filterRef = useRef(null);
  const moreRef = useRef(null);
  const messageRef = useRef(null);

  const currentRowDefaults = { gstPercentage };

  /* ---- outside-click / Escape for menus ---- */
  useEffect(() => {
    if (!filterOpen && !moreMenuOpen) return;
    const onClick = (event) => {
      if (filterOpen && filterRef.current && !filterRef.current.contains(event.target)) setFilterOpen(false);
      if (moreMenuOpen && moreRef.current && !moreRef.current.contains(event.target)) setMoreMenuOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") { setFilterOpen(false); setMoreMenuOpen(false); }
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [filterOpen, moreMenuOpen]);

  /* ---- auto-append trailing empty row ---- */
  useEffect(() => {
    setRows((current) => {
      const last = current[current.length - 1];
      return last && isCompleteRow(last)
        ? [...current, { ...emptyRow(), ...currentRowDefaults }]
        : current;
    });
  }, [rows, gstPercentage]);

  /* ---- load vendors ---- */
  useEffect(() => {
    if (!storeId) { setVendors([]); setVendorId(""); return; }
    let active = true;
    api.get("/vendors", { params: { storeId: Number(storeId), activeOnly: true } })
      .then((res) => {
        if (!active) return;
        const data = Array.isArray(res.data) ? res.data : [];
        setVendors(data);
        setVendorId((cur) => data.some((v) => String(v.id) === cur) ? cur : "");
      })
      .catch(() => active && setMessage({ type: "error", text: "Unable to load vendors" }));
    return () => { active = false; };
  }, [storeId]);

  /* ---- load purchases ---- */
  useEffect(() => {
    if (!storeId) { setPurchases([]); return; }
    api.get("/vendor-purchases", { params: { storeId: Number(storeId), summary: true } })
      .then((res) => setPurchases(Array.isArray(res.data) ? res.data : []))
      .catch(() => setPurchases([]));
  }, [storeId]);

  const loadStores = async () => {
    if (!isSuperAdmin || stores.length) return;
    const res = await getActiveStoresCached()
    setStores(Array.isArray(res.data?.content) ? res.data.content : []);
  };

  /* ---- row mutators ---- */
  const updateRow = (key, field, value) => {
    setRows((current) =>
      withTrailingEmptyRow(
        current.map((row) => row.key !== key ? row : {
          ...row,
          [field]: value,
          importErrors: [],
          ...(field === "partNumber" ? {
            productId: null, localProductId: null, selectedPartNumber: null,
            ...(row.importStatus ? { importStatus: "NEW" } : {}),
          } : {}),
        }),
        currentRowDefaults
      )
    );
  };

  /* ------------------------------------------------------
     updatePriceRow — the core pricing engine.
     - When all three prices are blank, typing into any one of them
       auto-calculates the others via calculatePricesFromSource (never the purchase price).
     - Once any price has a value, only that field is changed.
     - Editing Discount% or GST% recalculates from the tracked source.
     ------------------------------------------------------ */
  const updatePriceRow = (key, field, value) => {
    setRows((current) =>
      withTrailingEmptyRow(
        current.map((row) => {
          if (row.key !== key) return row;
          const sourceByField = {
            mrp: "MRP",
            sellingPrice: "SELLING_PRICE",
            purchasePrice: "PURCHASE_PRICE",
          };
          const nextSource = sourceByField[field] || row.priceSource;
          const nextCalcFields = row.autoCalcFields
            ? { ...row.autoCalcFields, [field]: false }
            : undefined;
          const nextRow = {
            ...row,
            [field]: value,
            priceSource: nextSource,
            autoCalcFields: nextCalcFields,
            importErrors: [],
          };
          if (field === "discountPercentage" || field === "sellingPrice" || field === "quantity") {
            nextRow.discountAmount = "";
          } else if (field === "discountAmount") {
            const qty = Math.max(0, Number(row.quantity || 0));
            const rate = Math.max(0, Number(row.sellingPrice || 0));
            const baseTotal = rate * qty;
            if (value === "") {
              nextRow.discountPercentage = "";
            } else if (baseTotal > 0) {
              const discAmt = Math.max(0, Number(value) || 0);
              const pct = Math.min(99.99, Math.max(0, (discAmt / baseTotal) * 100));
              nextRow.discountPercentage = String(Number(pct.toFixed(2)));
            }
          }
          return nextRow;
        }),
        currentRowDefaults
      )
    );
  };

  /* ---- Batch Auto-calculate: calculates all rows at once from whichever price is entered ---- */
  const autoCalculateAllRows = () => {
    let calculatedCount = 0;
    setRows((current) =>
      current.map((row) => {
        if (isEmptyRow(row)) return row;
        const fieldBySource = {
          SELLING_PRICE: "sellingPrice",
          MRP: "mrp",
          PURCHASE_PRICE: "purchasePrice",
        };
        const isPos = (v) => v !== "" && Number(v) > 0;
        let source = null;
        if (row.priceSource && fieldBySource[row.priceSource] && isPos(row[fieldBySource[row.priceSource]])) {
          source = row.priceSource;
        } else if (isPos(row.sellingPrice)) {
          source = "SELLING_PRICE";
        } else if (isPos(row.mrp)) {
          source = "MRP";
        } else if (isPos(row.purchasePrice)) {
          source = "PURCHASE_PRICE";
        }
        if (!source) return row;

        const sourceField = fieldBySource[source];
        const sourceValue = row[sourceField];
        const effectiveRow = row.gstPercentage === "" ? { ...row, gstPercentage } : row;
        const calculated = calculatePricesFromSource(effectiveRow, source, sourceValue, columnPriceMode);
        if (!calculated) return row;
        calculatedCount += 1;
        const autoCalcFields = {
          purchasePrice:
            sourceField !== "purchasePrice" &&
            calculated.purchasePrice !== undefined &&
            String(row.purchasePrice ?? "") !== String(calculated.purchasePrice),
          mrp:
            sourceField !== "mrp" &&
            calculated.mrp !== undefined &&
            String(row.mrp ?? "") !== String(calculated.mrp),
          sellingPrice:
            sourceField !== "sellingPrice" &&
            calculated.sellingPrice !== undefined &&
            String(row.sellingPrice ?? "") !== String(calculated.sellingPrice),
        };
        return {
          ...effectiveRow,
          ...calculated,
          [sourceField]: sourceValue,
          priceSource: source,
          autoCalcFields,
          importErrors: [],
        };
      })
    );
    if (calculatedCount > 0) {
      setMessage({ type: "success", text: `Auto-calculated prices for ${calculatedCount} row${calculatedCount === 1 ? "" : "s"}. Highlighted cells were filled automatically.` });
    } else {
      setMessage({ type: "error", text: "Enter at least one price (Rate, MRP, or Purchase Price) on a row first." });
    }
  };

  /* ---- when the column price mode changes, recalc all rows that have a source ---- */
  const applyColumnPriceMode = (nextMode) => {
    setColumnPriceMode(nextMode);
    setRows((current) =>
      current.map((row) => {
        const sourceField = {
          MRP: "mrp",
          SELLING_PRICE: "sellingPrice",
          PURCHASE_PRICE: "purchasePrice",
        }[row.priceSource];
        if (!sourceField) return row;
        const calculated = calculatePricesFromSource(
          row,
          row.priceSource,
          row[sourceField],
          nextMode
        );
        return calculated ? { ...row, ...calculated } : row;
      })
    );
  };

  const addRow = () => {
    const next = { ...emptyRow(), ...currentRowDefaults };
    let focusKey = next.key;
    setRows((current) => {
      const last = current[current.length - 1];
      if (last && isEmptyRow(last)) { focusKey = last.key; return current; }
      return [...current, next];
    });
    requestAnimationFrame(() => firstInputRefs.current[focusKey]?.focus());
  };

  const removeRow = (key) => {
    setRows((current) =>
      current.length === 1
        ? [{ ...emptyRow(), ...currentRowDefaults }]
        : current.filter((row) => row.key !== key)
    );
  };

  /* ---- suggestions ---- */
  const findSuggestions = async (row, field, value) => {
    const reqId = (suggestionRequestRefs.current[row.key] || 0) + 1;
    suggestionRequestRefs.current[row.key] = reqId;
    setSuggestionFocus({ key: row.key, field });
    updateRow(row.key, field, field === "partNumber" ? value.toUpperCase() : value);

    if (!storeId || value.trim().length < 1) {
      setSuggestions((c) => ({ ...c, [row.key]: [] }));
      return;
    }
    try {
      const res = await api.get("/store-inventory/suggestions", {
        params: { storeId: Number(storeId), query: value.trim() },
      });
      if (suggestionRequestRefs.current[row.key] !== reqId) return;
      const matches = Array.isArray(res.data) ? res.data : res.data?.content || [];
      const exact = field === "partNumber"
        ? matches.find((p) => p.partNumber?.toLowerCase() === value.trim().toLowerCase())
        : null;
      if (exact) { selectSuggestion(row.key, exact); return; }
      setSuggestions((c) => ({ ...c, [row.key]: matches }));
    } catch {
      if (suggestionRequestRefs.current[row.key] !== reqId) return;
      setSuggestions((c) => ({ ...c, [row.key]: [] }));
    }
  };

  const selectSuggestion = (key, product) => {
    setRows((current) =>
      withTrailingEmptyRow(
        current.map((row) => row.key === key ? {
          ...row,
          productId: product.productId,
          localProductId: product.localProductId,
          selectedPartNumber: product.partNumber || null,
          partNumber: product.partNumber || "",
          itemName: product.itemName || "",
          stockUnit: product.stockUnit || "PCS",
          packSize: product.packSize ?? null,
          contentsUnit: product.contentsUnit ?? null,
          brandName: product.brandName || "",
          categoryName: product.categoryName || "",
          masterName: product.masterName || "",
          description: product.description || "",
          oemNumber: product.oemNumber || "",
          gstPercentage: product.gstPercentage ?? row.gstPercentage,
          hsnCode: product.hsnCode || "",
          purchasePrice: hasCost(product.purchasePrice) ? product.purchasePrice : "",
          sellingPrice: product.sellingPrice ?? "",
          mrp: product.mrp ?? "",
          priceSource: product.priceSource || "MANUAL",
          availableStock: product.availableStock ?? 0,
          ...(row.importStatus ? { importStatus: "EXISTING", importErrors: [] } : {}),
        } : row),
        currentRowDefaults
      )
    );
    setSuggestions((c) => ({ ...c, [key]: [] }));
    setSuggestionFocus(null);
  };

  /* ---- validation ---- */
  const validate = (purchaseStatus) => {
    if (!storeId) return "Select a store";
    if (!vendorId) return "Select a vendor";
    if (!invoiceNumber.trim()) return "Vendor invoice number is required";
    if (!invoiceDate) return "Invoice date is required";
    if (!dueDate) return "Due date is required";
    if (editingBillId && !editReason.trim()) return "Reason for editing is required";
    if (paymentStatus === "PAID" && !paymentMethod) return "Select the payment method";
    if (paymentStatus === "PAID" && paidAmountInput !== "") {
      const enteredPaid = Number(paidAmountInput);
      if (!Number.isFinite(enteredPaid) || enteredPaid < 0) {
        return "Paid Amount cannot be negative";
      }
      if (purchaseSummary.totalAmount > 0 && enteredPaid > purchaseSummary.totalAmount) {
        return "Paid Amount cannot be greater than the Grand Total";
      }
      if (purchaseStatus === "DRAFT" && enteredPaid > 0 && enteredPaid < purchaseSummary.totalAmount) {
        return "A draft cannot record a part payment. Clear the Paid Amount, or receive the stock first.";
      }
    }

    const receiptRows = rows.filter((row) => !isEmptyRow(row));
    if (!receiptRows.length) return "Enter at least one stock row";

    for (let i = 0; i < receiptRows.length; i++) {
      const row = receiptRows[i];
      const label = `Row ${i + 1}`;
      if (row.importErrors?.length) return `${label}: ${row.importErrors.join("; ")}`;
      if (!row.partNumber.trim()) return `${label}: Part Number is required`;
      if (!row.itemName.trim()) return `${label}: Item Name is required`;
      if (!Number.isSafeInteger(Number(row.quantity)) || Number(row.quantity) <= 0) return `${label}: Quantity must be a positive whole number`;
      const unavailable = Number(row.damagedQuantity || 0) + Number(row.rejectedQuantity || 0);
      if (unavailable >= Number(row.quantity)) return `${label}: accepted quantity must be greater than zero`;
      if (row.purchasePrice !== "" && !(Number(row.purchasePrice) > 0)) return `${label}: Purchase Price must be greater than zero, or leave it blank if you do not know it`;
      const discountPct = Number(row.discountPercentage || 0);
      if (Number.isNaN(discountPct) || discountPct < 0 || discountPct >= 100) return `${label}: Discount % must be at least 0 and below 100`;
      const splDiscPct = Number(row.splDiscountPercentage || 0);
      if (Number.isNaN(splDiscPct) || splDiscPct < 0 || splDiscPct >= 100) return `${label}: Special Discount % must be at least 0 and below 100`;
      const mrpVal = row.mrp === "" ? 0 : Number(row.mrp);
      const sellingVal = row.sellingPrice === "" ? 0 : Number(row.sellingPrice);
      if (mrpVal < 0) return `${label}: MRP cannot be negative`;
      if (sellingVal < 0) return `${label}: Rate cannot be negative`;
      if (mrpVal > 0 && sellingVal > 0 && sellingVal > mrpVal) return `${label}: Rate cannot be greater than MRP`;
    }
    return "";
  };

  /* ---- save ---- */
  const savePurchase = async (purchaseStatus) => {
    const error = validate(purchaseStatus);
    if (error) { setMessage({ type: "error", text: error }); return; }

    setSaving(true);
    setMessage(null);
    try {
      const enteredPaid = paidAmountInput === "" ? null : Number(paidAmountInput);
      const isPartialPayment =
        purchaseStatus !== "DRAFT"
        && paymentStatus === "PAID"
        && enteredPaid !== null
        && enteredPaid > 0
        && purchaseSummary.totalAmount > 0
        && enteredPaid < purchaseSummary.totalAmount;
      const effectiveStatus =
        paymentStatus === "PAID" && enteredPaid === 0 ? "UNPAID"
          : isPartialPayment ? "UNPAID"
            : paymentStatus;

      const payload = {
        storeId: Number(storeId),
        vendorId: Number(vendorId),
        vendorInvoiceNumber: invoiceNumber.trim(),
        invoiceDate,
        dueDate,
        paymentStatus: effectiveStatus,
        paymentMethod: effectiveStatus === "PAID" || isPartialPayment ? paymentMethod : null,
        editReason: editingBillId ? editReason.trim() : null,
        status: editingBillId ? (selectedBill?.status || purchaseStatus) : purchaseStatus,
        gstMode,
        priceMode: columnPriceMode,
        items: rows.filter((row) => !isEmptyRow(row)).map((enteredRow) => {
          const row = withBulkDiscount(enteredRow, bulkDiscountPct);
          const amounts = computeRowAmounts(row, columnPriceMode);
          return {
            itemId: row.itemId,
            productId: row.selectedPartNumber?.trim().toUpperCase() === row.partNumber.trim().toUpperCase() ? row.productId : null,
            localProductId: row.selectedPartNumber?.trim().toUpperCase() === row.partNumber.trim().toUpperCase() ? row.localProductId : null,
            partNumber: row.partNumber.trim(),
            itemName: row.itemName.trim(),
            stockUnit: row.stockUnit || "PCS",
            packSize: row.packSize || null,
            contentsUnit: row.contentsUnit || null,
            brandName: row.brandName.trim(),
            receivedQuantity: Number(row.quantity),
            damagedQuantity: Number(row.damagedQuantity || 0),
            rejectedQuantity: Number(row.rejectedQuantity || 0),
            purchasePrice: row.purchasePrice === "" ? null : Number(row.purchasePrice),
            discountPercentage: getCombinedDiscountPercentage(row, bulkDiscountPct),
            discountAmount: amounts.discountAmount,
            sellingPrice: row.sellingPrice === "" ? 0 : Number(row.sellingPrice),
            mrp: row.mrp === "" ? 0 : Number(row.mrp),
            priceSource: row.priceSource || "MRP",
            priceMode: columnPriceMode,
            hsnCode: row.hsnCode.trim() || null,
            categoryName: row.categoryName.trim() || null,
            masterName: row.masterName.trim() || null,
            description: row.description.trim() || null,
            oemNumber: row.oemNumber.trim() || null,
            gstPercentage: row.gstPercentage === "" ? null : Number(row.gstPercentage),
            rackNumber: row.rackNumber.trim() || null,
            lineTotal: amounts.lineTotal,
            taxableAmount: amounts.taxableAmount,
            gstAmount: amounts.gstAmount,
          };
        }),
      };

      const response = editingBillId
        ? await api.put(`/vendor-purchases/${editingBillId}`, payload)
        : await api.post("/vendor-purchases", payload);

      const savedReceiptId = response.data?.receiptId;
      if (isPartialPayment && savedReceiptId) {
        await api.post(`/vendor-purchases/${savedReceiptId}/payments`, {
          amount: enteredPaid,
          paymentMethod: paymentMethod || "CASH",
          paymentDate: invoiceDate || new Date().toISOString().slice(0, 10),
          remarks: "Initial payment recorded with bill",
          paidBy: user?.name || user?.username || undefined,
        });
      }

      const listRes = await api.get("/vendor-purchases", { params: { storeId: Number(storeId), summary: true } });
      setPurchases(Array.isArray(listRes.data) ? listRes.data : []);

      setMessage({ type: "success", text: response.data.message || "Bill saved successfully" });

      setRows([emptyRow()]);
      setInvoiceNumber("");
      setBulkDiscountPct("");
      setPaidAmountInput("");
      setInvoiceDate(new Date().toISOString().slice(0, 10));
      setDueDate(new Date().toISOString().slice(0, 10));
      setEditReason("");
      setEditingBillId(null);
      setSelectedBill(null);
      setImportPreview(null);
      setScreen("list");
    } catch (err) {
      setMessage({ type: "error", text: err.response?.data?.message || "Unable to receive stock" });
    } finally {
      setSaving(false);
    }
  };

  /* ---- vendor modal ---- */
  const openVendorModal = () => {
    setVendorForm({
      vendorName: "", phone: "", email: "", gstNumber: "", address: "",
      contactPerson: "", state: "", pincode: "",
    });
    setVendorModalStoreId(storeId || "");
    setVendorModalMessage(null);
    setVendorModalOpen(true);
  };

  const closeVendorModal = () => {
    if (vendorSaving) return;
    setVendorModalOpen(false);
    setVendorModalMessage(null);
  };

  const createVendor = async () => {
    const targetStoreId = isSuperAdmin ? vendorModalStoreId : storeId;
    if (!targetStoreId) return setVendorModalMessage({ type: "error", text: "Please select a store." });
    if (!vendorForm.vendorName.trim()) return setVendorModalMessage({ type: "error", text: "Vendor name is required" });
    if ((vendorForm.phone || !vendorForm.gstNumber) && !isValidVendorPhone(vendorForm.phone)) return setVendorModalMessage({ type: "error", text: VENDOR_PHONE_ERROR });
    if (!isValidGstValue(vendorForm.gstNumber)) return setVendorModalMessage({ type: "error", text: "GST number can only contain letters and numbers, up to 15 characters" });

    setVendorSaving(true);
    try {
      await api.post("/vendors", {
        ...vendorForm,
        storeId: Number(targetStoreId),
        email: vendorForm.email.trim() || null,
        gstNumber: vendorForm.gstNumber.trim().toUpperCase(),
        address: vendorForm.address.trim() || null,
        contactPerson: vendorForm.contactPerson.trim() || null,
        state: vendorForm.state.trim() || null,
        pincode: vendorForm.pincode.trim(),
      });

      if (String(targetStoreId) === String(storeId)) {
        const response = await api.get("/vendors", { params: { storeId: Number(storeId), activeOnly: true } });
        const data = Array.isArray(response.data) ? response.data : [];
        setVendors(data);
        const created = data.find(
          (vendor) => vendor.vendorName.toLowerCase() === vendorForm.vendorName.trim().toLowerCase()
        );
        setVendorId(created ? String(created.id) : "");
      }

      setVendorModalOpen(false);
      setVendorModalMessage(null);
      setVendorForm({
        vendorName: "", phone: "", email: "", gstNumber: "", address: "",
        contactPerson: "", state: "", pincode: "",
      });
      setMessage({ type: "success", text: "Vendor created successfully" });
    } catch (error) {
      setVendorModalMessage({
        type: "error",
        text: error.response?.data?.message || "Unable to create vendor",
      });
    } finally {
      setVendorSaving(false);
    }
  };

  const handleVendorChange = (value) => {
    if (value === "__add_vendor__") { openVendorModal(); return; }
    setVendorId(value);
    const chosenVendor = vendors.find((v) => String(v.id) === String(value));
    const chosenStore = stores.find((s) => String(s.id) === String(storeId));
    const vGst = String(chosenVendor?.gstNumber || "").trim();
    const sGst = String(chosenStore?.gstno || chosenStore?.gstNumber || "").trim();
    if (/^\d{2}/.test(vGst) && /^\d{2}/.test(sGst)) {
      setGstMode(vGst.slice(0, 2) === sGst.slice(0, 2) ? "CGST_SGST" : "IGST");
    }
  };

  /* ---- bill actions ---- */
  const startNewBill = () => {
    setEditingBillId(null);
    setSelectedBill(null);
    setVendorId("");
    setInvoiceNumber("");
    setBulkDiscountPct("");
    setPaidAmountInput("");
    const today = new Date().toISOString().slice(0, 10);
    setInvoiceDate(today);
    setDueDate(today);
    setPaymentStatus("PAID");
    setPaymentMethod("CASH");
    setEditReason("");
    setGstMode("CGST_SGST");
    setGstPercentage("18");
    setColumnPriceMode("GST_INCLUSIVE");
    setRows([emptyRow()]);
    setImportPreview(null);
    setMessage(null);
    setScreen("editor");
  };

  const openDraft = async (receiptId) => {
    setSaving(true);
    setMessage(null);
    try {
      const response = await api.post(`/vendor-purchases/${receiptId}/open`);
      const listRes = await api.get("/vendor-purchases", { params: { storeId: Number(storeId), summary: true } });
      setPurchases(Array.isArray(listRes.data) ? listRes.data : []);
      setMessage({ type: "success", text: response.data.message });
      setSelectedBill(response.data);
      setScreen("detail");
    } catch (error) {
      setMessage({ type: "error", text: error.response?.data?.message || "Unable to open the draft" });
    } finally {
      setSaving(false);
    }
  };

  const viewBill = async (receiptId) => {
    setSaving(true);
    setMessage(null);
    try {
      const response = await api.get(`/vendor-purchases/${receiptId}`);
      setSelectedBill(response.data);
      setScreen("detail");
    } catch (error) {
      setMessage({ type: "error", text: error.response?.data?.message || "Unable to load bill" });
    } finally {
      setSaving(false);
    }
  };

  const beginEdit = () => {
    if (!selectedBill) return;
    setEditingBillId(selectedBill.receiptId);
    // The saved purchase prices already include any bulk discount.
    setBulkDiscountPct("");
    setPaidAmountInput("");
    setVendorId(String(selectedBill.vendorId));
    setInvoiceNumber(selectedBill.vendorInvoiceNumber || "");
    setInvoiceDate(selectedBill.invoiceDate || "");
    setDueDate(selectedBill.dueDate || selectedBill.invoiceDate || "");
    setPaymentStatus(selectedBill.paymentStatus || "UNPAID");
    setPaymentMethod(selectedBill.paymentMethod || "CASH");
    setEditReason("");
    setGstMode(selectedBill.gstMode || "CGST_SGST");
    setColumnPriceMode(selectedBill.priceMode || "GST_INCLUSIVE");

    const loadedRows = (selectedBill.items || []).map((item) => ({
      ...emptyRow(),
      itemId: item.itemId,
      productId: item.productId,
      localProductId: item.localProductId,
      selectedPartNumber: item.partNumber,
      partNumber: item.partNumber || "",
      itemName: item.itemName || "",
      stockUnit: item.stockUnit || "PCS",
      packSize: item.packSize ?? null,
      contentsUnit: item.contentsUnit ?? null,
      brandName: item.brandName || "",
      categoryName: item.categoryName || "",
      masterName: item.masterName || "",
      description: item.description || "",
      oemNumber: item.oemNumber || "",
      hsnCode: item.hsnCode || "",
      quantity: String(item.receivedQuantity ?? item.acceptedQuantity ?? ""),
      purchasePrice: String(item.purchasePrice ?? ""),
      discountPercentage: String(item.discountPercentage ?? 0),
      mrp: String(item.mrp ?? ""),
      sellingPrice: String(item.sellingPrice ?? ""),
      gstPercentage: String(item.gstPercentage ?? gstPercentage),
      rackNumber: item.rackNumber || "",
      priceSource: item.priceSource || "MANUAL",
    }));
    setRows(
      loadedRows.length
        ? [...loadedRows, { ...emptyRow(), gstPercentage }]
        : [emptyRow()]
    );
    setMessage(null);
    setScreen("editor");
  };

  const exportBills = async () => {
    if (!visiblePurchases.length) { setMessage({type:"error",text:"No bills to export."}); return; }
    setSaving(true);
    try {
      const response = await api.post("/vendor-purchases/export", visiblePurchases.map(bill => bill.receiptId), {responseType:"blob"});
      const url = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href=url; link.download="vendor-bills.xlsx";
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      setMoreMenuOpen(false);
    } catch { setMessage({type:"error",text:"Unable to export vendor bills. Please retry."}); }
    finally { setSaving(false); }
  };

  const openBillImport = () => {
    setMoreMenuOpen(false);
    if (!storeId) {
      setMessage({ type: "error", text: "Select a store before importing bill items." });
      return;
    }
    setMessage(null);
    setScreen("import");
  };

  const loadImportedItems = async (uploadResult) => {
    setSaving(true);
    setMessage(null);
    try {
      const importedRows = Array.isArray(uploadResult?.rows) ? uploadResult.rows : [];
      const preparedRows = importedRows.map((imported) => ({
        ...emptyRow(),
        partNumber: imported.partNumber || "",
        itemName: imported.itemName || "",
        brandName: imported.brandName || "",
        hsnCode: imported.hsnCode || "",
        quantity: imported.quantity == null ? "" : String(imported.quantity),
        purchasePrice: imported.purchasePrice == null ? "" : String(imported.purchasePrice),
        mrp: imported.mrp == null ? "" : String(imported.mrp),
        sellingPrice: imported.sellingPrice == null ? "" : String(imported.sellingPrice),
        priceSource: imported.priceSource || "MANUAL",
        discountPercentage: imported.discountPercentage == null ? "0" : String(imported.discountPercentage),
        splDiscountPercentage: imported.splDiscountPercentage == null ? "" : String(imported.splDiscountPercentage),
        gstPercentage: imported.gstPercentage == null ? String(gstPercentage || "18") : String(imported.gstPercentage),
        rackNumber: imported.rackNumber || "",
        importStatus: imported.errors?.length ? "ERROR" : "NEW",
        importErrors: imported.errors || [],
        importRowNumber: imported.rowNumber,
      }));

      setEditingBillId(null);
      setSelectedBill(null);
      setVendorId(uploadResult?.matchedVendorId ? String(uploadResult.matchedVendorId) : "");
      setInvoiceNumber(uploadResult?.invoiceNumber || "");
      const today = new Date().toISOString().slice(0, 10);
      const parsedDate = uploadResult?.invoiceDate ? String(uploadResult.invoiceDate).slice(0, 10) : today;
      setInvoiceDate(parsedDate);
      setDueDate(parsedDate);
      if (uploadResult?.priceMode === "GST_EXCLUSIVE" || uploadResult?.priceMode === "GST_INCLUSIVE") {
        setColumnPriceMode(uploadResult.priceMode);
      }
      if (uploadResult?.gstMode === "IGST" || uploadResult?.gstMode === "CGST_SGST") {
        setGstMode(uploadResult.gstMode);
      }
      setBulkDiscountPct(
        Number(uploadResult?.bulkDiscountPct) > 0 ? String(uploadResult.bulkDiscountPct) : ""
      );
      setPaidAmountInput("");
      setPaymentStatus("UNPAID");
      setPaymentMethod("CASH");
      setEditReason("");
      if (preparedRows.some((r) => Number(r.splDiscountPercentage || 0) > 0)) {
        setVisibleCols((prev) => ({ ...prev, splDiscountPercent: true }));
      }
      setRows(
        preparedRows.length
          ? [...preparedRows, { ...emptyRow(), gstPercentage: String(gstPercentage || "18") }]
          : [{ ...emptyRow(), gstPercentage: String(gstPercentage || "18") }]
      );
      setImportPreview({
        fileName: uploadResult.fileName,
        totalRows: uploadResult.totalRows,
        invalidRows: uploadResult.invalidRows,
        existingCount: 0,
        newCount: importedRows.length,
        providerUsed: uploadResult.providerUsed || null,
        warnings: Array.isArray(uploadResult.warnings) ? uploadResult.warnings : [],
      });
      if (uploadResult?.providerUsed) {
        const warnCount = Array.isArray(uploadResult.warnings) ? uploadResult.warnings.length : 0;
        setMessage({
          type: warnCount > 0 ? "error" : "success",
          text: warnCount > 0
            ? `${uploadResult.providerUsed} read ${importedRows.length} row(s). ${uploadResult.warnings[0]}`
            : `${uploadResult.providerUsed} read ${importedRows.length} row(s) from ${uploadResult.fileName}. Please review before saving.`,
        });
      }
      setScreen("editor");
    } catch (error) {
      setMessage({
        type: "error",
        text: error.response?.data?.message || "Unable to prepare the bill preview",
      });
    } finally {
      setSaving(false);
    }
  };

  const toggleFilter = () => { setMoreMenuOpen(false); setFilterOpen((o) => !o); };
  const toggleMore = () => { setFilterOpen(false); setMoreMenuOpen((o) => !o); };

  /* ---- derived ---- */

  const purchaseSummary = (() => {
    let totalItems = 0;
    let unknownCostItems = 0;
    let taxableAmount = 0;
    let cgstAmount = 0;
    let sgstAmount = 0;
    let igstAmount = 0;
    let grandTotal = 0;
    let totalBeforeBulk = 0;

    rows.forEach((row) => {
      if (isEmptyRow(row)) return;
      // Same discounted price as the saved bill, so the total shown is the total saved.
      const a = computeRowAmounts(withBulkDiscount(row, bulkDiscountPct), columnPriceMode);
      totalBeforeBulk += computeRowAmounts(row, columnPriceMode).lineTotal;
      totalItems += 1;
      if (row.purchasePrice === "") unknownCostItems += 1;
      taxableAmount += a.taxableAmount;
      grandTotal += a.lineTotal;

      if (gstMode === "IGST") {
        igstAmount += a.gstAmount;
      } else {
        cgstAmount += a.gstAmount / 2;
        sgstAmount += a.gstAmount / 2;
      }
    });

    const bulkDiscountAmount = totalBeforeBulk - grandTotal;
    const roundOff = Math.round(grandTotal) - grandTotal;

    const roundedTotal = Math.round(grandTotal);
    const hasCustomPaid = paymentStatus === "PAID" && paidAmountInput !== "";
    const customPaidNum = hasCustomPaid ? Math.max(0, Number(paidAmountInput || 0)) : roundedTotal;
    const balanceDue =
      paymentStatus === "UNPAID"
        ? roundedTotal
        : paymentStatus === "PARTIALLY_PAID"
          ? Math.max(0, roundedTotal - Number(selectedBill?.amountPaid || 0))
        : hasCustomPaid
          ? Math.max(0, roundedTotal - customPaidNum)
          : 0;

    return {
      totalItems,
      unknownCostItems,
      taxableAmount: Number(taxableAmount.toFixed(2)),
      cgstAmount: Number(cgstAmount.toFixed(2)),
      sgstAmount: Number(sgstAmount.toFixed(2)),
      igstAmount: Number(igstAmount.toFixed(2)),
      totalGstAmount: Number((cgstAmount + sgstAmount + igstAmount).toFixed(2)),
      bulkDiscountAmount: Number(bulkDiscountAmount.toFixed(2)),
      roundOffAmount: Number(roundOff.toFixed(2)),
      totalAmount: roundedTotal,
      balanceDue: Number(balanceDue.toFixed(2)),
    };
  })();

  const normalizedSearch = billSearch.trim().toLowerCase();

  const visiblePurchases = purchases
    .filter((p) => statusFilter === "ALL" || displayBillStatus(p) === statusFilter)
    .filter((p) => !normalizedSearch || [
      p.vendorInvoiceNumber, p.receiptNumber, p.vendorName, displayBillStatus(p),
    ].some((v) => String(v || "").toLowerCase().includes(normalizedSearch)))
    .sort((a, b) => {
      if (sortMode === "OLDEST") return String(a.invoiceDate).localeCompare(String(b.invoiceDate));
      if (sortMode === "AMOUNT_HIGH") return Number(b.totalAmount || 0) - Number(a.totalAmount || 0);
      if (sortMode === "AMOUNT_LOW") return Number(a.totalAmount || 0) - Number(b.totalAmount || 0);
      return String(b.invoiceDate).localeCompare(String(a.invoiceDate));
    });

  const paidBills = purchases.filter((b) => b.status !== "DRAFT" && b.paymentStatus === "PAID");
  const balanceBills = purchases.filter((b) => b.status !== "DRAFT" && b.paymentStatus === "UNPAID");
  const paidValue = paidBills.reduce((t, b) => t + Number(b.totalAmount || 0), 0);
  const balanceValue = balanceBills.reduce((t, b) => t + Number(b.balanceDue ?? b.totalAmount ?? 0), 0);

  /* =======================================================
     RENDER
     ======================================================= */
  return (
    <section className="vp-page">
      {/* ===================== LIST VIEW ===================== */}
      {screen === "list" && (
        <div className="vp-list-page">
          <header className="vp-list-header">
            <div className="vp-list-title-group">
              <div className="vp-list-title-icon">
                <ReceiptText size={21} />
              </div>
              <div>
                <span className="vp-list-eyebrow">Purchases</span>
                <h1 className="vp-page-title">Vendor bills</h1>
                <p className="vp-page-subtitle">
                  Review supplier invoices, payment status and stock receipts.
                </p>
              </div>
            </div>

            <div className="vp-list-header-actions">
              <div className="vp-list-search">
                <Search size={16} />
                <input
                  value={billSearch}
                  onChange={(e) => setBillSearch(e.target.value)}
                  placeholder="Search bills or vendors"
                />
                {billSearch && (
                  <button type="button" onClick={() => setBillSearch("")} aria-label="Clear">
                    <X size={14} />
                  </button>
                )}
              </div>

              {isSuperAdmin && (
                <label className="vp-store-filter-field">
                  <span>Store</span>
                  <select
                    value={storeId}
                    onFocus={loadStores}
                    onChange={(e) => setStoreId(e.target.value)}
                    className="vp-store-filter-select"
                  >
                    <option value="">Select store</option>
                    {stores.map((s) => (
                      <option key={s.id} value={s.id}>{s.storeName}</option>
                    ))}
                  </select>
                </label>
              )}

              <div ref={filterRef} className="vp-relative">
                <button
                  type="button"
                  className={`vp-toolbar-button${statusFilter !== "ALL" ? " is-active" : ""}`}
                  onClick={toggleFilter}
                >
                  <Filter size={16} /> Filter
                </button>
                {filterOpen && (
                  <div className="vp-filter-menu">
                    <label className="vp-filter-label">
                      Status
                      <select
                        className="vp-filter-select"
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                      >
                        <option value="ALL">All statuses</option>
                        <option value="PAID">Paid</option>
                        <option value="PARTIALLY_PAID">Partially Paid</option>
                        <option value="UNPAID">Unpaid</option>
                        <option value="DRAFT">Draft</option>
                      </select>
                    </label>
                  </div>
                )}
              </div>

              <div ref={moreRef} className="vp-relative">
                <button type="button" className="vp-toolbar-button" onClick={toggleMore}>
                  <MoreHorizontal size={17} /> More
                </button>
                {moreMenuOpen && (
                  <div className="vp-more-menu">
                    {canCreateBill && (
                      <button type="button" onClick={openBillImport}>
                        <Upload size={15} /> Import Bills
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSortMode((m) =>
                          m === "NEWEST" ? "OLDEST" :
                          m === "OLDEST" ? "AMOUNT_HIGH" :
                          m === "AMOUNT_HIGH" ? "AMOUNT_LOW" : "NEWEST"
                        );
                        setMoreMenuOpen(false);
                      }}
                    >
                      <Filter size={15} /> Sort: {sortLabel(sortMode)}
                    </button>
                    <button type="button" disabled={saving} onClick={exportBills}>
                      <Download size={15} /> Export Bills
                    </button>
                  </div>
                )}
              </div>

              {canCreateBill && (
                <>
                  <button
                    type="button"
                    className="vp-upload-bill-btn"
                    onClick={() => setUploadBillModalOpen(true)}
                  >
                    <ScanLine size={16} />
                    <span>Upload Purchase Bill</span>
                  </button>
                  <button type="button" className="vp-primary-button" onClick={startNewBill}>
                    <CirclePlus size={16} /> New Bill
                  </button>
                </>
              )}
            </div>
          </header>

          <div className="vp-financial-summary">
            <div className="vp-financial-metric">
              <div className="vp-metric-icon vp-metric-icon--paid"><PackageCheck size={18} /></div>
              <div>
                <span>Paid bills</span>
                <strong>{formatMoney(paidValue)}</strong>
                <small>{paidBills.length} completed bill{paidBills.length === 1 ? "" : "s"}</small>
              </div>
            </div>
            <div className="vp-financial-metric">
              <div className="vp-metric-icon vp-metric-icon--due"><AlertTriangle size={18} /></div>
              <div>
                <span>Balance due</span>
                <strong>{formatMoney(balanceValue)}</strong>
                <small>{balanceBills.length} unpaid bill{balanceBills.length === 1 ? "" : "s"}</small>
              </div>
            </div>
          </div>

          {statusFilter !== "ALL" && (
            <div className="vp-list-tools">
              <span>Showing status: <strong>{statusFilter}</strong></span>
              <button type="button" onClick={() => setStatusFilter("ALL")}>Clear filter</button>
              <span className="vp-result-count">
                {visiblePurchases.length} result{visiblePurchases.length === 1 ? "" : "s"}
              </span>
            </div>
          )}

          {message && (
            <div className={message.type === "error" ? "vp-error" : "vp-success"}>
              {message.text}
            </div>
          )}

          <div className="vp-bill-table-wrap">
            <table className="vp-bill-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Bill Number</th>
                  <th>Vendor Name</th>
                  <th>Status</th>
                  <th>Due Date</th>
                  <th style={{ textAlign: "right" }}>Amount</th>
                  <th style={{ textAlign: "right" }}>Balance Due</th>
                  <th style={{ textAlign: "right" }}>Payment</th>
                </tr>
              </thead>
              <tbody>
                {!storeId ? (
                  <tr>
                    <td colSpan="8" className="vp-empty-bills">
                      <div className="vp-empty-state">
                        <div className="vp-empty-state-icon"><ReceiptText size={24} /></div>
                        <strong>Select a store</strong>
                        <span>Choose a store above to view its vendor bills and balances.</span>
                      </div>
                    </td>
                  </tr>
                ) : visiblePurchases.length === 0 ? (
                  <tr>
                    <td colSpan="8" className="vp-empty-bills">
                      <div className="vp-empty-state">
                        <div className="vp-empty-state-icon"><ReceiptText size={24} /></div>
                        <strong>No vendor bills yet</strong>
                        <span>Create a new bill or import supplier items to begin receiving stock.</span>
                        <button type="button" className="vp-empty-state-button" onClick={startNewBill}>
                          <CirclePlus size={15} /> Create first bill
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  visiblePurchases.map((bill) => (
                    <tr key={bill.receiptId} onClick={() => viewBill(bill.receiptId)}>
                      <td>{formatDate(bill.invoiceDate)}</td>
                      <td>
                        <button
                          type="button"
                          className="vp-bill-link"
                          onClick={(e) => { e.stopPropagation(); viewBill(bill.receiptId); }}
                        >
                          {bill.vendorInvoiceNumber}
                        </button>
                      </td>
                      <td>{bill.vendorName || "—"}</td>
                      <td>
                        <span className={`vp-status-pill vp-status--${displayBillStatus(bill).toLowerCase()}`}>
                          {displayBillStatus(bill).replace(/_/g, " ")}
                        </span>
                      </td>
                      <td>{formatDate(bill.dueDate || bill.invoiceDate)}</td>
                      <td style={{ textAlign: "right" }}>{formatMoney(bill.totalAmount)}</td>
                      <td style={{ textAlign: "right" }}>{formatMoney(bill.balanceDue)}</td>
                      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                        {bill.status !== "DRAFT" && (
                          <button
                            type="button"
                            className={`vp-pay-row-btn${Number(bill.balanceDue || 0) > 0 ? " is-due" : ""}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setPaymentModalBill(bill);
                            }}
                          >
                            {Number(bill.balanceDue || 0) > 0 ? "Pay" : "History"}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ===================== IMPORT VIEW ===================== */}
      {screen === "import" && (
        <VendorBillBulkUploader
          storeId={storeId}
          onBack={() => setScreen("list")}
          onParsed={loadImportedItems}
        />
      )}

      {/* ===================== DETAIL VIEW ===================== */}
      {screen === "detail" && selectedBill && (
        <VendorPurchaseInvoiceView
          bill={selectedBill}
          onBack={() => setScreen("list")}
          onEdit={beginEdit}
          onOpenDraft={openDraft}
          onManagePayments={(b) => setPaymentModalBill(b)}
          saving={saving}
        />
      )}

      <UploadBillModal
        open={uploadBillModalOpen}
        storeId={storeId}
        onClose={() => setUploadBillModalOpen(false)}
        onParsed={loadImportedItems}
      />

      <VendorBillPaymentModal
        open={Boolean(paymentModalBill)}
        bill={paymentModalBill}
        paidBy={user?.name || user?.username || "Staff"}
        onClose={() => setPaymentModalBill(null)}
        onSaved={async () => {
          if (!storeId) return;
          const listRes = await api.get("/vendor-purchases", { params: { storeId: Number(storeId), summary: true } });
          const nextList = Array.isArray(listRes.data) ? listRes.data : [];
          setPurchases(nextList);
          if (selectedBill?.receiptId && paymentModalBill?.receiptId === selectedBill.receiptId) {
            const detailRes = await api.get(`/vendor-purchases/${selectedBill.receiptId}`);
            setSelectedBill(detailRes.data);
          }
          setMessage({ type: "success", text: "Vendor payment recorded successfully." });
        }}
      />

      {/* ===================== EDITOR VIEW ===================== */}
      {screen === "editor" && (
        <div className="vp-editor-page">
          <header className="vp-editor-header">
            <div className="vp-editor-header-left">
              <button
                type="button"
                onClick={() => setScreen(editingBillId ? "detail" : "list")}
                className="vp-back-button"
                aria-label="Back"
              >
                <ArrowLeft size={18} />
              </button>
              <div>
                <h1 className="vp-editor-page-title">
                  {editingBillId ? "Edit Bill" : "New Bill"}
                </h1>
                <span className="vp-editor-subheading">
                  {importPreview
                    ? `Imported from ${importPreview.fileName}`
                    : "Supplier invoice and stock receipt"}
                </span>
              </div>
            </div>

            <div className="vp-editor-header-right">
              {isSuperAdmin && (
                <label className="vp-header-store-field">
                  <span>Receiving store</span>
                  <select
                    value={storeId}
                    onFocus={loadStores}
                    onChange={(e) => setStoreId(e.target.value)}
                    className="vp-header-store-select"
                  >
                    <option value="">Select store</option>
                    {stores.map((s) => (
                      <option key={s.id} value={s.id}>{s.storeName}</option>
                    ))}
                  </select>
                </label>
              )}
              {canCreateBill && !editingBillId && (
                <button
                  type="button"
                  className="vp-upload-bill-btn"
                  onClick={() => setUploadBillModalOpen(true)}
                >
                  <ScanLine size={16} />
                  <span>Upload Purchase Bill</span>
                </button>
              )}
            </div>
          </header>

          <main className="vp-editor-canvas">
            <div className="vp-editor-content">
              {/* ===== METADATA — single row ===== */}
              <section className="vp-meta-section">
                <div className="vp-meta-row">
                  <label className="vp-meta-item">
                    <span className="vp-field-label">
                      Vendor Name <span className="vp-required-star">*</span>
                    </span>
                    <select
                      value={vendorId}
                      onChange={(e) => handleVendorChange(e.target.value)}
                      className="vp-meta-input"
                    >
                      <option value="">Select vendor</option>
                      {vendors.map((v) => (
                        <option key={v.id} value={v.id}>{v.vendorName}</option>
                      ))}
                      <option value="__add_vendor__">+ Add New Vendor</option>
                    </select>
                  </label>

                  <label className="vp-meta-item">
                    <span className="vp-field-label">
                      Bill Number <span className="vp-required-star">*</span>
                    </span>
                    <input
                      className="vp-meta-input"
                      value={invoiceNumber}
                      onChange={(e) => setInvoiceNumber(e.target.value)}
                      placeholder="e.g. INV-1023"
                    />
                  </label>

                  <label className="vp-meta-item">
                    <span className="vp-field-label">
                      Bill Date <span className="vp-required-star">*</span>
                    </span>
                    <input
                      type="date"
                      className="vp-meta-input"
                      value={invoiceDate}
                      onChange={(e) => setInvoiceDate(e.target.value)}
                    />
                  </label>

                  <label className="vp-meta-item">
                    <span className="vp-field-label">
                      Payment Status <span className="vp-required-star">*</span>
                    </span>
                    <select
                      className="vp-meta-input"
                      value={paymentStatus}
                      disabled={paymentStatus === "PARTIALLY_PAID"}
                      title={paymentStatus === "PARTIALLY_PAID" ? "Add the remaining payment from the bill's payments" : undefined}
                      onChange={(e) => {
                        setPaymentStatus(e.target.value);
                        if (e.target.value !== "PAID") setPaidAmountInput("");
                      }}
                    >
                      <option value="PAID">Paid</option>
                      {paymentStatus === "PARTIALLY_PAID" && (
                        <option value="PARTIALLY_PAID">Partially Paid</option>
                      )}
                      <option value="UNPAID">Unpaid</option>
                    </select>
                  </label>

                  <label className="vp-meta-item">
                    <span className="vp-field-label">
                      Due Date <span className="vp-required-star">*</span>
                    </span>
                    <input
                      type="date"
                      className="vp-meta-input"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                    />
                  </label>

                  <label className="vp-meta-item">
                    <span className="vp-field-label">
                      Payment Method
                      {paymentStatus === "PAID" && <span className="vp-required-star"> *</span>}
                    </span>
                    <select
                      className="vp-meta-input"
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      disabled={paymentStatus !== "PAID"}
                    >
                      <option value="CASH">Cash</option>
                      <option value="UPI">UPI</option>
                      <option value="CARD">Card</option>
                      <option value="IMPS">IMPS</option>
                      <option value="NEFT">NEFT</option>
                      <option value="RTGS">RTGS</option>
                      <option value="CHEQUE">Cheque</option>
                    </select>
                  </label>
                </div>

                {editingBillId && (
                  <div className="vp-meta-row vp-meta-row--full">
                    <label className="vp-meta-item vp-meta-item--full">
                      <span className="vp-field-label">
                        Reason for Editing <span className="vp-required-star">*</span>
                      </span>
                      <input
                        className="vp-meta-input"
                        value={editReason}
                        onChange={(e) => setEditReason(e.target.value)}
                        placeholder="Explain why this saved bill is being changed"
                      />
                    </label>
                  </div>
                )}
              </section>

              {/* ===== MESSAGES ===== */}
              {message && (
                <div
                  ref={messageRef}
                  className={`vp-editor-message ${
                    message.type === "error"
                      ? "vp-editor-message--error"
                      : "vp-editor-message--success"
                  }`}
                >
                  {message.type === "error" && <AlertTriangle size={20} />}
                  <div className="vp-editor-message-copy">
                    <strong>
                      {message.type === "error"
                        ? "Bill cannot be saved yet"
                        : "Completed"}
                    </strong>
                    <span>{message.text}</span>
                  </div>
                </div>
              )}

              {/* ===== ITEMS TABLE ===== */}
              <section className="vp-items-card">
                <div className="vp-items-heading">
                  <div>
                    <strong className="vp-items-title">Item details</strong>
                    <span className="vp-items-subtitle">
                      Search an existing part or enter a new item.
                    </span>
                  </div>

                  <div className="vp-items-heading-right">
                    <button
                      type="button"
                      className="vp-autocalc-btn"
                      onClick={autoCalculateAllRows}
                      title="Calculate missing prices for all rows at once using each row's entered price, Disc %, Spl Disc %, and GST %"
                    >
                      <Calculator size={14} />
                      <span>Auto-calculate</span>
                    </button>

                    <div className="vp-cols-menu-wrap" ref={colsMenuRef}>
                      <button
                        type="button"
                        className={`vp-cols-dots-btn ${colsMenuOpen ? "is-open" : ""}`}
                        onClick={() => setColsMenuOpen((open) => !open)}
                        title="Show / hide columns"
                        aria-label="Column settings"
                      >
                        <MoreVertical size={16} />
                      </button>

                      {colsMenuOpen && (
                        <div className="vp-cols-popover">
                          <div className="vp-cols-popover-head">
                            <strong>Columns</strong>
                            <button
                              type="button"
                              className="vp-cols-reset-link"
                              onClick={resetVisibleColumns}
                            >
                              Reset
                            </button>
                          </div>

                          <div className="vp-cols-section-label">SHOW / HIDE COLUMNS</div>

                          <div className="vp-cols-list">
                            {ITEM_TABLE_COLUMNS.filter((col) => col.id !== "slNo" && col.id !== "action").map((col) => (
                              <label
                                key={col.id}
                                className={`vp-cols-item ${col.locked ? "is-locked" : ""} ${col.extra && isColVisible(col.id) ? "is-extra-active" : ""}`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isColVisible(col.id)}
                                  disabled={Boolean(col.locked)}
                                  onChange={() => toggleColumn(col.id)}
                                />
                                <span className="vp-cols-item-label">{col.label}</span>
                                {col.locked && <Lock size={11} className="vp-cols-lock" />}
                              </label>
                            ))}
                          </div>

                          <div className="vp-cols-popover-foot">
                            <button
                              type="button"
                              className="vp-cols-width-reset-btn"
                              onClick={() => {
                                resetAllItemCols();
                                setColsMenuOpen(false);
                              }}
                            >
                              <RotateCcw size={12} />
                              <span>Reset column widths</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="vp-table-wrap">
                  <table
                    ref={itemsTableRef}
                    className="vp-items-table"
                    style={{
                      width: hasItemCustomWidths ? `${visibleTableTotalWidth}px` : "100%",
                      minWidth: hasItemCustomWidths ? `${visibleTableTotalWidth}px` : "100%",
                      tableLayout: "fixed",
                    }}
                  >
                    <colgroup>
                      {visibleItemColumns.map((col) => (
                        <col
                          key={col.id}
                          style={{
                            width: hasItemCustomWidths
                              ? `${itemColWidths[col.id] ?? col.defaultWidth}px`
                              : `${((col.defaultWidth / visibleDefaultWidth) * 100).toFixed(3)}%`,
                          }}
                        />
                      ))}
                    </colgroup>
                    <thead>
                      <tr>
                        <th style={{ width: hasItemCustomWidths ? `${itemColWidths.slNo}px` : undefined }}>
                          <span>Sl. No.</span>
                          <div
                            className="vp-col-resizer"
                            onMouseDown={(e) => startItemColResize("slNo", e)}
                            onDoubleClick={() => resetItemCol("slNo")}
                            title="Drag to resize, double-click to reset"
                          />
                        </th>
                        <th style={{ width: hasItemCustomWidths ? `${itemColWidths.partNumber}px` : undefined }}>
                          <span>Part No.</span>
                          <div
                            className="vp-col-resizer"
                            onMouseDown={(e) => startItemColResize("partNumber", e)}
                            onDoubleClick={() => resetItemCol("partNumber")}
                            title="Drag to resize, double-click to reset"
                          />
                        </th>
                        <th style={{ width: hasItemCustomWidths ? `${itemColWidths.itemName}px` : undefined }}>
                          <span>Item Name</span>
                          <div
                            className="vp-col-resizer"
                            onMouseDown={(e) => startItemColResize("itemName", e)}
                            onDoubleClick={() => resetItemCol("itemName")}
                            title="Drag to resize, double-click to reset"
                          />
                        </th>
                        {isColVisible("brandName") && (
                        <th style={{ width: hasItemCustomWidths ? `${itemColWidths.brandName}px` : undefined }}>
                          <span>Brand</span>
                          <div
                            className="vp-col-resizer"
                            onMouseDown={(e) => startItemColResize("brandName", e)}
                            onDoubleClick={() => resetItemCol("brandName")}
                            title="Drag to resize, double-click to reset"
                          />
                        </th>
                        )}
                        {isColVisible("hsnCode") && (
                        <th style={{ width: hasItemCustomWidths ? `${itemColWidths.hsnCode}px` : undefined }}>
                          <span>HSN</span>
                          <div
                            className="vp-col-resizer"
                            onMouseDown={(e) => startItemColResize("hsnCode", e)}
                            onDoubleClick={() => resetItemCol("hsnCode")}
                            title="Drag to resize, double-click to reset"
                          />
                        </th>
                        )}
                        {isColVisible("quantity") && (
                        <th style={{ width: hasItemCustomWidths ? `${itemColWidths.quantity}px` : undefined }}>
                          <span>Qty</span>
                          <div
                            className="vp-col-resizer"
                            onMouseDown={(e) => startItemColResize("quantity", e)}
                            onDoubleClick={() => resetItemCol("quantity")}
                            title="Drag to resize, double-click to reset"
                          />
                        </th>
                        )}
                        {isColVisible("purchasePrice") && (
                        <th
                          className="vp-th-pp"
                          style={{ width: hasItemCustomWidths ? `${itemColWidths.purchasePrice}px` : undefined }}
                        >
                          <div className="vp-th-pp-inner">
                            <span className="vp-th-pp-label">Purchase Price</span>
                            <select
                              className={`vp-th-pp-mode ${
                                columnPriceMode === "GST_INCLUSIVE" ? "is-inclusive" : "is-exclusive"
                              }`}
                              value={columnPriceMode}
                              onChange={(e) => applyColumnPriceMode(e.target.value)}
                              title="With or without tax"
                            >
                              <option value="GST_INCLUSIVE">With Tax</option>
                              <option value="GST_EXCLUSIVE">Without Tax</option>
                            </select>
                          </div>
                          <div
                            className="vp-col-resizer"
                            onMouseDown={(e) => startItemColResize("purchasePrice", e)}
                            onDoubleClick={() => resetItemCol("purchasePrice")}
                            title="Drag to resize, double-click to reset"
                          />
                        </th>
                        )}
                        {isColVisible("mrp") && (
                        <th style={{ width: hasItemCustomWidths ? `${itemColWidths.mrp}px` : undefined }}>
                          <span>MRP</span>
                          <div
                            className="vp-col-resizer"
                            onMouseDown={(e) => startItemColResize("mrp", e)}
                            onDoubleClick={() => resetItemCol("mrp")}
                            title="Drag to resize, double-click to reset"
                          />
                        </th>
                        )}
                        {isColVisible("sellingPrice") && (
                        <th style={{ width: hasItemCustomWidths ? `${itemColWidths.sellingPrice}px` : undefined }}>
                          <span>Rate</span>
                          <div
                            className="vp-col-resizer"
                            onMouseDown={(e) => startItemColResize("sellingPrice", e)}
                            onDoubleClick={() => resetItemCol("sellingPrice")}
                            title="Drag to resize, double-click to reset"
                          />
                        </th>
                        )}
                        {isColVisible("discountPercent") && (
                        <th style={{ width: hasItemCustomWidths ? `${itemColWidths.discountPercent}px` : undefined }}>
                          <span>Disc %</span>
                          <div
                            className="vp-col-resizer"
                            onMouseDown={(e) => startItemColResize("discountPercent", e)}
                            onDoubleClick={() => resetItemCol("discountPercent")}
                            title="Drag to resize, double-click to reset"
                          />
                        </th>
                        )}
                        {isColVisible("discountAmount") && (
                        <th style={{ width: hasItemCustomWidths ? `${itemColWidths.discountAmount}px` : undefined }}>
                          <span>Disc (₹)</span>
                          <div
                            className="vp-col-resizer"
                            onMouseDown={(e) => startItemColResize("discountAmount", e)}
                            onDoubleClick={() => resetItemCol("discountAmount")}
                            title="Drag to resize, double-click to reset"
                          />
                        </th>
                        )}
                        {isColVisible("splDiscountPercent") && (
                        <th style={{ width: hasItemCustomWidths ? `${itemColWidths.splDiscountPercent}px` : undefined }}>
                          <span>Spl Disc %</span>
                          <div
                            className="vp-col-resizer"
                            onMouseDown={(e) => startItemColResize("splDiscountPercent", e)}
                            onDoubleClick={() => resetItemCol("splDiscountPercent")}
                            title="Drag to resize, double-click to reset"
                          />
                        </th>
                        )}
                        {isColVisible("gstPercent") && (
                        <th
                          className="vp-th-pp"
                          style={{ width: hasItemCustomWidths ? `${itemColWidths.gstPercent}px` : undefined }}
                        >
                          <div className="vp-th-pp-inner">
                            <span className="vp-th-pp-label">GST</span>
                            <select
                              className="vp-th-pp-mode"
                              value={Number(gstPercentage) === 0 ? "CGST_SGST:0" : `${gstMode}:${Number(gstPercentage) || 18}`}
                              onChange={(e) => {
                                const [nextMode, nextRateRaw] = e.target.value.split(":");
                                const nextRate = String(Number(nextRateRaw));
                                setGstMode(nextMode);
                                setGstPercentage(nextRate);
                                setRows((current) =>
                                  current.map((row) => ({ ...row, gstPercentage: nextRate }))
                                );
                              }}
                              title="Select GST slab (CGST + SGST or IGST)"
                              aria-label="Bill GST rate and type"
                            >
                              <optgroup label="GST (CGST + SGST)">
                                <option value="CGST_SGST:5">GST 5%</option>
                                <option value="CGST_SGST:12">GST 12%</option>
                                <option value="CGST_SGST:18">GST 18%</option>
                                <option value="CGST_SGST:28">GST 28%</option>
                              </optgroup>
                              <optgroup label="IGST">
                                <option value="IGST:5">IGST 5%</option>
                                <option value="IGST:12">IGST 12%</option>
                                <option value="IGST:18">IGST 18%</option>
                                <option value="IGST:28">IGST 28%</option>
                              </optgroup>
                              <option value="CGST_SGST:0">No Tax</option>
                            </select>
                          </div>
                          <div
                            className="vp-col-resizer"
                            onMouseDown={(e) => startItemColResize("gstPercent", e)}
                            onDoubleClick={() => resetItemCol("gstPercent")}
                            title="Drag to resize, double-click to reset"
                          />
                        </th>
                        )}
                        {isColVisible("rackLocation") && (
                        <th style={{ width: hasItemCustomWidths ? `${itemColWidths.rackLocation}px` : undefined }}>
                          <span>Rack</span>
                          <div
                            className="vp-col-resizer"
                            onMouseDown={(e) => startItemColResize("rackLocation", e)}
                            onDoubleClick={() => resetItemCol("rackLocation")}
                            title="Drag to resize, double-click to reset"
                          />
                        </th>
                        )}
                        <th
                          style={{
                            width: hasItemCustomWidths ? `${itemColWidths.amount}px` : undefined,
                            textAlign: "center",
                          }}
                        >
                          <span>Amount</span>
                          <div
                            className="vp-col-resizer"
                            onMouseDown={(e) => startItemColResize("amount", e)}
                            onDoubleClick={() => resetItemCol("amount")}
                            title="Drag to resize, double-click to reset"
                          />
                        </th>
                        <th style={{ width: hasItemCustomWidths ? `${itemColWidths.action}px` : undefined }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row, index) => (
                        <tr key={row.key}>
                          <td className="vp-row-number">{index + 1}</td>

                          <td>
                            <SuggestionInput
                              row={row}
                              field="partNumber"
                              placeholder="Part number"
                              inputRef={(el) => { firstInputRefs.current[row.key] = el; }}
                              suggestions={
                                suggestionFocus?.key === row.key &&
                                suggestionFocus?.field === "partNumber"
                                  ? suggestions[row.key] || []
                                  : []
                              }
                              onChange={findSuggestions}
                              onSelect={selectSuggestion}
                            />
                          </td>

                          <td>
                            <SuggestionInput
                              row={row}
                              field="itemName"
                              placeholder="Item name"
                              suggestions={
                                suggestionFocus?.key === row.key &&
                                suggestionFocus?.field === "itemName"
                                  ? suggestions[row.key] || []
                                  : []
                              }
                              onChange={findSuggestions}
                              onSelect={selectSuggestion}
                            />
                          </td>

                          {isColVisible("brandName") && (
                          <td>
                            <CellInput
                              value={row.brandName}
                              placeholder="Brand"
                              onChange={(v) => updateRow(row.key, "brandName", v)}
                            />
                          </td>
                          )}

                          {isColVisible("hsnCode") && (
                          <td>
                            <CellInput
                              value={row.hsnCode}
                              placeholder="8708"
                              onChange={(v) => updateRow(row.key, "hsnCode", v)}
                            />
                          </td>
                          )}

                          {isColVisible("quantity") && (
                          <td>
                            <CellInput
                              type="number"
                              value={row.quantity}
                              placeholder="0"
                              step="1"
                              onChange={(v) => updateRow(row.key, "quantity", v)}
                            />
                          </td>
                          )}

                          {isColVisible("purchasePrice") && (
                          <td className={row.autoCalcFields?.purchasePrice ? "vp-cell-autocalc" : undefined}>
                            <input
                              type="number"
                              min="0"
                              step="10"
                              className="vp-cell-input is-numeric"
                              value={row.purchasePrice}
                              onChange={(e) =>
                                updatePriceRow(row.key, "purchasePrice", e.target.value)
                              }
                              placeholder={isEmptyRow(row) ? "0.00" : "Unknown"}
                              title={row.autoCalcFields?.purchasePrice ? "Auto-calculated" : undefined}
                            />
                          </td>
                          )}

                          {isColVisible("mrp") && (
                          <td className={row.autoCalcFields?.mrp ? "vp-cell-autocalc" : undefined}>
                            <CellInput
                              type="number"
                              value={row.mrp}
                              placeholder="Optional"
                              step="10"
                              onChange={(v) => updatePriceRow(row.key, "mrp", v)}
                            />
                          </td>
                          )}

                          {isColVisible("sellingPrice") && (
                          <td className={row.autoCalcFields?.sellingPrice ? "vp-cell-autocalc" : undefined}>
                            <CellInput
                              type="number"
                              value={row.sellingPrice}
                              placeholder="Optional"
                              step="10"
                              onChange={(v) => updatePriceRow(row.key, "sellingPrice", v)}
                            />
                          </td>
                          )}

                          {isColVisible("discountPercent") && (
                          <td>
                            <input
                              type="number"
                              min="0"
                              max="99.99"
                              step="0.01"
                              className="vp-cell-input is-numeric"
                              value={row.discountPercentage}
                              onChange={(e) =>
                                updatePriceRow(row.key, "discountPercentage", e.target.value)
                              }
                              onWheel={(e) => e.currentTarget.blur()}
                              placeholder="0"
                            />
                          </td>
                          )}

                          {isColVisible("discountAmount") && (
                          <td>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              className="vp-cell-input is-numeric"
                              value={(() => {
                                if (row.discountAmount !== "" && row.discountAmount != null) {
                                  return row.discountAmount;
                                }
                                const qty = Math.max(0, Number(row.quantity || 0));
                                const rate = Math.max(0, Number(row.sellingPrice || 0));
                                const pct = Math.min(99.99, Math.max(0, Number(row.discountPercentage || 0)));
                                const discAmt =
                                  rate > 0 && qty > 0 && pct > 0
                                    ? Number(((rate * qty * pct) / 100).toFixed(2))
                                    : 0;
                                return discAmt > 0 ? String(discAmt) : "";
                              })()}
                              onChange={(e) =>
                                updatePriceRow(row.key, "discountAmount", e.target.value)
                              }
                              onWheel={(e) => e.currentTarget.blur()}
                              placeholder="0.00"
                              title="Discount amount (₹) — editing updates Disc %"
                            />
                          </td>
                          )}

                          {isColVisible("splDiscountPercent") && (
                          <td>
                            <input
                              type="number"
                              min="0"
                              max="99.99"
                              step="0.01"
                              className="vp-cell-input is-numeric"
                              value={row.splDiscountPercentage}
                              onChange={(e) =>
                                updatePriceRow(row.key, "splDiscountPercentage", e.target.value)
                              }
                              onWheel={(e) => e.currentTarget.blur()}
                              placeholder="0"
                            />
                          </td>
                          )}

                          {isColVisible("gstPercent") && (
                          <td className="vp-gst-cell">
                            <div className="vp-gst-cell-inner">
                              <div className="vp-gst-cell-val">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  step="0.01"
                                  className="vp-cell-input is-numeric vp-gst-input"
                                  value={row.gstPercentage}
                                  onChange={(e) =>
                                    updatePriceRow(row.key, "gstPercentage", e.target.value)
                                  }
                                  onWheel={(e) => e.currentTarget.blur()}
                                  placeholder="18"
                                />
                                <span className="vp-gst-pct-sign">%</span>
                              </div>
                              <span className="vp-gst-sub">
                                {Number(row.gstPercentage || 0) === 0
                                  ? "No Tax"
                                  : gstMode === "IGST"
                                    ? "IGST"
                                    : "CGST + SGST"}
                              </span>
                            </div>
                          </td>
                          )}

                          {isColVisible("rackLocation") && (
                          <td>
                            <CellInput
                              value={row.rackNumber}
                              placeholder="A-12"
                              onChange={(v) => updateRow(row.key, "rackNumber", v)}
                            />
                          </td>
                          )}

                          <td className="vp-amount-cell">
                            {row.purchasePrice === "" && !isEmptyRow(row) ? "Unknown" : formatMoney(
                              computeRowAmounts(row, columnPriceMode).lineTotal
                            )}
                          </td>

                          <td>
                            <button
                              type="button"
                              onClick={() => removeRow(row.key)}
                              className="vp-delete-button"
                              title="Remove row"
                            >
                              <Trash2 size={13} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="vp-items-footer">
                  <button
                    type="button"
                    onClick={addRow}
                    className="vp-add-row-button"
                  >
                    <CirclePlus size={15} />
                    Add Row
                  </button>
                </div>
              </section>

              {/* ===== SUMMARY ===== */}
              <section className="vp-summary-section">
                <div className="vp-summary-card">
                  <h3 className="vp-summary-title">Payment Summary</h3>
                  <div className="vp-summary-rows">
                    <div className="vp-summary-row">
                      <span>Total Items</span>
                      <strong>{purchaseSummary.totalItems}</strong>
                    </div>
                    {purchaseSummary.unknownCostItems > 0 && (
                      <div className="vp-summary-row">
                        <span>Items with unknown cost (not in the total)</span>
                        <strong>{purchaseSummary.unknownCostItems}</strong>
                      </div>
                    )}
                    <div className="vp-summary-row vp-bulk-disc-row">
                      <span>Bulk Discount</span>
                      <div className="vp-bulk-disc-input-wrap">
                        <input
                          type="number"
                          min="0"
                          max="99.99"
                          step="0.01"
                          value={bulkDiscountPct}
                          onChange={(e) => setBulkDiscountPct(e.target.value)}
                          onWheel={(e) => e.currentTarget.blur()}
                          placeholder="0"
                          aria-label="Bulk discount percentage"
                        />
                        <span>%</span>
                      </div>
                    </div>
                    {purchaseSummary.bulkDiscountAmount > 0 && (
                      <div className="vp-summary-row vp-bulk-disc-deduct">
                        <span>Bulk Disc. Amount</span>
                        <strong>− {formatMoney(purchaseSummary.bulkDiscountAmount)}</strong>
                      </div>
                    )}
                    <div className="vp-summary-row">
                      <span>Taxable Amount</span>
                      <strong>{formatMoney(purchaseSummary.taxableAmount)}</strong>
                    </div>

                    {gstMode === "IGST" ? (
                      <div className="vp-summary-row">
                        <span>IGST</span>
                        <strong>{formatMoney(purchaseSummary.igstAmount)}</strong>
                      </div>
                    ) : (
                      <>
                        <div className="vp-summary-row">
                          <span>CGST</span>
                          <strong>{formatMoney(purchaseSummary.cgstAmount)}</strong>
                        </div>
                        <div className="vp-summary-row">
                          <span>SGST</span>
                          <strong>{formatMoney(purchaseSummary.sgstAmount)}</strong>
                        </div>
                      </>
                    )}

                    <div className="vp-summary-row">
                      <span>Total GST</span>
                      <strong>{formatMoney(purchaseSummary.totalGstAmount)}</strong>
                    </div>
                    <div className="vp-summary-row">
                      <span>Round Off</span>
                      <strong>{formatMoney(purchaseSummary.roundOffAmount)}</strong>
                    </div>
                    <div className="vp-grand-total-row">
                      <span>Grand Total</span>
                      <strong>{formatMoney(purchaseSummary.totalAmount)}</strong>
                    </div>
                    {paymentStatus === "PAID" && (
                      <div className="vp-summary-row vp-bulk-disc-row">
                        <span>Paid Amount</span>
                        <div className="vp-bulk-disc-input-wrap">
                          <span>₹</span>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={paidAmountInput}
                            onChange={(e) => setPaidAmountInput(e.target.value)}
                            onWheel={(e) => e.currentTarget.blur()}
                            placeholder="Full amount"
                            style={{ width: 92 }}
                            aria-label="Amount paid"
                          />
                        </div>
                      </div>
                    )}
                    <div className="vp-summary-row">
                      <span>Balance Due</span>
                      <strong>{formatMoney(purchaseSummary.balanceDue)}</strong>
                    </div>
                  </div>
                </div>
              </section>
            </div>

            {/* ===== STICKY FOOTER ===== */}
            <footer className="vp-editor-footer">
              <button
                type="button"
                className="vp-footer-cancel"
                onClick={() => setScreen(editingBillId ? "detail" : "list")}
              >
                Cancel
              </button>
              <div className="vp-editor-footer-actions">
                {!editingBillId && (
                  <button
                    type="button"
                    disabled={saving || !storeId}
                    className="vp-footer-secondary"
                    onClick={() => savePurchase("DRAFT")}
                  >
                    {saving ? "Saving..." : "Save as Draft"}
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving || !storeId}
                  className="vp-footer-primary"
                  onClick={() =>
                    editingBillId
                      ? savePurchase(selectedBill?.status || "OPEN")
                      : savePurchase("OPEN")
                  }
                >
                  <PackageCheck size={15} />
                  {saving
                    ? "Saving..."
                    : editingBillId
                    ? "Save Changes"
                    : "Receive Stock"}
                </button>
              </div>
            </footer>
          </main>
        </div>
      )}

      {/* ===================== VENDOR MODAL ===================== */}
      {vendorModalOpen && (
        <VendorModal
          form={vendorForm}
          setForm={setVendorForm}
          storeId={storeId}
          stores={stores}
          isSuperAdmin={isSuperAdmin}
          modalStoreId={vendorModalStoreId}
          setModalStoreId={setVendorModalStoreId}
          onLoadStores={loadStores}
          message={vendorModalMessage}
          saving={vendorSaving}
          onClose={closeVendorModal}
          onSave={createVendor}
        />
      )}
    </section>
  );
}

export default function VendorPurchasesSection() {
  return <ManualStockReceipt />;
}

/* =========================================================
   Helper components
   ========================================================= */
function CellInput({ value, onChange, placeholder, type = "text", step }) {
  return (
    <input
      type={type}
      min={type === "number" ? "0" : undefined}
      step={type === "number" ? (step ?? "0.01") : undefined}
      className={`vp-cell-input ${type === "number" ? "is-numeric" : ""}`}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
    />
  );
}

function SuggestionInput({ row, field, placeholder, suggestions, onChange, onSelect, inputRef }) {
  const hasValue = Boolean(row[field] && String(row[field]).trim());

  return (
    <div className="vp-suggest-wrap">
      <div className="vp-suggest-shell">
        {!hasValue && <Search size={13} color="#64748B" />}
        <input
          ref={inputRef}
          className="vp-suggest-input"
          value={row[field]}
          onChange={(e) => onChange(row, field, e.target.value)}
          placeholder={placeholder}
        />
      </div>
      {field === "partNumber" && row.availableStock !== null && (
        <span className="vp-available-stock">Available: {row.availableStock}</span>
      )}
      {suggestions.length > 0 && (
        <div className="vp-suggest-menu">
          {suggestions.slice(0, 8).map((p) => (
            <button
              type="button"
              key={`${p.productId || "L"}-${p.localProductId || p.partNumber}`}
              className="vp-suggest-option"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onSelect(row.key, p)}
            >
              <strong>{p.itemName}</strong>
              <span>
                {p.partNumber} · {p.brandName || "No brand"} · Stock:{" "}
                {p.availableStock ?? 0}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
