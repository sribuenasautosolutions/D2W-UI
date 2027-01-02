import api from "../../services/api";
import { ProductUnitLabel } from "../../components/ProductUnitFields";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import OpeningStockManualEntry from "../../owner/components/inventory/OpeningStockManualEntry";
import "../../owner/components/inventory/CurrentStockSection.css"; 
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import {
  convertProforma,
  getProforma,
  saveProforma,
  updateProforma,
  calculateProformaPreview,
} from "../../services/proformaService";

import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Info,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Store,
  Trash2,
  Upload,
  X,
} from "lucide-react";

import {
  getCurrentStockPage,
  getManagementBatches,
} from "../../services/storeInventoryPanelService";
import { saleQuantityError, wholeQuantityError } from "../../utils/wholeQuantity";
import { conversionProblems } from "../utils/conversionProblems";
import { mergeProformaExcelLines, proformaExcelLines, rejectLargeDiscounts } from "../utils/proformaExcelRows";

import {
  placeOrder,
  getInvoice,
  amendInvoice,
  previewInvoiceAmendment,
  calculateOrder,
} from "../../services/orderService";
import { addPayment } from "../../services/paymentService";

import {
  searchCustomersByStore,
  getCustomerByMobile,
} from "../../services/customerService";

import "./NewSalePage.css";
import CustomerModal from "../components/CustomerModal";
import { isProformaLine, saleCalculationRows } from "../utils/saleCalculationRows";
import { newSaleKey, saleKeyErrorMessage } from "../../utils/saleKey";

/* =========================================================
   HELPERS
========================================================= */

const readUser = () => {
  try {
    return JSON.parse(localStorage.getItem("user"));
  } catch {
    return null;
  }
};

/*
 * Same rule and wording as the server (MrpLimit). MRP includes GST and the unit price does not, so
 * the final unit price (after discounts, with GST) is compared with the MRP.
 * A unit price equal to the MRP is allowed: GST is taken out of it, never added on top.
 * A missing or zero MRP sets no limit.
 */
const findMrpError = (items, billDiscountPercent, isInvoiceEdit) => {
  const round = (value) => Math.round((value + 1e-9) * 100) / 100;
  for (const item of items) {
    const mrp = Number(item.mrp);
    const price = round(Number(item.sellingPrice) || 0);
    if (!item.inventoryId || !(Number(item.quantity) > 0) || !(mrp > 0)) continue;
    const savedLine = isInvoiceEdit && item.orderItemId;
    if (price === mrp && !savedLine) continue;
    const gst = item.gstType === "NONE" ? 0 : Number(item.gstPercentage || 0);
    const withGst = price * (1 + gst / 100);
    const shown = round(
      withGst *
        (1 - effectiveDiscountPct(item) / 100) *
        (1 - normalizePercentage(billDiscountPercent) / 100),
    );
    if (shown > round(mrp + 0.01))
      return `${item.partNumber || "Item"}: unit price ₹${shown.toFixed(2)} including GST cannot be more than the MRP ₹${mrp.toFixed(2)}`;
  }
  return "";
};

const invoiceItemsForEdit = (source) =>
  source.items.map((item) => ({
    ...item,
    _rowId: `edit-row-${item.orderItemId || item.inventoryId || Math.random().toString(36).slice(2, 7)}`,
    itemName: item.itemName || item.productName,
    brandName: item.brandName || item.brand || "",
    brand: item.brandName || item.brand || "",
    hsnCode: item.hsncode,
    quantity: Number(item.quantity),
    availableQuantity: Number(item.availableQuantity ?? item.quantity),
    gstType: item.gstType?.startsWith("IGST_")
      ? "IGST"
      : item.gstType === "NONE"
        ? "NONE"
        : "CGST_SGST",
    // The exact value keeps a rupee discount; the saved percentage is rounded to 2 decimals.
    discountPercentage: Number(item.exactDiscountPercentage ?? item.discountPercentage ?? 0),
    gstPercentage: Number(item.gstPercentage || 0),
  }));

const RECALC_DEBOUNCE_MS = 400;

const GST_PERCENTAGES = [0, 5, 12, 18, 28];

const money = (value) =>
  `₹${Number(value ?? 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const normalizePercentage = (value) => {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return 0;
  }

  return Math.min(100, Math.max(0, number));
};

/* Two decimals, half up: the same as the server saves money and percentages. */
const roundTo2 = (value) => Math.round((Number(value || 0) + 1e-9) * 100) / 100;

const effectiveDiscountPct = (item) => {
  if (!item) return 0;
  if (item.discountMode === "AMOUNT") {
    const base = Number(item.sellingPrice || 0) * Number(item.quantity || 1);
    if (!(base > 0)) return 0;
    const amt = Number(item.discountAmount ?? item.discountValue ?? 0);
    return normalizePercentage((amt / base) * 100);
  }
  return normalizePercentage(item.discountPercentage ?? item.discountValue ?? 0);
};

const gstFactorOf = (item) =>
  item?.gstType === "NONE" ? 0 : Number(item?.gstPercentage || 0) / 100;

/* Discount value (without tax) for a given unit price and quantity. */
const lineDiscountAmount = (item, unitPrice, quantity) => {
  if (item?.discountMode === "AMOUNT") {
    return Number(item.discountAmount ?? item.discountValue ?? 0);
  }
  return (
    (Number(unitPrice || 0) *
      Number(quantity || 0) *
      effectiveDiscountPct(item)) /
    100
  );
};

const normalizeGstPercentage = (value) => {
  const number = Number(value);

  if (GST_PERCENTAGES.includes(number)) {
    return number;
  }

  return 0;
};


/* =========================================================
   FRONTEND GST TYPE -> BACKEND GST TYPE
   Frontend: CGST_SGST | IGST | NONE
   Backend:  GST_5..28 | IGST_5..28 | NONE
========================================================= */

const toBackendGstType = (gstType, gstPercentage) => {
  const percentage = Number(gstPercentage || 0);

  if (gstType === "CGST_SGST") {
    if (percentage === 5) return "GST_5";
    if (percentage === 12) return "GST_12";
    if (percentage === 18) return "GST_18";
    if (percentage === 28) return "GST_28";
    return "NONE";
  }

  if (gstType === "IGST") {
    if (percentage === 5) return "IGST_5";
    if (percentage === 12) return "IGST_12";
    if (percentage === 18) return "IGST_18";
    if (percentage === 28) return "IGST_28";
    return "NONE";
  }

  return "NONE";
};

/* Saved proforma lines use the backend GST type; the form uses its own. */
const withFormGst = (item) => {
  const gstPercentage = Number(item.gstPercentage || 0);
  let gstType = "CGST_SGST";
  if (item.gstType === "NONE" || (!item.gstType && gstPercentage === 0)) {
    gstType = "NONE";
  } else if (item.gstType?.startsWith("IGST")) {
    gstType = "IGST";
  }
  // A saved rupee discount stays in rupees, not as its rounded percentage.
  return {
    ...item,
    gstType,
    gstPercentage,
    ...(item.discountType === "AMOUNT" ? { discountMode: "AMOUNT" } : {}),
  };
};

function defaultValidatePrices(row, errors) {
  (row.enteredPriceFields || []).forEach((field) => {
    if (!Number.isFinite(Number(row[field])) || Number(row[field]) <= 0)
      errors.push(`${field} must be greater than zero`);
  });
}
const SALE_TABLE_COLUMNS = [
  { id: "sNo", index: 0, label: "S.No", defaultWidth: 50, minWidth: 40, maxWidth: 90 },
  { id: "partNumber", index: 1, label: "Part Number", defaultWidth: 150, minWidth: 90, maxWidth: 380 },
  { id: "itemName", index: 2, label: "Part Name", defaultWidth: 180, minWidth: 110, maxWidth: 500 },
  { id: "brandName", index: 3, label: "Brand", defaultWidth: 130, minWidth: 70, maxWidth: 300 },
  { id: "quantity", index: 4, label: "Qty", defaultWidth: 70, minWidth: 45, maxWidth: 160 },
  { id: "mrp", index: 5, label: "MRP", defaultWidth: 90, minWidth: 60, maxWidth: 220 },
  { id: "sellingPrice", index: 6, label: "Price / Unit", defaultWidth: 100, minWidth: 70, maxWidth: 240 },
  { id: "discountPercent", index: 7, label: "Disc %", defaultWidth: 75, minWidth: 50, maxWidth: 160 },
  { id: "discountAmount", index: 8, label: "Disc (₹)", defaultWidth: 85, minWidth: 55, maxWidth: 180 },
  { id: "taxable", index: 9, label: "Taxable", defaultWidth: 100, minWidth: 70, maxWidth: 260 },
  { id: "gstType", index: 10, label: "GST Rate", defaultWidth: 110, minWidth: 80, maxWidth: 240 },
  { id: "gstAmount", index: 11, label: "GST Amount", defaultWidth: 95, minWidth: 65, maxWidth: 220 },
  { id: "total", index: 12, label: "Total", defaultWidth: 110, minWidth: 80, maxWidth: 280 },
  { id: "actions", index: 13, label: "Actions", defaultWidth: 55, minWidth: 40, maxWidth: 90, resizable: false },
];

/* =========================================================
   PAGE
========================================================= */

export default function NewSalePage({ documentMode = "SALE" }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { id: proformaEditId, orderId: editOrderId } = useParams();
  const isProforma = documentMode === "PROFORMA";

  /* Existing invoice: DRAFT -> "Complete Sale", anything else -> amendment. */
  const isExistingInvoice = !isProforma && Boolean(editOrderId);
  const [isDraft, setIsDraft] = useState(false);
  const isInvoiceEdit = isExistingInvoice && !isDraft;
  const [originalInvoice, setOriginalInvoice] = useState(null);
  const [invoiceLoading, setInvoiceLoading] = useState(isExistingInvoice);
  const [invoiceEditError, setInvoiceEditError] = useState("");
  const [editReason, setEditReason] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [paymentStatus, setPaymentStatus] = useState("PAID");
  const [paymentReference, setPaymentReference] = useState("");
  const [receivedAmount, setReceivedAmount] = useState("");
  const amendmentBusy = useRef(false);
  // One key per bill: created at the first Save, kept until the sale is saved or the form is reset.
  const saleKey = useRef(null);

  const user = useMemo(() => readUser(), []);
  const { user: authUser, hasPermission, hasPlatformStoreReach, activeStoreId, accessibleStores, storesLoading } = useAuth();
  const isPlatformSuperAdmin = authUser?.platformOwner === true || hasPlatformStoreReach;

  /* =====================================================
       TOASTS (lightweight, no extra dependency)
    ===================================================== */

  const [toasts, setToasts] = useState([]);
  const toastCounter = useRef(0);

  const dismissToast = useCallback((id) => {
    setToasts((current) => current.filter((entry) => entry.id !== id));
  }, []);

  const toast = useMemo(() => {
    const push = (type, message) => {
      const text =
        typeof message === "string"
          ? message
          : message?.message || message?.error || "Something went wrong.";
      const id = ++toastCounter.current;
      setToasts((current) => [...current.slice(-3), { id, type, text }]);
      setTimeout(
        () => dismissToast(id),
        type === "error" || type === "warning" ? 6000 : 3500,
      );
    };
    return {
      success: (message) => push("success", message),
      error: (message) => push("error", message),
      warning: (message) => push("warning", message),
      info: (message) => push("info", message),
    };
  }, [dismissToast]);

  /* =====================================================
       COLUMN RESIZING (Excel-Style with minWidth & maxWidth)
    ===================================================== */
  const storageKey = "d2w_newsale_col_widths_v3";

  const [colWidths, setColWidths] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length === SALE_TABLE_COLUMNS.length) {
          return parsed.map((w, idx) => {
            const col = SALE_TABLE_COLUMNS[idx];
            if (!col) return w;
            return Math.max(col.minWidth, Math.min(col.maxWidth, Number(w) || col.defaultWidth));
          });
        }
      }
    } catch {
      // ignore
    }
    return SALE_TABLE_COLUMNS.map((col) => col.defaultWidth);
  });

  const hasCustomWidths = useMemo(() => {
    return SALE_TABLE_COLUMNS.some(
      (col, idx) => colWidths[idx] != null && colWidths[idx] !== col.defaultWidth
    );
  }, [colWidths]);

  const startColResize = useCallback(
    (colIndex, e) => {
      e.preventDefault();
      e.stopPropagation();

      const col = SALE_TABLE_COLUMNS[colIndex];
      if (!col || col.resizable === false) return;

      const startX = e.clientX;
      const startWidth = colWidths[colIndex] || col.defaultWidth;
      const minW = col.minWidth || 40;
      const maxW = col.maxWidth || 500;

      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";

      const handleMouseMove = (moveEvent) => {
        const delta = moveEvent.clientX - startX;
        const newWidth = Math.max(minW, Math.min(maxW, Math.round(startWidth + delta)));
        setColWidths((prev) => {
          const next = [...prev];
          next[colIndex] = newWidth;
          return next;
        });
      };

      const handleMouseUp = () => {
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        window.removeEventListener("mousemove", handleMouseMove);
        window.removeEventListener("mouseup", handleMouseUp);

        setColWidths((latest) => {
          try {
            localStorage.setItem(storageKey, JSON.stringify(latest));
          } catch {
            /* ignore */
          }
          return latest;
        });
      };

      window.addEventListener("mousemove", handleMouseMove);
      window.addEventListener("mouseup", handleMouseUp);
    },
    [colWidths]
  );

  const resetColumn = useCallback((colIndex) => {
    const col = SALE_TABLE_COLUMNS[colIndex];
    if (!col) return;
    setColWidths((prev) => {
      const next = [...prev];
      next[colIndex] = col.defaultWidth;
      const allMatchDefaults = SALE_TABLE_COLUMNS.every(
        (c, idx) => next[idx] === c.defaultWidth
      );
      try {
        if (allMatchDefaults) {
          localStorage.removeItem(storageKey);
        } else {
          localStorage.setItem(storageKey, JSON.stringify(next));
        }
      } catch {}
      return next;
    });
  }, []);

  const resetAllColumns = useCallback(() => {
    const defaults = SALE_TABLE_COLUMNS.map((col) => col.defaultWidth);
    setColWidths(defaults);
    try {
      localStorage.removeItem(storageKey);
    } catch {}
    toast?.info?.("Column widths reset to default");
  }, [toast]);

  const renderResizer = (colIndex) => {
    const col = SALE_TABLE_COLUMNS[colIndex];
    if (!col || col.resizable === false) return null;
    return (
      <span
        className="ns-col-resizer"
        role="separator"
        aria-orientation="vertical"
        aria-label={`Resize ${col.label} column (double-click to reset)`}
        title={`Drag to resize (${col.minWidth}px - ${col.maxWidth}px, double-click to reset)`}
        onMouseDown={(e) => startColResize(colIndex, e)}
        onDoubleClick={() => resetColumn(colIndex)}
      />
    );
  };

  /* =====================================================
       STORE
    ===================================================== */

  const [selectedStoreId, setSelectedStoreId] = useState(
    isPlatformSuperAdmin ? "" : (activeStoreId != null ? String(activeStoreId) : ""),
  );

  // Store choices are the backend-authorized stores the session can reach (loaded once by
  // AuthContext from /access-control/stores or the Platform Admin scope). GET /stores was used
  // before: it needs STORES.VIEW (403 for many sellers) and returned only its first 20 rows.
  const stores = accessibleStores;
  const storeLoading = storesLoading;
  const storeError =
    isPlatformSuperAdmin && !storesLoading && stores.length === 0 ? "No stores are available to you." : "";

  useEffect(() => {
    if (stores.length === 0) return;
    setSelectedStoreId((current) => {
      if (current && stores.some((s) => String(s.id) === String(current))) return current;
      if (activeStoreId != null && stores.some((s) => String(s.id) === String(activeStoreId))) return String(activeStoreId);
      return String(stores[0].id);
    });
  }, [stores, activeStoreId]);

  /* Discount entry mode for the whole table: PERCENT (default) or AMOUNT */
  const [discountType, setDiscountType] = useState("PERCENT");

  /* Price tax mode for the whole table: GST_EXCLUSIVE (default) or GST_INCLUSIVE */
  // Only changes how the unit price is shown and typed: item.sellingPrice is always the price before GST.
  const [columnPriceMode, setColumnPriceMode] = useState("GST_EXCLUSIVE");
  // A "With Tax" price shows the text as typed until the user leaves the box.
  const [priceText, setPriceText] = useState(null);

  /* =====================================================
       GST DEFAULTS
       One header dropdown sets tax type AND rate together.
       Value format: "<TYPE>:<PERCENT>" e.g. "CGST_SGST:18"
    ===================================================== */

  const [defaultGstType, setDefaultGstType] = useState("CGST_SGST");

  const [defaultGstPercentage, setDefaultGstPercentage] = useState(18);

  const createEmptyItem = useCallback(
    () => ({
      _rowId: `row-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      inventoryId: `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      productId: null,
      localProductId: null,
      batchId: null,
      batchNumber: null,
      partNumber: "",
      itemName: "",
      brandName: "",
      brand: "",
      hsnCode: "",
      stockUnit: "PCS",
      packSize: null,
      contentsUnit: null,
      quantity: "",
      availableQuantity: 999999,
      mrp: "",
      sellingPrice: "",
      isManualPriceOverride: false,
      discountMode: discountType,
      discountPercentage: 0,
      discountAmount: 0,
      discountValue: 0,
      gstType: defaultGstType === "NONE" ? "NONE" : defaultGstType,
      gstPercentage:
        defaultGstType === "NONE" ? 0 : Number(defaultGstPercentage),
      gstAmount: 0,
      taxableAmount: 0,
      lineTotal: 0,
    }),
    [defaultGstType, defaultGstPercentage, discountType],
  );

  const resetFormState = useCallback(() => {
    saleKey.current = null;
    setItems([createEmptyItem()]);
    setSelectedCustomer(null);
    setCustomerSearch("");
    setIsDraft(false);
    setOriginalInvoice(null);
    setCreatedOrderId(null);
    setCreatedOrderAmount(null);
    setCalculation(null);
    setCalcError("");
    setReceivedAmount("");
    setPaymentStatus("PAID");
    setPaymentMethod("CASH");
    setPaymentReference("");
    setEditReason("");
    setBillDiscountPercent(0);
  }, [createEmptyItem]);

  const lastPathnameRef = useRef(location.pathname);
  useEffect(() => {
    const isNew = !editOrderId && !proformaEditId && !location.state?.proforma && !location.state?.bill;
    if (isNew && lastPathnameRef.current !== location.pathname) {
      resetFormState();
    }
    lastPathnameRef.current = location.pathname;
  }, [location.pathname, editOrderId, proformaEditId, location.state, resetFormState]);


  const handleStoreChange = (event) => {
    const newStoreId = event.target.value;

    setSelectedStoreId(newStoreId);
    saleKey.current = null;

    /*
     * A bill belongs to one store.
     * Changing store clears current bill and resets with one empty row.
     */

    setItems([createEmptyItem()]);
    setRowSearch(null);

    setCalculation(null);
    setCalcError("");
    setSelectedCustomer(null);
    setCustomerSearch("");
    setCustomerResults([]);
    setBulkSalePreview(null);
  };

  const handleDefaultGstChange = (value) => {
    const [type, pct] = String(value).split(":");
    const percentage = type === "NONE" ? 0 : normalizeGstPercentage(pct);

    setDefaultGstType(type);
    setDefaultGstPercentage(percentage);

    setItems((current) =>
      current.map((item) => {
        let updatedSellingPrice = item.sellingPrice;
        if (!item.isManualPriceOverride && item.mrp !== "" && Number(item.mrp) > 0) {
          updatedSellingPrice = calculateRateFromMrp(item.mrp, percentage);
        } else if (columnPriceMode === "GST_INCLUSIVE" && Number(item.sellingPrice) > 0) {
          // The price typed with tax stays the same; the price before GST follows the new rate.
          updatedSellingPrice = roundTo2(
            (Number(item.sellingPrice) * (1 + gstFactorOf(item))) / (1 + percentage / 100),
          );
        }
        return {
          ...item,
          gstType: type,
          gstPercentage: percentage,
          sellingPrice: updatedSellingPrice,
        };
      }),
    );
  };


  /* =====================================================
       STOCK SEARCH (used by the in-table row search)
    ===================================================== */

  const fetchStock = async (text) => {
    if (isProforma) {
      try {
        const response = await getCurrentStockPage(selectedStoreId, {
          search: text,
          onlyAvailable: false,
          page: 0,
          size: 100,
        });
        const stockItems = Array.isArray(response)
          ? response
          : Array.isArray(response?.content)
            ? response.content
            : [];

        // Also query global catalogue
        let globalItems = [];
        try {
          const catRes = await api.get(`/products/search`, { params: { keyword: text } });
          const catData = Array.isArray(catRes?.data) ? catRes.data : [];
          globalItems = catData.map((p) => ({
            productId: p.id,
            itemName: p.itemName,
            partNumber: p.partNumber,
            brand: p.brandName,
            hsnCode: p.hsnCode,
            mrp: Number(p.mrpPrice || 0),
            sellingPrice: Number(p.sellingPrice || 0),
            quantity: 0,
          }));
        } catch {
          // ignore global catalog lookup failure
        }

        const seen = new Set();
        const merged = [];
        for (const item of [...stockItems, ...globalItems]) {
          const key = (item.partNumber || "").trim().toLowerCase();
          if (key && !seen.has(key)) {
            seen.add(key);
            merged.push(item);
          }
        }
        return merged;
      } catch {
        return [];
      }
    }

    // Sales must search stock, including store-local products
    // that do not exist in the global product catalogue.
    const response = await getCurrentStockPage(selectedStoreId, {
      search: text,
      onlyAvailable: true,
      page: 0,
      size: 100,
    });

    return Array.isArray(response)
      ? response
      : Array.isArray(response?.content)
        ? response.content
        : [];
  };

  /* =====================================================
       BILL ITEMS
    ===================================================== */

  const [items, setItems] = useState(() => [
    {
      inventoryId: `row-${Date.now()}-init`,
      productId: null,
      localProductId: null,
      batchId: null,
      batchNumber: null,
      partNumber: "",
      itemName: "",
      brandName: "",
      hsnCode: "",
      stockUnit: "PCS",
      packSize: null,
      contentsUnit: null,
      quantity: 1,
      availableQuantity: 999999,
      mrp: 0,
      sellingPrice: 0,
      discountMode: "PERCENT",
      discountPercentage: 0,
      discountAmount: 0,
      discountValue: 0,
      gstType: "CGST_SGST",
      gstPercentage: 18,
      gstAmount: 0,
      taxableAmount: 0,
      lineTotal: 0,
    },
  ]);

  useEffect(() => {
    if (items.length === 0 && !isExistingInvoice) {
      setItems([createEmptyItem()]);
    }
  }, [items.length, isExistingInvoice, createEmptyItem]);

  /* Converting a proforma: its rows as first loaded, and the ones that cannot become a sale yet. */
  const conversionSource =
    !isProforma && location.state?.proforma?.sourceProformaId ? location.state.proforma : null;
  const [loadedConversionItems, setLoadedConversionItems] = useState(null);
  const conversionIssues = useMemo(
    () => (conversionSource && loadedConversionItems ? conversionProblems(items, conversionSource.items) : []),
    [conversionSource, loadedConversionItems, items],
  );
  // Information only: the sale keeps the quoted price.
  const changedPrices = (conversionSource?.items || []).filter((item) => item.priceChanged);
  // The sale calculation needs a stock record for every row. Until each row has one, the proforma
  // calculation (same rules, no stock) is used, so the total covers every row on the screen.
  const usesProformaCalculation = isProforma || conversionIssues.length > 0;

  const [bulkSalePreview, setBulkSalePreview] = useState(null);
  const bulkSaleStore = useRef(selectedStoreId);
  bulkSaleStore.current = selectedStoreId;

  /*
   * Excel upload happens on its own page (SalesBulkUploadPage). The page
   * validates the file and sends the preview back here; this merges the
   * accepted rows into the bill.
   */
  const applyBulkPreview = (preview, gst = {}) => {
    const gstType = gst.type ?? defaultGstType;
    const gstPercentage = gst.percentage ?? defaultGstPercentage;

    setBulkSalePreview(preview);
    if (Number(preview.invalidRows) > 0) {
      toast.warning(
        `${preview.validRows} valid row(s) added, ${preview.invalidRows} rejected. See the details above the table.`,
      );
    } else {
      toast.success(`${preview.validRows} row(s) added from the file.`);
    }

    const uploadedItems = (preview.items || []).map((item) => ({
      _rowId: `row-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      productId: item.inventory?.productId ?? null,
      localProductId: item.inventory?.localProductId ?? null,
      inventoryId: item.inventory?.inventoryId,
      batchId: item.batchId ?? null,
      batchNumber: item.inventory?.batchNumber ?? null,
      partNumber: item.partNumber,
      itemName: item.inventory?.itemName,
      brandName: item.inventory?.brandName || item.inventory?.brand || "",
      brand: item.inventory?.brand || item.inventory?.brandName || "",
      hsnCode: item.inventory?.hsncode || item.inventory?.hsnCode || "",
      stockUnit: item.inventory?.stockUnit || "PCS",
      quantity: Number(item.requestedQuantity || 0),
      availableQuantity: Number(
        item.batchAvailableQuantity ?? item.inventory?.quantity ?? 0,
      ),
      mrp: Number(item.inventory?.mrp || 0),
      sellingPrice:
        item.unitPrice != null && Number(item.unitPrice) > 0
          ? Number(item.unitPrice)
          : Number(item.inventory?.sellingPrice || 0),
      discountMode:
        item.discountAmount != null && Number(item.discountAmount) > 0
          ? "AMOUNT"
          : "PERCENT",
      discountPercentage:
        item.discountAmount != null && Number(item.discountAmount) > 0
          ? 0
          : Number(item.discountPercentage || 0),
      discountAmount:
        item.discountAmount != null && Number(item.discountAmount) > 0
          ? Number(item.discountAmount)
          : 0,
      discountValue:
        item.discountAmount != null && Number(item.discountAmount) > 0
          ? Number(item.discountAmount)
          : Number(item.discountPercentage || 0),
      gstType: gstType === "NONE" ? "NONE" : gstType,
      gstPercentage:
        gstType === "NONE"
          ? 0
          : Number(item.inventory?.gstPercentage ?? gstPercentage ?? 0),
      gstAmount: 0,
      taxableAmount: 0,
      lineTotal: 0,
      bulkUploaded: true,
      isManualPriceOverride: item.unitPrice != null && Number(item.unitPrice) > 0,
    }));

    setItems((current) => {
      // Discard blank/unfilled placeholder rows so uploaded Excel rows start at row 1
      const isBlankRow = (it) =>
        (!it.partNumber || String(it.partNumber).trim() === "") &&
        (!it.itemName || String(it.itemName).trim() === "") &&
        !it.productId &&
        (!it.quantity || Number(it.quantity) === 0) &&
        String(it.inventoryId || "").startsWith("row-");

      const existingRealItems = current.filter((it) => !isBlankRow(it));

      const incomingInventory = new Set(
        uploadedItems.map((item) => String(item.inventoryId)),
      );
      // A corrected file replaces its Excel quantities for the included
      // inventory items. Keep manual quantities and previously accepted
      // items absent from the corrected file. Reuploads do not double them.
      const merged = existingRealItems.flatMap((item) => {
        if (!incomingInventory.has(String(item.inventoryId))) return [item];
        const oldExcelQty = Number(
          item.bulkQuantity ?? (item.bulkUploaded ? item.quantity : 0),
        );
        const manualQty = Math.max(
          0,
          Number(item.quantity || 0) - oldExcelQty,
        );
        return manualQty
          ? [
              {
                ...item,
                quantity: manualQty,
                bulkQuantity: 0,
                bulkUploaded: false,
              },
            ]
          : [];
      });
      uploadedItems.forEach((uploaded) => {
        const index = merged.findIndex(
          (item) =>
            String(item.inventoryId) === String(uploaded.inventoryId) &&
            String(item.batchId) === String(uploaded.batchId),
        );
        if (index < 0)
          merged.push({ ...uploaded, bulkQuantity: uploaded.quantity });
        else
          merged[index] = {
            ...merged[index],
            quantity: Number(merged[index].quantity || 0) + uploaded.quantity,
            bulkQuantity:
              Number(merged[index].bulkQuantity || 0) + uploaded.quantity,
            bulkUploaded: true,
          };
      });
      return merged.length === 0 ? [createEmptyItem()] : merged;
    });
  };

  /* Same step for a proforma: its file has its own prices and discounts, and no stock. */
  const applyProformaPreview = (uploadedPreview, bill) => {
    const gst = {
      gstType: bill.defaultGstType || "CGST_SGST",
      gstPercentage: bill.defaultGstPercentage ?? 18,
      rateFromMrp: calculateRateFromMrp,
    };
    const preview = rejectLargeDiscounts(uploadedPreview, gst);
    const uploaded = proformaExcelLines(preview.items, gst);
    const merged = mergeProformaExcelLines(bill.items, uploaded);

    setBulkSalePreview(preview);
    setItems(merged.items.length ? merged.items : [createEmptyItem()]);

    const saved = merged.alreadySavedCount > 0
      ? ` ${merged.alreadySavedCount} row(s) were already in this proforma.`
      : "";
    if (Number(preview.invalidRows) > 0) {
      toast.warning(
        `${merged.addedCount} row(s) added, ${preview.invalidRows} rejected.${saved} See the details above the table.`,
      );
    } else {
      toast.success(`${merged.addedCount} row(s) added from the file.${saved}`);
    }
    if (merged.repeatedParts.length > 0) {
      toast.warning(`Now on more than one line, please check: ${merged.repeatedParts.join(", ")}`);
    }
  };

  /* Open the import page, carrying the current bill so nothing is lost. */
  const goToBulkUpload = () => {
    if (!selectedStoreId) {
      toast.warning("Select a store before uploading the sale file.");
      return;
    }
    const { salesBulk, ...previousState } = location.state || {};
    navigate(`${isPlatformSuperAdmin ? "/owner" : "/store"}/sales/${isProforma ? "proforma/import-items" : "import-items"}`, {
      state: {
        storeId: selectedStoreId,
        returnTo: location.pathname,
        returnState: {
          ...previousState,
          bill: {
            storeId: selectedStoreId,
            customer: selectedCustomer,
            customerSearch,
            items,
            billDiscountPercent,
            defaultGstType,
            defaultGstPercentage,
            invoiceDate,
            paymentStatus,
            paymentMethod,
            paymentReference,
            editReason,
            saleKey: saleKey.current,
            invoiceTime,
            receivedAmount,
            ...(isProforma && { phoneSearch }),
          },
        },
      },
    });
  };

  /*
   * IN-TABLE ROW SEARCH
   * -------------------
   * Every row's Part Number cell is a searchable input.
   * Typing searches stock; picking a result fills the row.
   */

  const rowSearchRequest = useRef(0);
  const [rowSearch, setRowSearch] = useState(null);
  const [addItemOpen, setAddItemOpen] = useState(false);

  useEffect(() => {
    if (!rowSearch) return undefined;
    const close = () => setRowSearch(null);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [rowSearch?.itemIndex]);

  const handlePartNumberSearch = async (itemIndex, text, element) => {
    const typedPart = (text || "").trim().toLowerCase();
    const isOtherPart = typedPart !== (items[itemIndex]?.partNumber || "").trim().toLowerCase();
    updateItemField(itemIndex, "partNumber", text);
    if (isProforma && isOtherPart) {
      // Another part was typed: drop the old product with its HSN and brand. The server links a
      // known part by its number.
      setItems((current) =>
        current.map((item, index) =>
          index === itemIndex && (item.productId || item.localProductId)
            ? { ...item, productId: null, localProductId: null, hsnCode: "", brandName: "" }
            : item,
        ),
      );
    }

    const requestId = ++rowSearchRequest.current;
    if (!element) return;
    const box = element.getBoundingClientRect();
    const position = {
      left: box.left,
      top: box.bottom + 2,
      width: Math.max(box.width, 380),
    };
    const trimmed = (text || "").trim();

    if (!selectedStoreId || trimmed.length < 2) {
      setRowSearch(null);
      return;
    }

    try {
      // `cleanText` was never defined here: the ReferenceError was swallowed by the catch below,
      // so the part-number search never showed suggestions.
      const results = await fetchStock(trimmed);
      if (requestId !== rowSearchRequest.current) return;
      if (Array.isArray(results) && results.length > 0) {
        setRowSearch({ itemIndex, ...position, results, loading: false, error: "" });
      } else {
        setRowSearch(null);
      }
    } catch {
      if (requestId !== rowSearchRequest.current) return;
      setRowSearch(null);
    }
  };

  const addNewItemRow = () => {
    setItems((current) => [...current, createEmptyItem()]);
  };

  /*
   * BATCH RULE
   * ----------
   * New sale / draft      -> no batch picked; backend FIFO allocation.
   * Editing a saved invoice:
   *   ONE available batch  -> add immediately.
   *   MULTIPLE batches      -> show batch selector.
   *   NO available batches  -> do not add.
   */

  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchLoading, setBatchLoading] = useState(false);
  const batchLookupRequest = useRef(0);
  const batchReplaceRow = useRef(null);
  const [availableBatches, setAvailableBatches] = useState([]);
  const [selectedProductForBatch, setSelectedProductForBatch] = useState(null);
  const [selectedBatchId, setSelectedBatchId] = useState(null);

  const closeBatchSelector = () => {
    setBatchModalOpen(false);
    setSelectedProductForBatch(null);
    setAvailableBatches([]);
    setSelectedBatchId(null);
    batchReplaceRow.current = null;
  };

  /*
   * IMPORTANT:
   * The complete duplicate check happens inside setItems(current => ...)
   * so stale React state cannot make a second product disappear.
   */

  const applyProductToItem = (index, product, batch = null) => {
    const productId = product.productId ?? null;
    const localProductId = product.localProductId ?? null;
    const inventoryId =
      product.inventoryId ||
      (isProforma
        ? `manual-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`
        : null);
    const batchId = batch?.batchId ?? batch?.id ?? null;
    const availableQuantity = Number(
      batch?.availableQuantity ??
        product?.quantity ??
        (isProforma ? 999999 : 0),
    );
    const rawMrp = Number(batch?.mrp ?? product?.mrp ?? 0);
    const rawPrice = Number(
      batch?.sellingPrice ??
        batch?.sellingPriceAmount ??
        product?.sellingPrice ??
        0,
    );
    const gstPct =
      defaultGstType === "NONE" ? 0 : Number(defaultGstPercentage);
    let calculatedMrp = rawMrp;
    let calculatedPrice = rawPrice;
    // A saved price equal to the MRP already includes GST, so GST is taken out of it.
    if (
      calculatedMrp > 0 &&
      (calculatedPrice === 0 || calculatedPrice === calculatedMrp)
    ) {
      calculatedPrice = calculateRateFromMrp(calculatedMrp, gstPct);
    } else if (calculatedPrice > 0 && calculatedMrp === 0) {
      calculatedMrp = calculateMrpFromRate(calculatedPrice, gstPct);
    }

    const itemData = {
      productId,
      localProductId,
      inventoryId: inventoryId || `item-${Date.now()}`,
      batchId,
      batchNumber:
        batch?.batchNumber ?? batch?.batchNo ?? batch?.number ?? null,
      partNumber: product.partNumber ?? "",
      itemName:
        product.itemName ?? product.productName ?? product.name ?? "",
      brandName: product.brand || product.brandName || "",
      hsnCode: product.hsnCode || product.hsncode || "",
      stockUnit: product.stockUnit || "PCS",
      packSize: product.packSize ?? null,
      contentsUnit: product.contentsUnit ?? null,
      quantity: 1,
      availableQuantity,
      mrp: calculatedMrp,
      sellingPrice: calculatedPrice,
      discountMode: discountType,
      discountPercentage: 0,
      discountAmount: 0,
      discountValue: 0,
      gstType: defaultGstType === "NONE" ? "NONE" : defaultGstType,
      gstPercentage:
        defaultGstType === "NONE" ? 0 : Number(defaultGstPercentage),
      gstAmount: 0,
      taxableAmount: 0,
      lineTotal: 0,
    };

    setItems((current) => {
      if (typeof index === "number" && index >= 0 && index < current.length) {
        return current.map((item, i) =>
          i === index
            ? {
                ...item,
                ...itemData,
                quantity:
                  item.quantity && Number(item.quantity) > 0
                    ? item.quantity
                    : 1,
              }
            : item,
        );
      }
      return [...current, itemData];
    });

    setRowSearch(null);
    closeBatchSelector();
  };

  const addProductWithBatch = (product, batch, replaceRowIndex = null) => {
    applyProductToItem(replaceRowIndex, product, batch);
  };

  const handleAddProduct = async (product, replaceRowIndex = null) => {
    if (!selectedStoreId || (!product?.inventoryId && !isProforma)) {
      return;
    }

    if (!isInvoiceEdit || isProforma) {
      // New sales, drafts, and proformas use direct addition or FIFO allocation
      addProductWithBatch(product, null, replaceRowIndex);
      return;
    }

    const requestId = ++batchLookupRequest.current;
    const receivingStore = selectedStoreId;
    setBatchLoading(true);
    try {
      const response = await getManagementBatches(product.inventoryId);
      if (
        requestId !== batchLookupRequest.current ||
        String(bulkSaleStore.current) !== String(receivingStore)
      )
        return;
      const batches = (Array.isArray(response) ? response : []).filter(
        (batch) => Number(batch.availableQuantity) > 0 && batch.active !== false,
      );
      if (!batches.length) {
        toast.warning(
          "No available stock batch exists for this product. Refresh stock before adding it.",
        );
        return;
      }
      if (batches.length === 1) {
        addProductWithBatch(product, batches[0], replaceRowIndex);
        return;
      }
      batchReplaceRow.current = replaceRowIndex;
      setSelectedProductForBatch(product);
      setAvailableBatches(batches);
      setSelectedBatchId(batches[0].batchId ?? batches[0].id);
      setRowSearch(null);
      setBatchModalOpen(true);
    } catch (error) {
      if (requestId === batchLookupRequest.current)
        toast.error(
          error?.response?.data?.message ||
            "Unable to load stock batches. Please retry.",
        );
    } finally {
      if (requestId === batchLookupRequest.current) setBatchLoading(false);
    }
  };

  const confirmBatchSelection = () => {
    if (!selectedProductForBatch || !selectedBatchId) {
      return;
    }

    const batch = availableBatches.find(
      (item) => String(item?.batchId ?? item?.id) === String(selectedBatchId),
    );

    if (batch) {
      addProductWithBatch(
        selectedProductForBatch,
        batch,
        batchReplaceRow.current,
      );
    }
  };

const handleItemCreated = async (result, submitted) => {
  setAddItemOpen(false);
  const partNumber = submitted?.partNumber;
  if (!partNumber) {
    toast.success("Item added. Search for it to add it to the bill.");
    return;
  }
  try {
    const results = await fetchStock(partNumber);
    const match = results.find(
      (p) =>
        String(p.partNumber ?? "").trim().toLowerCase() ===
        partNumber.toLowerCase(),
    );
    if (!match) {
      toast.info(
        "Item saved. It will appear in search once it is approved and in stock.",
      );
      return;
    }
    await handleAddProduct(match);
    toast.success(`${partNumber} added to the bill.`);
  } catch {
    toast.warning("Item saved, but it could not be added to the bill. Search for it.");
  }
};

  /* =====================================================
       QUANTITY
    ===================================================== */

  const updateItemQuantity = (index, value) => {
    const requestedQuantity = value === "" ? "" : Number(value);

    setItems((current) =>
      current.map((item, itemIndex) => {
        if (itemIndex !== index) {
          return item;
        }

        const availableQuantity = Number(item.availableQuantity ?? 0);

        if (requestedQuantity === "") {
          return { ...item, quantity: "" };
        }

        if (!Number.isFinite(requestedQuantity)) return item;

        // Kept as typed so the message can be shown; it is never rounded and cannot be saved.
        if (!Number.isInteger(requestedQuantity)) return { ...item, quantity: requestedQuantity };

        // A converted row keeps the proforma quantity: a shortage is reported, not cut to the stock.
        if (isProforma || (conversionSource && item.proformaItemId)) {
          return {
            ...item,
            quantity: Math.max(1, requestedQuantity),
          };
        }

        return {
          ...item,
          quantity: Math.min(Math.max(1, requestedQuantity), availableQuantity),
        };
      }),
    );
  };

  const finishItemQuantityEdit = (index) => {
    setItems((current) =>
      current.map((item, itemIndex) => {
        if (itemIndex !== index) return item;

        if (item.quantity === "" || item.quantity == null) {
          return item;
        }

        const availableQuantity = Number(item.availableQuantity ?? 0);
        const parsed = Number(item.quantity);
        if (Number.isNaN(parsed) || parsed <= 0) {
          return { ...item, quantity: "" };
        }
        if (!Number.isInteger(parsed)) return item;
        const quantity = parsed;

        if (isProforma || (conversionSource && item.proformaItemId)) {
          return {
            ...item,
            quantity,
          };
        }

        if (isProforma) {
          return {
            ...item,
            quantity:
              Number.isFinite(quantity) && quantity >= 1 ? quantity : 1,
          };
        }

        return {
          ...item,
          quantity: Math.min(quantity, availableQuantity),
        };
      }),
    );
  };


  /* Bidirectional MRP <-> Rate calculation based on GST percentage:
   * Rate = MRP / (1 + GST% / 100)
   * MRP  = Rate * (1 + GST% / 100)
   */
  const calculateRateFromMrp = (mrp, gstPct) => {
    const numMrp = Number(mrp) || 0;
    const rate = Number(gstPct ?? defaultGstPercentage ?? 0);
    if (rate <= 0 || numMrp <= 0) return numMrp;
    return Math.round((numMrp / (1 + rate / 100)) * 100) / 100;
  };

  const calculateMrpFromRate = (rate, gstPct) => {
    const numRate = Number(rate) || 0;
    const gst = Number(gstPct ?? defaultGstPercentage ?? 0);
    if (gst <= 0 || numRate <= 0) return numRate;
    return Math.round((numRate * (1 + gst / 100)) * 100) / 100;
  };

  /* A unit price typed as the MRP already includes GST: show the rate before GST. */
  const finishPriceEdit = (index) => {
    setPriceText(null);
    const item = items[index];
    if (!(Number(item?.mrp) > 0)) return;
    if (Number(item.sellingPrice) === Number(item.mrp)) updateItemField(index, "mrp", item.mrp);
  };

  const shownUnitPrice = (item, index) => {
    if (columnPriceMode === "GST_INCLUSIVE" && priceText?.index === index) return priceText.text;
    if (!(Number(item.sellingPrice) > 0)) return "";
    return columnPriceMode === "GST_INCLUSIVE"
      ? roundTo2(Number(item.sellingPrice) * (1 + gstFactorOf(item)))
      : item.sellingPrice;
  };

  const handleColumnPriceModeChange = (nextMode) => {
    if (nextMode === columnPriceMode) return;
    setPriceText(null);
    setItems((current) =>
      current.map((item) => {
        const currentSelling = Number(item.sellingPrice);
        if (!(currentSelling > 0)) return item;
        const factor = 1 + gstFactorOf(item);
        // Keep the number shown in PRICE / UNIT and recalculate the pre-GST sellingPrice.
        const shownValue =
          columnPriceMode === "GST_INCLUSIVE"
            ? roundTo2(currentSelling * factor)
            : currentSelling;
        const newSellingPrice =
          nextMode === "GST_INCLUSIVE"
            ? roundTo2(shownValue / factor)
            : roundTo2(shownValue);
        return {
          ...item,
          sellingPrice: newSellingPrice,
          isManualPriceOverride: true,
        };
      }),
    );
    setColumnPriceMode(nextMode);
  };

  const updateUnitPrice = (index, value) => {
    if (columnPriceMode !== "GST_INCLUSIVE") {
      updateItemField(index, "sellingPrice", value);
      return;
    }
    setPriceText({ index, text: value });
    updateItemField(
      index,
      "sellingPrice",
      value === "" ? "" : roundTo2((Number(value) || 0) / (1 + gstFactorOf(items[index]))),
    );
  };

  /* MRP, unit price and item details are editable per line */
  const updateItemField = (index, field, value) => {
    setItems((current) =>
      current.map((item, itemIndex) => {
        if (itemIndex !== index) return item;
        const gstPct = Number(item.gstPercentage ?? defaultGstPercentage ?? 0);

        if (field === "mrp") {
          const mrp = value === "" ? "" : Math.max(0, Number(value) || 0);
          const autoRate =
            mrp === ""
              ? ""
              : calculateRateFromMrp(mrp, gstPct);
          return {
            ...item,
            mrp,
            sellingPrice: autoRate,
            isManualPriceOverride: false,
          };
        }

        if (field === "sellingPrice") {
          const rate = value === "" ? "" : Math.max(0, Number(value) || 0);
          return {
            ...item,
            sellingPrice: rate,
            isManualPriceOverride: true,
          };
        }

        return { ...item, [field]: value };
      }),
    );
  };

  /* =====================================================
       DISCOUNT
       Supports two modes: PERCENT (%) or AMOUNT (₹).
       Frontend sends discountType, discountValue, and discountPercentage.
    ===================================================== */

  // A discount box shows the text as typed until the user leaves it, so "0.0" can become "0.05".
  const [discountText, setDiscountText] = useState(null);
  const typedDiscount = (index, mode) =>
    discountText?.index === index && discountText.mode === mode
      ? discountText.text
      : null;

  const updateItemDiscountPercent = (index, value) => {
    setDiscountText({ index, mode: "PERCENT", text: value });
    const pct = value === "" ? "" : normalizePercentage(value);
    setItems((current) =>
      current.map((item, itemIndex) => {
        if (itemIndex !== index) return item;
        const numPct = Number(pct) || 0;
        const qty = Number(item.quantity) || 1;
        const base = Number(item.sellingPrice || 0) * qty;
        const amt = (base * numPct) / 100;
        return {
          ...item,
          discountMode: "PERCENT",
          discountPercentage: pct,
          discountAmount: amt,
          discountValue: numPct,
        };
      }),
    );
  };

  const finishItemDiscount = (index, mode) => {
    // Only a typed discount is rounded: passing through a box must not change a saved exact discount.
    if (typedDiscount(index, mode) === null) return;
    setDiscountText(null);
    const field = mode === "AMOUNT" ? "discountAmount" : "discountPercentage";
    setItems((current) =>
      current.map((item, itemIndex) => {
        if (itemIndex !== index || item.discountMode !== mode) return item;
        const typed = Number(item[field]) || 0;
        const rounded = roundTo2(typed);
        return rounded === typed
          ? item
          : { ...item, [field]: rounded, discountValue: rounded };
      }),
    );
  };

  const updateItemDiscountAmount = (index, value, base) => {
    setDiscountText({ index, mode: "AMOUNT", text: value });
    const amt = value === "" ? "" : Math.max(0, Number(value) || 0);
    const numAmt = Number(amt) || 0;
    const percentage =
      base > 0 ? normalizePercentage((numAmt / base) * 100) : 0;

    setItems((current) =>
      current.map((item, itemIndex) => {
        if (itemIndex !== index) return item;
        return {
          ...item,
          discountMode: "AMOUNT",
          discountAmount: amt,
          discountValue: numAmt,
          discountPercentage: percentage,
        };
      }),
    );
  };

  /* =====================================================
       REMOVE ITEM
    ===================================================== */

  const removeItem = (index) => {
    // Lines already saved on a completed invoice cannot be deleted.
    if (isInvoiceEdit && items[index]?.orderItemId) return;
    setItems((current) => {
      const updated = current.filter((_, itemIndex) => itemIndex !== index);
      return updated.length === 0 ? [createEmptyItem()] : updated;
    });
    setRowSearch(null);
  };

  /* =====================================================
       CALCULATION
    ===================================================== */

  const [calculationResult, setCalculation] = useState(null);
  const [calculationKey, setCalculationKey] = useState("");

  // Overall bill discount percentage.
  // Sent to the backend calculation and the final invoice payload.
  const [billDiscountPercent, setBillDiscountPercent] = useState(0);

  const handleBillDiscountChange = (value) => {
    setBillDiscountPercent(normalizePercentage(value));
  };

  const [calcLoading, setCalcLoading] = useState(false);

  const [calcError, setCalcError] = useState("");
  const quantityError = saleQuantityError(items);
  const mrpError = quantityError || findMrpError(items, billDiscountPercent, isInvoiceEdit);

  const debounceRef = useRef(null);

  const requestIdRef = useRef(0);

  const buildCalculationRequest = useCallback(
    (currentItems) => {
      const activeItems = currentItems.filter(
        (item) =>
          item.inventoryId &&
          !String(item.inventoryId).startsWith("row-") &&
          !String(item.inventoryId).startsWith("item-"),
      );
      return {
        storeId: Number(selectedStoreId),

        billDiscountPercent: normalizePercentage(billDiscountPercent),

        items: activeItems.map((item) => ({
          productId: item.productId ?? null,

          /*
           * Local products do not have a global productId.
           * Preserve localProductId so the backend can identify them.
           */
          localProductId: item.localProductId ?? null,

          inventoryId: item.inventoryId,

          quantity: Number(item.quantity || 1),

          discountPercentage: effectiveDiscountPct(item),
          discountType:
            (item.discountMode || discountType) === "AMOUNT"
              ? "AMOUNT"
              : "PERCENT",
          discountValue:
            (item.discountMode || discountType) === "AMOUNT"
              ? Number(item.discountAmount ?? item.discountValue ?? 0)
              : Number(item.discountPercentage ?? 0),

          gstType: toBackendGstType(item.gstType, item.gstPercentage),

          // Same price the saved sale uses, so an edited or quoted price is what gets totalled.
          sellingPrice: Number(item.sellingPrice ?? 0),
          mrp: Number(item.mrp ?? 0),
        })),
      };
    },
    [selectedStoreId, billDiscountPercent, discountType],
  );

  const buildProformaCalculationRequest = useCallback(
    (currentItems) => {
      const activeItems = currentItems.filter(isProformaLine);
      return {
        storeId: Number(selectedStoreId),
        billDiscountPercent: normalizePercentage(billDiscountPercent),
        items: activeItems.map((item) => {
          const unitPrice = Number(item.sellingPrice ?? 0);

          return {
            inventoryId:
              item.inventoryId &&
              !String(item.inventoryId).startsWith("row-") &&
              !String(item.inventoryId).startsWith("item-") &&
              !String(item.inventoryId).startsWith("manual-") &&
              !String(item.inventoryId).startsWith("proforma-")
                ? Number(item.inventoryId)
                : null,
            productId: item.productId ?? null,
            localProductId: item.localProductId ?? null,
            partNumber: item.partNumber ?? null,
            itemName: item.itemName ?? null,
            brandName: item.brandName ?? null,
            hsnCode: item.hsnCode ?? null,
            mrp: Number(item.mrp ?? 0),
            quantity: Number(item.quantity || 1),
            unitPrice,
            discountPercentage: effectiveDiscountPct(item),
            discountType:
              (item.discountMode || discountType) === "AMOUNT"
                ? "AMOUNT"
                : "PERCENT",
            discountValue:
              (item.discountMode || discountType) === "AMOUNT"
                ? Number(item.discountAmount ?? item.discountValue ?? 0)
                : Number(item.discountPercentage ?? 0),
            gstType: toBackendGstType(item.gstType, item.gstPercentage),
            gstPercentage: Number(item.gstPercentage ?? 0),
          };
        }),
        defaultGstType,
        defaultGstPercentage,
      };
    },
    [
      selectedStoreId,
      billDiscountPercent,
      defaultGstType,
      defaultGstPercentage,
      discountType,
    ],
  );

  const buildAmendmentRequest = useCallback(
    (currentItems) => {
      const validItems = (currentItems || []).filter(
        (item) =>
          item.inventoryId &&
          !String(item.inventoryId).startsWith("row-") &&
          !String(item.inventoryId).startsWith("item-") &&
          Number(item.quantity) > 0 &&
          Number(item.sellingPrice) > 0,
      );
      return {
        editToken: originalInvoice?.editToken,
        reason: (editReason || "").trim() || "Invoice amended",
        billDiscountPercent: normalizePercentage(billDiscountPercent),
        items: validItems.map((item) => ({
          orderItemId: item.orderItemId ?? null,
          inventoryId: Number(item.inventoryId),
          batchId: item.batchId == null ? null : Number(item.batchId),
          quantity: Number(item.quantity),
          sellingPrice: Number(item.sellingPrice),
          mrp: Number(item.mrp || item.sellingPrice),
          discountPercentage: effectiveDiscountPct(item),
          gstType: toBackendGstType(item.gstType, item.gstPercentage),
        })),
      };
    },
    [originalInvoice, editReason, billDiscountPercent],
  );

  /* A result is only shown while it still matches the current inputs. */
  const currentCalculationKey = JSON.stringify(
    isInvoiceEdit
      ? buildAmendmentRequest(items)
      : usesProformaCalculation
        ? buildProformaCalculationRequest(items)
        : buildCalculationRequest(items),
  );
  const calculation =
    calculationKey === currentCalculationKey
      ? calculationResult
      : hydratedProformaRef.current?.items === items
        ? hydratedProformaRef.current.calc
        : null;

  const recalculateBill = useCallback(
    async (currentItems) => {
      const hasActive = usesProformaCalculation
        ? currentItems.some(
            (it) =>
              (it.partNumber && it.partNumber.trim()) ||
              (it.itemName && it.itemName.trim()) ||
              Number(it.sellingPrice) > 0 ||
              Number(it.mrp) > 0,
          )
        : currentItems.some(
            (it) =>
              it.inventoryId &&
              !String(it.inventoryId).startsWith("row-") &&
              !String(it.inventoryId).startsWith("item-"),
          );

      if (!selectedStoreId || (!isInvoiceEdit && !hasActive)) {
        setCalculation(null);
        setCalcError("");
        setCalcLoading(false);

        return;
      }

      const requestId = ++requestIdRef.current;

      setCalcLoading(true);
      setCalcError("");

      try {
        const payload = isInvoiceEdit
          ? buildAmendmentRequest(currentItems)
          : usesProformaCalculation
            ? buildProformaCalculationRequest(currentItems)
            : buildCalculationRequest(currentItems);
        const response = await (isInvoiceEdit
          ? previewInvoiceAmendment(editOrderId, payload)
          : usesProformaCalculation
            ? calculateProformaPreview(payload)
            : calculateOrder(payload));

        /*
         * Ignore an old response if a newer
         * calculation request has already started.
         */

        if (requestId === requestIdRef.current) {
          setCalculation(response);
          setCalculationKey(JSON.stringify(payload));
        }
      } catch (error) {
        if (requestId === requestIdRef.current) {
          // Converting does not need PROFORMA.CREATE, but the proforma calculation does.
          // Without it, an unchanged proforma still shows its own saved totals.
          if (
            conversionIssues.length > 0 &&
            error?.response?.status === 403 &&
            currentItems === loadedConversionItems &&
            Number(billDiscountPercent) === Number(conversionSource.billDiscountPercent || 0)
          ) {
            setCalculation({
              items: [],
              taxableAmount: conversionSource.taxableAmount,
              cgst: conversionSource.cgstAmount,
              sgst: conversionSource.sgstAmount,
              igst: conversionSource.igstAmount,
              billDiscount: conversionSource.billDiscountAmount,
              roundOff: conversionSource.roundOffAmount,
              netPayable: conversionSource.netPayable,
            });
            setCalculationKey(JSON.stringify(buildProformaCalculationRequest(currentItems)));
            return;
          }

          console.error("Order calculation failed:", error);

          setCalculation(null);

          setCalcError(
            error?.response?.data?.message ||
              error?.response?.data?.error ||
              "Unable to calculate bill.",
          );
        }
      } finally {
        if (requestId === requestIdRef.current) {
          setCalcLoading(false);
        }
      }
    },
    [
      selectedStoreId,
      buildCalculationRequest,
      buildProformaCalculationRequest,
      usesProformaCalculation,
      conversionIssues,
      conversionSource,
      loadedConversionItems,
      billDiscountPercent,
      isInvoiceEdit,
      editOrderId,
      buildAmendmentRequest,
    ],
  );

  // Skip the first POST /calculation-preview right after loading an unchanged saved proforma.
  const skipNextRecalcRef = useRef(false);
  const hydratedProformaRef = useRef(null);

  useEffect(() => {
    const activeValidItems = items.filter(
      (item) =>
        Number(item.quantity) > 0 &&
        ((item.partNumber && item.partNumber.trim()) ||
          (item.itemName && item.itemName.trim()) ||
          Number(item.sellingPrice) > 0 ||
          Number(item.mrp) > 0),
    );

    if (!selectedStoreId || saleQuantityError(items) || (!isInvoiceEdit && activeValidItems.length === 0)) {
      requestIdRef.current += 1;
      setCalculation(null);
      setCalcError("");
      setCalcLoading(false);
      return undefined;
    }

    if (skipNextRecalcRef.current) {
      skipNextRecalcRef.current = false;
      return undefined;
    }

    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }

    debounceRef.current = setTimeout(() => {
      recalculateBill(items);
    }, RECALC_DEBOUNCE_MS);

    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
    };
  }, [items, selectedStoreId, recalculateBill, isInvoiceEdit]);

  /*
   * Match the backend calculation response with the frontend items.
   * saleCalculationRows owns this matching (batch allocation, invoice edit).
   * allocationIndex is added here so every row keeps a stable unique key.
   */

  const displayRows = useMemo(() => {
    const counts = {};
    return saleCalculationRows(items, calculation, isInvoiceEdit, usesProformaCalculation).map((row) => {
      const allocationIndex = counts[row.itemIndex] ?? 0;
      counts[row.itemIndex] = allocationIndex + 1;
      return { ...row, allocationIndex };
    });
  }, [items, calculation, isInvoiceEdit, usesProformaCalculation]);

  /* Column totals for the TOTAL row at the end of the table. */
  const totals = useMemo(() => {
    const sum = { qty: 0, mrp: 0, price: 0, discount: 0, taxable: 0, total: 0 };

    displayRows.forEach(({ item, line }) => {
      const qty = Math.max(0, Number(line?.quantity ?? item.quantity ?? 0) || 0);
      const unit = Number(line?.sellingPrice ?? item.sellingPrice ?? 0);
      const gstPct = Number(item.gstPercentage || 0);
      const gstFactor = gstPct / 100;

      const discountAmt = lineDiscountAmount(item, unit, qty);
      const computedTaxable = Math.max(0, unit * qty - discountAmt);
      const rowTaxable = Number(
        line?.taxableAmount != null && Number(line.taxableAmount) > 0
          ? line.taxableAmount
          : computedTaxable,
      );
      const rowGst = Number(
        line?.gstAmount != null && Number(line.gstAmount) > 0
          ? line.gstAmount
          : (rowTaxable * gstFactor),
      );
      const rowTotal = Number(
        line?.lineTotal != null && Number(line.lineTotal) > 0
          ? line.lineTotal
          : (rowTaxable + rowGst),
      );

      sum.qty += qty;
      sum.mrp += Number(line?.mrp ?? item.mrp ?? 0) * qty;
      const shownUnit =
        columnPriceMode === "GST_INCLUSIVE"
          ? roundTo2(unit * (1 + gstFactor))
          : unit;
      sum.price += shownUnit * qty;
      sum.discount += discountAmt;
      sum.taxable += rowTaxable;
      sum.total += rowTotal;
    });

    return sum;
  }, [displayRows, columnPriceMode]);

  const roundOffValue = Number(calculation?.roundOff ?? 0);

  const gstTotal =
    Number(calculation?.cgst ?? 0) +
    Number(calculation?.sgst ?? 0) +
    Number(calculation?.igst ?? 0);

  const calculatedGstTotal = useMemo(() => {
    if (gstTotal > 0) return gstTotal;
    return displayRows.reduce((acc, { item, line }) => {
      const rowQty = Math.max(0, Number(line?.quantity ?? item.quantity ?? 0) || 0);
      const unit = Number(line?.sellingPrice ?? item.sellingPrice ?? 0);
      const gstPct = Number(item.gstPercentage || 0);
      const gstFactor = gstPct / 100;

      const discountAmt = lineDiscountAmount(item, unit, rowQty);
      const computedTaxable = Math.max(0, unit * rowQty - discountAmt);
      const rowTaxable = Number(
        line?.taxableAmount != null && Number(line.taxableAmount) > 0
          ? line.taxableAmount
          : computedTaxable,
      );
      const rowGst = Number(
        line?.gstAmount != null && Number(line.gstAmount) > 0
          ? line.gstAmount
          : (rowTaxable * gstFactor),
      );
      return acc + rowGst;
    }, 0);
  }, [gstTotal, displayRows]);

  /* =====================================================
       CUSTOMER
    ===================================================== */

  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [customerSearch, setCustomerSearch] = useState("");
  const [phoneSearch, setPhoneSearch] = useState("");
  const [customerResults, setCustomerResults] = useState([]);
  const [customerDropdownOpen, setCustomerDropdownOpen] = useState(false);
  const [customerLoading, setCustomerLoading] = useState(false);
  // null: closed. { customer, prefillMobile }: open, with a customer when it is an edit.
  const [customerModal, setCustomerModal] = useState(null);
  const [saleSameAsBilling, setSaleSameAsBilling] = useState(false);

  const [creatingInvoice, setCreatingInvoice] = useState(false);
  const [createdOrderId, setCreatedOrderId] = useState(null);
  const [createdOrderAmount, setCreatedOrderAmount] = useState(null);

  const customerLookupRequest = useRef(0);
  const customerBoxRef = useRef(null);

  useEffect(() => {
    if (!customerDropdownOpen) return undefined;
    const onMouseDown = (event) => {
      if (!customerBoxRef.current?.contains(event.target)) {
        setCustomerDropdownOpen(false);
      }
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") setCustomerDropdownOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [customerDropdownOpen]);

  const loadCustomerOptions = async (query = "") => {
    if (!selectedStoreId) return;
    const requestId = ++customerLookupRequest.current;
    setCustomerLoading(true);
    try {
      const customers = await searchCustomersByStore(selectedStoreId, query);
      if (requestId === customerLookupRequest.current) {
        setCustomerResults(Array.isArray(customers) ? customers : []);
      }
    } catch (error) {
      if (requestId === customerLookupRequest.current) {
        setCustomerResults([]);
        console.error("Customer search failed:", error);
      }
    } finally {
      if (requestId === customerLookupRequest.current)
        setCustomerLoading(false);
    }
  };

  const lookupCustomerByMobile = async (digits) => {
    if (!selectedStoreId || !/^\d{10}$/.test(digits)) return;
    const req = ++customerLookupRequest.current;
    setCustomerLoading(true);
    try {
      const found = await getCustomerByMobile(digits, Number(selectedStoreId));
      if (req === customerLookupRequest.current) {
        if (found) {
          selectCustomer(found);
          setCustomerDropdownOpen(false);
        } else {
          setCustomerResults([]);
          setCustomerDropdownOpen(true);
        }
      }
    } catch (error) {
      if (req === customerLookupRequest.current) {
        console.error("Mobile lookup failed:", error);
      }
    } finally {
      if (req === customerLookupRequest.current) {
        setCustomerLoading(false);
      }
    }
  };

  const selectCustomer = (customer) => {
    const billing = isProforma ? "" : (customer.billingAddress ?? "");
    const shipping = isProforma ? "" : (customer.shippingAddress ?? "");
    setSelectedCustomer({
      ...customer,
      billingAddress: billing,
      shippingAddress: shipping,
    });
    setSaleSameAsBilling(Boolean(billing) && billing === shipping);
    const displayName = customer.legalName
      ? `${customer.legalName} (${customer.customerName})`
      : (customer.customerName ?? "");
    setCustomerSearch(displayName);
    setPhoneSearch(customer.mobileNumber ?? "");
    setCustomerDropdownOpen(false);
  };

  const updateSaleAddress = (field, value) => {
    setSelectedCustomer((current) =>
      current
        ? {
            ...current,
            [field]: value,
            ...(field === "billingAddress" && saleSameAsBilling
              ? { shippingAddress: value }
              : {}),
          }
        : current,
    );
  };

  const handleSaleSameAsBilling = (checked) => {
    setSaleSameAsBilling(checked);
    if (checked) {
      setSelectedCustomer((current) =>
        current
          ? { ...current, shippingAddress: current.billingAddress ?? "" }
          : current,
      );
    }
  };

  const openCustomerModal = async (customer = null, prefillMobile = "") => {
    setCustomerDropdownOpen(false);
    if (!customer) {
      setCustomerModal({
        customer: null,
        prefillMobile:
          prefillMobile ||
          phoneSearch ||
          customerSearch.replace(/\D/g, "").slice(0, 10),
      });
      return;
    }
    // A sale made from a bill or proforma holds only a part of the customer. Saving replaces the whole
    // record, so the saved one is edited, with the addresses typed on this sale.
    try {
      const record = await getCustomerByMobile(
        customer.mobileNumber,
        Number(selectedStoreId),
      );
      if (record?.id !== customer.id)
        throw new Error("The customer's mobile number changed");
      setCustomerModal({
        customer: isProforma
          ? record
          : {
              ...record,
              billingAddress: customer.billingAddress ?? "",
              shippingAddress: customer.shippingAddress ?? "",
            },
      });
    } catch (error) {
      console.error("Customer details failed to load:", error);
      toast.error("Could not load the customer details. Please select the customer again.");
    }
  };

  const handleCustomerSaved = (saved) => {
    selectCustomer(saved);
    setCustomerModal(null);
    loadCustomerOptions("");
  };

  const validateCustomer = () => {
    if (!selectedCustomer) throw new Error("Please select a B2B customer.");
  };

  /* =====================================================
       DATE
    ===================================================== */

  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  const [invoiceDate, setInvoiceDate] = useState(today);
  const [invoiceTime, setInvoiceTime] = useState(() => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
  });

  useEffect(() => {
    const source = location.state?.proforma;
    if (isProforma || !source) return;
    setSelectedStoreId(String(source.storeId || ""));
    setSelectedCustomer(source.customer || null);
    setCustomerSearch(source.customer?.customerName || "");
    // A row without a stock record gets a typed-item id, so its calculated amounts still find it.
    const sourceItems = (Array.isArray(source.items) ? source.items : []).map((item) => ({
      ...withFormGst(item),
      inventoryId: item.inventoryId ?? `manual-${item.id}`,
      isManualPriceOverride: true, // the quoted price stays when the GST choice changes
    }));
    setItems(sourceItems);
    setLoadedConversionItems(sourceItems);
    setBillDiscountPercent(source.billDiscountPercent || 0);
    setDefaultGstType(source.defaultGstType || "CGST_SGST");
    setDefaultGstPercentage(source.defaultGstPercentage ?? 18);
    setReceivedAmount(Number(source.advanceAmount) > 0 ? String(source.advanceAmount) : "");
    if (Number(source.advanceAmount) > 0) setPaymentStatus("ADVANCE");
    // Items that cannot be sold yet are listed above the table (conversionIssues).
  }, [isProforma, location.state]);

  // Uploading leaves this page, so on an edit it waits until the saved proforma is on the form.
  const [loadedProformaId, setLoadedProformaId] = useState(null);
  const isProformaReady = !proformaEditId || loadedProformaId === proformaEditId;

  useEffect(() => {
    if (!isProforma || !proformaEditId) return;
    // Back from the Excel upload: the form is restored below, with the edits made before the upload.
    if (location.state?.bill) return;
    let live = true;
    // Reuse the proforma already loaded on Proforma View to avoid a duplicate GET.
    const preloaded = location.state?.proformaRecord;
    const sourcePromise =
      preloaded && String(preloaded.id) === String(proformaEditId)
        ? Promise.resolve(preloaded)
        : getProforma(proformaEditId);
    sourcePromise
      .then((source) => {
        if (!live) return;
        const mappedItems = (source.items || []).map((item) => ({
          ...withFormGst(item),
          quantity: Number(item.quantity),
          sellingPrice: Number(item.unitPrice),
          mrp: Number(item.mrp || 0),
          batchId: null,
        }));
        setSelectedStoreId(String(source.storeId || ""));
        setSelectedCustomer({
          id: source.customerId,
          customerName: source.customerName,
          legalName: source.customerLegalName,
          mobileNumber: source.customerMobile,
          email: source.customerEmail,
          gstin: source.customerGstin,
          gstRegistrationType: source.customerGstRegistrationType,
          state: source.customerState,
        });
        setCustomerSearch(source.customerName || "");
        const hydratedCalc = {
          items: [],
          taxableAmount: source.taxableAmount,
          cgst: source.cgstAmount,
          sgst: source.sgstAmount,
          igst: source.igstAmount,
          billDiscount: source.billDiscountAmount,
          roundOff: source.roundOffAmount,
          netPayable: source.netPayable,
        };
        skipNextRecalcRef.current = true;
        hydratedProformaRef.current = { items: mappedItems, calc: hydratedCalc };
        setItems(mappedItems);
        setCalculation(hydratedCalc);
        setBillDiscountPercent(source.billDiscountPercent || 0);
        const adv =
          source.advanceAmount != null
            ? String(source.advanceAmount)
            : source.receivedAmount != null
              ? String(source.receivedAmount)
              : "";
        setReceivedAmount(adv);
        if (source.paymentMethod) {
          setPaymentMethod(source.paymentMethod);
        }
        if (source.paymentReference) {
          setPaymentReference(source.paymentReference);
        }
        setDefaultGstType(source.defaultGstType || "CGST_SGST");
        setDefaultGstPercentage(source.defaultGstPercentage ?? 18);
        setInvoiceDate(source.invoiceDate || today);
        setLoadedProformaId(proformaEditId);
      })
      .catch((error) =>
        toast.error(
          error?.response?.data?.message ||
            "Unable to load the proforma for editing.",
        ),
      );
    return () => {
      live = false;
    };
  }, [isProforma, proformaEditId]);

  /* =====================================================
       LOAD EXISTING INVOICE (edit a sale / complete a draft)
    ===================================================== */

  useEffect(() => {
    if (!isExistingInvoice) return;
    let live = true;
    saleKey.current = null;
    setInvoiceLoading(true);
    setInvoiceEditError("");
    getInvoice(editOrderId)
      .then((source) => {
        if (!live) return;
        if (["CANCELLED", "RETURNED"].includes(source.orderStatus))
          throw new Error("This invoice can no longer be edited.");
        if (
          !source.editToken ||
          (source.items || []).some((item) => !item.inventoryId || !item.batchId)
        )
          throw new Error(
            "This invoice is missing stock references. Its historical stock must be repaired before editing.",
          );
        setIsDraft(source.orderStatus === "DRAFT");
        setOriginalInvoice(source);
        setSelectedStoreId(String(source.storeId));
        setSelectedCustomer({
          id: source.customerId,
          customerName: source.customerName,
          legalName: source.customerLegalName,
          mobileNumber: source.phone,
          gstin: source.customerGstin,
          gstRegistrationType:
            source.customerGstRegistrationType || "UNREGISTERED",
          state: source.customerState,
          email: source.customerEmail,
          billingAddress:
            source.billingAddress || source.customerAddress || "",
          shippingAddress: source.shippingAddress || "",
        });
        setSaleSameAsBilling(
          Boolean(source.billingAddress || source.customerAddress) &&
            (source.billingAddress || source.customerAddress) === source.shippingAddress,
        );
        setCustomerSearch(source.customerName || "");
        setItems(invoiceItemsForEdit(source));
        setBillDiscountPercent(Number(source.billDiscountPercentage || 0));
        const first = source.items[0];
        setDefaultGstType(
          first?.gstType?.startsWith("IGST_")
            ? "IGST"
            : first?.gstType === "NONE"
              ? "NONE"
              : "CGST_SGST",
        );
        setDefaultGstPercentage(Number(first?.gstPercentage ?? 18));
        setInvoiceDate(String(source.orderDate || "").split("T")[0]);
        setPaymentStatus(
          Number(source.balanceAmount) > 0 ? (Number(source.paidAmount) > 0 ? "KEEP" : "UNPAID") : "PAID",
        );
        setPaymentMethod("CASH");
        setPaymentReference("");
      })
      .catch((error) => {
        if (live)
          setInvoiceEditError(
            error.response?.data?.message ||
              error.message ||
              "Unable to load invoice.",
          );
      })
      .finally(() => {
        if (live) setInvoiceLoading(false);
      });
    return () => {
      live = false;
    };
  }, [isExistingInvoice, editOrderId]);

  /* =====================================================
       RETURN FROM THE EXCEL IMPORT PAGE
       Restores the bill that was open before the upload and
       merges the rows the import page accepted.
    ===================================================== */

  const handledBillKey = useRef(null);
  useEffect(() => {
    const bill = location.state?.bill;
    if (!bill || handledBillKey.current === location.key) return;
    handledBillKey.current = location.key;
    saleKey.current = bill.saleKey || null;
    if (bill.saleKey) {
      // Already tried once: the same bill must be sent exactly as before, or the server refuses its key.
      setInvoiceTime(bill.invoiceTime);
    }
    setReceivedAmount(bill.receivedAmount || "");

    setSelectedStoreId(String(bill.storeId || ""));
    setSelectedCustomer(bill.customer || null);
    setCustomerSearch(bill.customerSearch || "");
    setItems(Array.isArray(bill.items) ? bill.items : []);
    setBillDiscountPercent(bill.billDiscountPercent || 0);
    setDefaultGstType(bill.defaultGstType || "CGST_SGST");
    setDefaultGstPercentage(bill.defaultGstPercentage ?? 18);
    if (bill.invoiceDate) setInvoiceDate(bill.invoiceDate);
    setPaymentStatus(bill.paymentStatus || "PAID");
    setPaymentMethod(bill.paymentMethod || "CASH");
    setPaymentReference(bill.paymentReference || "");
    if (bill.editReason) setEditReason(bill.editReason);

    const incoming = location.state?.salesBulk;
    if (isProforma) {
      setInvoiceTime(bill.invoiceTime);
      setReceivedAmount(bill.receivedAmount || "");
      setPhoneSearch(bill.phoneSearch || "");
      setLoadedProformaId(proformaEditId ?? null);
      if (incoming?.preview) applyProformaPreview(incoming.preview, bill);
      return;
    }
    if (incoming?.preview) {
      applyBulkPreview(incoming.preview, {
        type: bill.defaultGstType || "CGST_SGST",
        percentage: bill.defaultGstPercentage ?? 18,
      });
    }
  }, [isProforma, location.key]);

  const paidAmount = Number(originalInvoice?.paidAmount || 0);
  const netPayable = Number(calculation?.netPayable || 0);

  // Editing an invoice with money on it: keep that money and leave the rest due.
  const partPaidInvoice = isInvoiceEdit && paidAmount > 0 && Number(originalInvoice?.balanceAmount) > 0;
  const canKeepPayments = isInvoiceEdit && paidAmount > 0 && (partPaidInvoice || netPayable > paidAmount);
  // Saving a sale as Paid also records money, so without SALES.PAYMENT a sale can only be saved as Unpaid.
  const mustStayUnpaid = !isProforma && !isInvoiceEdit && !hasPermission?.("SALES.PAYMENT");
  // Until the user chooses, a converted proforma records only its advance: the rest stays due.
  const advanceCoversBill = Number(location.state?.proforma?.advanceAmount) >=
    (netPayable || Number(location.state?.proforma?.netPayable));
  const activePaymentStatus = mustStayUnpaid ? "UNPAID"
    : paymentStatus === "ADVANCE" ? (advanceCoversBill ? "PAID" : "UNPAID")
    : paymentStatus === "KEEP" && !canKeepPayments ? "PAID" : paymentStatus;
  const paymentStatusOptions = [
    ["PAID", "Paid"],
    ...(canKeepPayments ? [["KEEP", "Keep Existing Payments, Rest Due"]] : []),
    ...(partPaidInvoice ? [] : [["UNPAID", "Unpaid"]]),
  ];

  // New sale: the amount typed in Received is recorded with the sale; empty means the full amount.
  // On a proforma it is the advance, and a conversion already carries that advance.
  const recordsReceived = !isProforma && !isInvoiceEdit && !location.state?.proforma;
  const receivedError = () => {
    if (!recordsReceived || receivedAmount === "") return null;
    const received = Number(receivedAmount);
    if (!(received > 0)) return "Enter a received amount above zero, or choose Unpaid.";
    if (/\.\d{3,}$/.test(String(receivedAmount).trim())) return "Received amount can have at most 2 decimal places.";
    if (paymentMethod !== "CASH" && received > Number(createdOrderAmount ?? netPayable))
      return "Received amount cannot be more than the bill total for UPI or card.";
    return null;
  };

  // The advance is part of the proforma total. The server checks the same.
  const advanceError = () => {
    if (!isProforma || receivedAmount === "") return null;
    const advance = Number(receivedAmount);
    if (!(advance >= 0)) return "Advance amount cannot be negative.";
    if (/\.\d{3,}$/.test(String(receivedAmount).trim())) return "Advance amount can have at most 2 decimal places.";
    if (advance > netPayable) return `Advance amount ${money(advance)} cannot be more than the proforma total ${money(netPayable)}.`;
    if (advance > 0) {
      if (!["CASH", "UPI", "CARD"].includes(paymentMethod)) return "Select how the advance was paid: Cash, UPI or Card.";
      if (paymentMethod === "UPI" && !paymentReference.trim()) return "UPI UTR number is required for the advance.";
      if (paymentMethod === "CARD" && !paymentReference.trim())
        return "Card transaction/reference number is required for the advance.";
    }
    return null;
  };

  // Every proforma item needs a price. Empty rows are not saved. The server checks the same.
  const proformaPriceError = () => {
    if (!isProforma) return null;
    const filled = items.filter(
      (item) => item.partNumber?.trim() || item.itemName?.trim() || Number(item.sellingPrice) > 0 || Number(item.mrp) > 0,
    );
    const index = filled.findIndex((item) => !(Number(item.sellingPrice) >= 0.005));
    if (index < 0) return null;
    const name = filled[index].partNumber?.trim() || filled[index].itemName?.trim();
    return `Item ${index + 1}${name ? ` (${name})` : ""}: unit price must be more than ₹0. For a free item, enter its price and a 100% discount.`;
  };

  // Says what is missing before the bill can be calculated. Empty rows are ignored.
  const missingItemError = () => {
    const filled = items.filter(
      (item) => item.partNumber?.trim() || item.itemName?.trim() || Number(item.sellingPrice) > 0 || Number(item.mrp) > 0,
    );
    if (filled.length === 0) return "Add at least one item before saving.";
    const index = filled.findIndex((item) => wholeQuantityError(item.quantity, 1));
    if (index < 0) return null;
    const name = filled[index].partNumber?.trim() || filled[index].itemName?.trim();
    return `Item ${index + 1}${name ? ` (${name})` : ""}: ${wholeQuantityError(filled[index].quantity, 1)}.`;
  };

  /* =====================================================
       CREATE / AMEND INVOICE
    ===================================================== */

  const createInvoice = async (saveAsDraft = false) => {
    /* ---------- amend an existing, completed invoice ---------- */
    if (isInvoiceEdit) {
      if (amendmentBusy.current) return;
      if (!editReason.trim()) {
        setInvoiceEditError(
          activePaymentStatus === "UNPAID"
            ? "A reason is required to edit this invoice and mark it as Unpaid."
            : "A reason is required to edit this invoice."
        );
        return;
      }
      if (mrpError) {
        toast.error(mrpError);
        return;
      }
      if (calcLoading || calcError || !calculation) {
        setInvoiceEditError(
          calcError ||
            "Please wait for the invoice calculation before saving.",
        );
        return;
      }
      const balance = Math.max(
        0,
        Number(calculation.netPayable) - Number(originalInvoice?.paidAmount || 0),
      );
      const collectPayment = activePaymentStatus === "PAID";
      if (
        collectPayment &&
        balance > 0 &&
        paymentMethod !== "CASH" &&
        !paymentReference.trim()
      ) {
        setInvoiceEditError(
          paymentMethod === "UPI"
            ? "UPI UTR number is required."
            : "Card transaction/reference number is required.",
        );
        return;
      }
      amendmentBusy.current = true;
      setCreatingInvoice(true);
      setInvoiceEditError("");
      let savedInvoice = null;
      try {
        savedInvoice = await amendInvoice(editOrderId, {
          ...buildAmendmentRequest(items),
          // "UNPAID" stops collected payments from counting; no status keeps them and leaves the rest due.
          paymentStatus: activePaymentStatus === "KEEP" ? null : activePaymentStatus,
          ...(collectPayment
            ? {
                payment: {
                  paymentMethod: paymentMethod || "CASH",
                  transactionNumber:
                    paymentMethod === "CASH" ? null : paymentReference.trim(),
                },
              }
            : {}),
        });
        // Keep the saved item IDs and edit token if payment needs a retry.
        setOriginalInvoice(savedInvoice);
        setItems(invoiceItemsForEdit(savedInvoice));
        const remainingBalance = Number(savedInvoice.balanceAmount);
        if (collectPayment && remainingBalance > 0) {
          // Also supports the existing backend used by New Sale.
          await addPayment({
            orderId: Number(editOrderId),
            collectedBy: String(
              user?.name ?? user?.username ?? user?.email ?? user?.id ?? "Admin",
            ),
            payments: [
              {
                amount: remainingBalance,
                paymentMethod,
                transactionNumber:
                  paymentMethod === "CASH" ? null : paymentReference.trim(),
                remarks: null,
                customerTendered:
                  paymentMethod === "CASH" ? remainingBalance : null,
                changeReturn: 0,
              },
            ],
          }, (saleKey.current ??= newSaleKey()));
        }
        if (
          collectPayment &&
          !["CANCELLED", "RETURNED"].includes(savedInvoice.orderStatus)
        ) {
          const confirmed = await getInvoice(editOrderId);
          if (
            confirmed.orderStatus !== "PAID" ||
            Number(confirmed.balanceAmount) > 0
          )
            throw new Error(
              "Payment is still pending. Please retry saving the payment.",
            );
        }
        navigate(
          `${isPlatformSuperAdmin ? "/owner" : "/store"}/sales/invoice/${editOrderId}`,
          { replace: true },
        );
      } catch (error) {
        if (savedInvoice) {
          try {
            const latest = await getInvoice(editOrderId);
            setOriginalInvoice(latest);
            setItems(invoiceItemsForEdit(latest));
            // A lost response must not cause a second payment on retry.
            if (
              collectPayment &&
              latest.orderStatus === "PAID" &&
              Number(latest.balanceAmount) === 0
            ) {
              navigate(
                `${isPlatformSuperAdmin ? "/owner" : "/store"}/sales/invoice/${editOrderId}`,
                { replace: true },
              );
              return;
            }
          } catch {
            /* Keep saved item IDs; show the failure below. */
          }
        }
        const message =
          (typeof error.response?.data === "string"
            ? error.response.data
            : error.response?.data?.message) ||
          error.message ||
          "Unable to update invoice. Reload before retrying.";
        setInvoiceEditError(
          savedInvoice
            ? `Invoice changes are saved. Payment could not be confirmed: ${message}`
            : message,
        );
      } finally {
        amendmentBusy.current = false;
        setCreatingInvoice(false);
      }
      return;
    }

    /* ---------- new sale / draft / proforma ---------- */

    if (creatingInvoice) {
      return;
    }

    if (!selectedStoreId) {
      toast.warning("Please select a store first.");

      return;
    }

    if (conversionIssues.length > 0 && !createdOrderId) {
      toast.error(
        `This proforma cannot be converted yet. Fix: ${conversionIssues.map((issue) => issue.label).join(", ")}. See the details above the table.`,
      );

      return;
    }

    if (items.length === 0) {
      toast.warning("Add at least one product before saving.");

      return;
    }

    // Rejected Excel rows were never added to items. They do not block
    // saving accepted/corrected rows; server recalculation still validates
    // every item actually included in the sale.
    if (customerLoading) {
      toast.info("Please wait for customer verification to finish.");

      return;
    }

    if (!quantityError && missingItemError()) {
      toast.error(missingItemError());

      return;
    }

    if (proformaPriceError()) {
      toast.error(proformaPriceError());

      return;
    }

    if (mrpError) {
      toast.error(mrpError);

      return;
    }

    if (calcLoading) {
      toast.info("Please wait for the bill calculation to finish.");

      return;
    }

    if (calcError || !calculation) {
      if (!usesProformaCalculation && !isInvoiceEdit) {
        const missingStockRow = items.findIndex((it) => {
          const hasText =
            (it.partNumber && it.partNumber.trim()) ||
            (it.itemName && it.itemName.trim()) ||
            Number(it.sellingPrice) > 0 ||
            Number(it.mrp) > 0;
          const hasInventory =
            it.inventoryId &&
            !String(it.inventoryId).startsWith("row-") &&
            !String(it.inventoryId).startsWith("item-");
          return hasText && !hasInventory;
        });
        if (missingStockRow !== -1) {
          const bad = items[missingStockRow];
          const label =
            (bad.partNumber || "").trim() ||
            (bad.itemName || "").trim() ||
            `Row ${missingStockRow + 1}`;
          toast.error(
            `Row ${missingStockRow + 1}: "${label}" is not selected from store stock. Pick an item from the search dropdown, or use Proforma Invoices for custom items.`,
          );
          return;
        }
      }

      toast.error(
        calcError ||
          "Bill calculation is not available. Please check the bill before saving.",
      );

      return;
    }

    if (!saveAsDraft && activePaymentStatus === "PAID" && receivedError()) {
      toast.error(receivedError());

      return;
    }

    if (advanceError()) {
      toast.error(advanceError());

      return;
    }

    if (saveAsDraft && recordsReceived && Number(receivedAmount) > 0) {
      toast.error("A draft does not record money. Clear the Received amount, or complete the sale.");

      return;
    }

    setCreatingInvoice(true);

    try {
      validateCustomer();

      const payableAmount = Number(
        createdOrderAmount ?? calculation?.netPayable ?? 0,
      );
      if (!Number.isFinite(payableAmount) || payableAmount <= 0) {
        throw new Error("The payable amount must be greater than zero.");
      }
      if (isProforma) {
        const validItems = items.filter(
          (it) =>
            (it.partNumber && it.partNumber.trim()) ||
            (it.itemName && it.itemName.trim()) ||
            Number(it.sellingPrice) > 0 ||
            Number(it.mrp) > 0,
        );
        if (validItems.length === 0) {
          throw new Error("Please add at least one item with details.");
        }
        const proformaPayload = {
          storeId: Number(selectedStoreId),
          customerId: selectedCustomer.id,
          items: validItems.map((item) => ({
            inventoryId:
              item.inventoryId &&
              !String(item.inventoryId).startsWith("row-") &&
              !String(item.inventoryId).startsWith("item-") &&
              !String(item.inventoryId).startsWith("manual-") &&
              !String(item.inventoryId).startsWith("proforma-")
                ? Number(item.inventoryId)
                : null,
            productId: item.productId ?? null,
            localProductId: item.localProductId ?? null,
            partNumber: item.partNumber ?? null,
            itemName: item.itemName ?? null,
            brandName: item.brandName ?? null,
            hsnCode: item.hsnCode ?? null,
            mrp: Number(item.mrp ?? 0),
            quantity: Number(item.quantity || 1),
            unitPrice: Number(item.sellingPrice ?? 0),
            discountPercentage: effectiveDiscountPct(item),
            discountType:
              (item.discountMode || discountType) === "AMOUNT"
                ? "AMOUNT"
                : "PERCENT",
            discountValue:
              (item.discountMode || discountType) === "AMOUNT"
                ? Number(item.discountAmount ?? item.discountValue ?? 0)
                : Number(item.discountPercentage ?? 0),
            gstType: toBackendGstType(item.gstType, item.gstPercentage),
            gstPercentage: Number(item.gstPercentage ?? 0),
          })),
          billDiscountPercent: normalizePercentage(billDiscountPercent),
          draft: Boolean(saveAsDraft),
          advanceAmount:
            receivedAmount !== "" && Number(receivedAmount) > 0
              ? Number(receivedAmount)
              : null,
          paymentMethod:
            receivedAmount !== "" && Number(receivedAmount) > 0
              ? paymentMethod
              : null,
          paymentReference:
            receivedAmount !== "" &&
            Number(receivedAmount) > 0 &&
            paymentMethod !== "CASH"
              ? paymentReference.trim()
              : null,
          defaultGstType,
          defaultGstPercentage,
          invoiceDate,
          // An update keeps the saved time.
          invoiceTime: proformaEditId
            ? null
            : invoiceTime || new Date().toTimeString().slice(0, 8),
        };
        const saved = proformaEditId
          ? await updateProforma(proformaEditId, proformaPayload)
          : await saveProforma(proformaPayload);
        navigate(
          `${isPlatformSuperAdmin ? "/owner" : "/store"}/sales/proforma/${saved.id}`,
          { replace: true },
        );
        return;
      }
      if (
        !saveAsDraft &&
        activePaymentStatus === "PAID" &&
        paymentMethod !== "CASH" &&
        !paymentReference.trim()
      ) {
        throw new Error(
          paymentMethod === "UPI"
            ? "UPI UTR number is required."
            : "Card transaction/reference number is required.",
        );
      }

      /*
       * FINAL ORDER REQUEST
       * inventoryId MUST be sent here (backend: "Inventory ID is required").
       */

      const validSaleItems = items.filter(
        (it) =>
          it.inventoryId &&
          !String(it.inventoryId).startsWith("row-") &&
          Number(it.quantity) > 0,
      );
      if (validSaleItems.length === 0) {
        throw new Error("Please add at least one product with valid stock before saving.");
      }

      const orderData = {
        draft: saveAsDraft,
        ...(isDraft
          ? {
              draftId: Number(editOrderId),
              editToken: originalInvoice?.editToken,
            }
          : {}),

        storeId: Number(selectedStoreId),

        customerId: selectedCustomer.id,

        saleType: "B2B",

        customerName: selectedCustomer.customerName.trim(),
        customerLegalName: (selectedCustomer?.legalName || selectedCustomer?.customerLegalName || "").trim() || null,

        phone: selectedCustomer.mobileNumber.trim(),

        address: (selectedCustomer.billingAddress ?? "").trim(),

        customerGstin: selectedCustomer.gstin ?? null,
        customerGstRegistrationType:
          selectedCustomer.gstRegistrationType ?? "UNREGISTERED",
        customerState: selectedCustomer.state ?? null,
        customerEmail: selectedCustomer.email ?? null,
        billingAddress: selectedCustomer.billingAddress ?? null,
        shippingAddress: selectedCustomer.shippingAddress ?? null,
        placeOfSupply: selectedCustomer.state ?? null,

        paymentMethod: "PENDING",

        invoiceDate,
        invoiceTime: invoiceTime || new Date().toTimeString().slice(0, 8),

        billDiscountPercent: normalizePercentage(billDiscountPercent),
        items: validSaleItems.map((item) => {
          const unitPrice = Number(item.sellingPrice ?? 0);
          return {
            proformaItemId: item.proformaItemId || (location.state?.proforma ? item.id : null),

            productId: item.productId ?? null,

            /*
             * Local products have productId = null.
             * Send localProductId so the backend can resolve them.
             */
            localProductId: item.localProductId ?? null,

            inventoryId: item.inventoryId ?? null,

            batchId: item.batchId ?? null,

            quantity: Number(item.quantity),
            unitPrice,
            sellingPrice: unitPrice,
            mrp: Number(item.mrp ?? 0),

            discountPercentage: effectiveDiscountPct(item),

            gstType: toBackendGstType(item.gstType, item.gstPercentage),
          };
        }),
      };

      console.log("Creating invoice with payload:", orderData);

      const response =
        createdOrderId ??
        (location.state?.proforma?.sourceProformaId
          ? await convertProforma(
              location.state.proforma.sourceProformaId,
              orderData,
              (saleKey.current ??= newSaleKey()),
            )
          : await placeOrder(orderData, (saleKey.current ??= newSaleKey())));

      /*
       * Backend may return: number | { id } | { orderId }
       */

      const orderId = response?.orderId ?? response?.id ?? response;

      if (!orderId) {
        throw new Error(
          "Invoice was created but no order ID was returned by the server.",
        );
      }

      if (saveAsDraft) {
        resetFormState();
        navigate(`${isPlatformSuperAdmin ? "/owner" : "/store"}/sales`, {
          replace: true,
        });
        return;
      }

      setCreatedOrderId(orderId);
      setCreatedOrderAmount(payableAmount);

      // Conversion already records the proforma advance, so collect only what is left.
      const amountToCollect = location.state?.proforma?.sourceProformaId
        ? Number((await getInvoice(orderId)).balanceAmount)
        : payableAmount;

      // Cash above the bill is change to return; the server records only what applies to the bill.
      const received = recordsReceived && receivedAmount !== "" ? Number(receivedAmount) : amountToCollect;

      if (activePaymentStatus === "PAID" && amountToCollect > 0) {
        await addPayment({
          orderId: Number(orderId),
          collectedBy: String(
            user?.name ?? user?.username ?? user?.email ?? user?.id ?? "Admin",
          ),
          payments: [
            {
              amount: Math.min(received, amountToCollect),
              paymentMethod,
              transactionNumber:
                paymentMethod === "CASH" ? null : paymentReference.trim(),
              remarks: null,
              customerTendered: paymentMethod === "CASH" ? received : null,
              changeReturn: 0,
            },
          ],
          allowPartial: received < amountToCollect,
        }, (saleKey.current ??= newSaleKey()));
      }

      // Open the saved invoice; printing remains an explicit invoice action.
      navigate(
        `${isPlatformSuperAdmin ? "/owner" : "/store"}/sales/invoice/${orderId}`,
        { replace: true },
      );
    } catch (error) {
      console.error("Invoice creation failed:", error);

      // The proforma was already converted (another tab, or a changed retry): open that sale.
      const proformaId = location.state?.proforma?.sourceProformaId;
      if (proformaId && !createdOrderId && error?.response?.status === 409) {
        const existing = await getProforma(proformaId).catch(() => null);
        if (existing?.convertedOrderId) {
          const sale = await getInvoice(existing.convertedOrderId).catch(() => null);
          const canCollect = sale?.orderStatus === "PENDING_PAYMENT" &&
            Number(sale.balanceAmount) > 0 && hasPermission?.("SALES.PAYMENT");
          toast.error(
            `This proforma is already converted to a sale. Nothing new was saved.${canCollect ? " Collect the remaining balance here." : ""}`,
          );
          navigate(
            `${isPlatformSuperAdmin ? "/owner" : "/store"}/sales/${canCollect ? "payment" : "invoice"}/${existing.convertedOrderId}`,
            { replace: true },
          );
          return;
        }
      }

      const backendMessage =
        (typeof error?.response?.data === "string"
          ? error.response.data
          : null) ||
        error?.response?.data?.message ||
        error?.response?.data?.error;

      const validationErrors = error?.response?.data?.errors;

      let message =
        saleKeyErrorMessage(error) || backendMessage || error?.message || "Unable to create invoice.";

      if (Array.isArray(validationErrors) && validationErrors.length > 0) {
        message = validationErrors.join("\n");
      }

      // The permission was removed while this page was open: the sale exists, only its payment was refused.
      if (error?.response?.status === 403 && error.config?.url?.includes("/sales-payments")) {
        message = "The sale was saved as Unpaid. You do not have permission to collect payment.";
      }

      toast.error(message);
    } finally {
      setCreatingInvoice(false);
    }
  };

  useEffect(() => {
    const onKey = (event) => {
      if (!(event.ctrlKey || event.metaKey) || event.key !== "Enter") return;
      if (customerModal || batchModalOpen || addItemOpen) return;
      event.preventDefault();
      createInvoice();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /* =====================================================
       RENDER
    ===================================================== */

  if (isExistingInvoice && invoiceLoading)
    return (
      <section className="ns-page">
        <div className="ns-state">Loading invoice for editing...</div>
      </section>
    );

  if (isExistingInvoice && !originalInvoice)
    return (
      <section className="ns-page" role="alert">
        <div className="ns-state">
          <p>{invoiceEditError || "Invoice could not be loaded."}</p>
          <button
            type="button"
            className="ns-btn"
            onClick={() => window.location.reload()}
          >
            Retry
          </button>
        </div>
      </section>
    );

  const renderStockResult = (product, index, onPick) => {
    const quantity = Number(product.quantity ?? 0);
    const mrp = Number(product.mrp ?? 0);
    const sellingPrice = Number(product.sellingPrice ?? product.price ?? 0);
    const productName =
      product.itemName ?? product.productName ?? product.name ?? "Product";
    const partNumber = product.partNumber ?? "-";
    const brand = product.brandName || product.brand;
    const isFromStock = Boolean(product.inventoryId || (quantity > 0 && product.source !== "GLOBAL"));

    return (
      <button
        type="button"
        className="ns-result"
        key={product.inventoryId ?? product.productId ?? index}
        disabled={!isProforma && quantity <= 0}
        onClick={() => onPick(product)}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <strong>{productName}</strong>
            {isFromStock ? (
              <span style={{ fontSize: "10px", padding: "1px 6px", background: quantity > 0 ? "#dcfce7" : "#fee2e2", color: quantity > 0 ? "#15803d" : "#b91c1c", borderRadius: "4px", fontWeight: 700 }}>
                {quantity > 0 ? "In Stock" : "Out of Stock"} ({quantity})
              </span>
            ) : (
              <span style={{ fontSize: "10px", padding: "1px 6px", background: "#e6f0fa", color: "#0b5794", borderRadius: "4px", fontWeight: 700 }}>
                Global Product
              </span>
            )}
          </div>
          <ProductUnitLabel product={product} />
          <span>Part Number: {partNumber} {brand ? `• ${brand}` : ""}</span>
          {product.hsnCode && <span style={{ fontSize: "11px", color: "#64748b" }}>HSN: {product.hsnCode} • GST: {product.gstPercentage ?? 18}%</span>}
        </div>
        <div style={{ textAlign: "right" }}>
          {mrp > 0 && <span style={{ display: "block", fontSize: "11px", color: "#64748b" }}>MRP {money(mrp)}</span>}
          <strong style={{ fontSize: "13px", color: "#1e293b" }}>
            {sellingPrice > 0 ? money(sellingPrice) : mrp > 0 ? `Rate ~${money(calculateRateFromMrp(mrp, product.gstPercentage ?? 18))}` : "Price TBD"}
          </strong>
        </div>
      </button>
    );
  };

  const billItemCount = items.length;
  const pageTitle = isDraft
    ? "Draft Sale"
    : isInvoiceEdit
      ? "Edit Invoice"
      : isProforma
        ? proformaEditId
          ? "Edit Proforma"
          : "New Proforma"
        : "New Sale";

  return (
    <section className="ns-page">
      {/* ============ TOP BAR ============ */}
      <header className="ns-top">
        <h1>{pageTitle}</h1>

        <div className="ns-top-right">
          <div className="ns-store">
            <Store size={15} className="ns-field-icon" color="#f59e0b" />
            {isPlatformSuperAdmin ? (
              <select
                className="ns-input ns-has-icon"
                value={selectedStoreId}
                onChange={handleStoreChange}
                disabled={storeLoading || isExistingInvoice}
                aria-label="Store"
              >
                <option value="">
                  {storeLoading ? "Loading..." : "Select store"}
                </option>
                {stores.map((store) => {
                  const storeId = store.id ?? store.storeId;
                  const storeName =
                    store.storeName ?? store.name ?? `Store ${storeId}`;
                  const storeCode = store.storeCode ?? store.code;
                  return (
                    <option key={storeId} value={storeId}>
                      {storeName}
                      {storeCode ? ` (${storeCode})` : ""}
                    </option>
                  );
                })}
              </select>
            ) : (
              <input
                className="ns-input ns-has-icon"
                readOnly
                value={stores.find((s) => String(s.id) === String(selectedStoreId))?.storeName || (storeLoading ? "Loading..." : "No store selected")}
                aria-label="Store"
              />
            )}
            {storeError && <div className="ns-err">{storeError}</div>}
          </div>

          {isExistingInvoice && (
            <div className="ns-invno">
              <input
                className="ns-input"
                readOnly
                value={originalInvoice?.invoiceNumber || ""}
                placeholder="Invoice No."
                aria-label="Invoice number"
                title="Invoice number"
              />
            </div>
          )}

          <div className="ns-date">
            <Calendar size={15} className="ns-field-icon" color="#1d4ed8" />
            <input
              type="date"
              className="ns-input ns-has-icon"
              value={invoiceDate}
              disabled={isInvoiceEdit}
              onChange={(event) => setInvoiceDate(event.target.value)}
              aria-label="Date"
            />
          </div>

          {!isInvoiceEdit && (
            <>
              <span className="ns-divider" aria-hidden="true" />

              <button
                type="button"
                className="ns-btn tool upload"
                disabled={!selectedStoreId || !isProformaReady}
                onClick={goToBulkUpload}
                title="Import items from an Excel or CSV file"
              >
                <Upload size={15} />
                Upload Excel
              </button>
            </>
          )}

          <span className="ns-divider" aria-hidden="true" />

          <button
            type="button"
            className="ns-close"
            onClick={() =>
              navigate(
                isProforma
                  ? (isPlatformSuperAdmin ? "/owner/sales/proforma" : "/store/sales/proforma")
                  : (isPlatformSuperAdmin ? "/owner/sales" : "/store/sales")
              )
            }
            disabled={creatingInvoice}
            aria-label="Exit"
            title="Exit"
          >
            <X size={18} />
          </button>
        </div>
      </header>

      <div className="ns-body">
        {invoiceEditError && (
          <div className="ns-alert" role="alert">
            {invoiceEditError}
          </div>
        )}

        {/* ============ CUSTOMER BAR ============ */}
       <div className="ns-customer">
  <div className="ns-combo" ref={customerBoxRef}>
    <Search size={14} className="ns-search-icon" />
    <input
      type="text"
      className="ns-input ns-search-input"
      value={customerSearch}
      placeholder={
        selectedStoreId ? "Search customer name or 10-digit mobile..." : "Select store first"
      }
      disabled={!selectedStoreId || isInvoiceEdit}
      onFocus={() => {
        setCustomerDropdownOpen(true);
        loadCustomerOptions(customerSearch);
      }}
      onClick={() => setCustomerDropdownOpen(true)}
      onChange={(event) => {
        const value = event.target.value;
        setCustomerSearch(value);
        setSelectedCustomer(null);
        setCustomerDropdownOpen(true);
        const digits = value.replace(/\D/g, "");
        if (digits.length === 10) {
          lookupCustomerByMobile(digits);
        } else {
          loadCustomerOptions(value);
        }
      }}
    />

    {customerDropdownOpen && (
      <div className="ns-options">
        <button
          type="button"
          className="ns-new-opt"
          onClick={() => openCustomerModal(null, phoneSearch || customerSearch.replace(/\D/g, ""))}
        >
          <Plus size={14} /> New Party / Customer {(phoneSearch || customerSearch.replace(/\D/g, "").slice(0, 10)) ? `(${phoneSearch || customerSearch.replace(/\D/g, "").slice(0, 10)})` : ""}
        </button>
        {customerLoading ? (
          <span>Searching...</span>
        ) : customerResults.length === 0 ? (
          <span>No customers found for this store.</span>
        ) : (
          customerResults.map((customer) => (
            <button
              type="button"
              key={customer.id}
              onClick={() => selectCustomer(customer)}
            >
              <strong>{customer.legalName ? `${customer.legalName} (${customer.customerName})` : customer.customerName}</strong>
              <small>
                {customer.mobileNumber}
                {customer.gstin ? ` · ${customer.gstin}` : ""}
                {customer.balanceAmount != null
                  ? ` · Balance ${money(customer.balanceAmount)}`
                  : ""}
              </small>
            </button>
          ))
        )}
      </div>
    )}
  </div>

  <input
    className="ns-input ns-phone"
    value={selectedCustomer ? selectedCustomer.mobileNumber : phoneSearch}
    placeholder={selectedStoreId ? "Phone / Mobile search" : "Phone (auto-filled)"}
    disabled={!selectedStoreId || isInvoiceEdit}
    maxLength={10}
    onChange={(event) => {
      const val = event.target.value.replace(/\D/g, "").slice(0, 10);
      setPhoneSearch(val);
      if (selectedCustomer && val !== selectedCustomer.mobileNumber) {
        setSelectedCustomer(null);
        setCustomerSearch("");
      }
      if (val.length === 10) {
        lookupCustomerByMobile(val);
      }
    }}
    aria-label="Phone number"
  />

  {!isProforma && (
  <>
    <input
      className="ns-input ns-addr"
      value={selectedCustomer?.billingAddress ?? ""}
      placeholder="Billing address"
      disabled={!selectedCustomer || isInvoiceEdit}
      onChange={(event) =>
        updateSaleAddress("billingAddress", event.target.value)
      }
      aria-label="Billing address"
    />

    <div className="ns-addr-wrap">
      <input
        className="ns-input ns-addr"
        value={selectedCustomer?.shippingAddress ?? ""}
        placeholder="Shipping address"
        disabled={!selectedCustomer || isInvoiceEdit || saleSameAsBilling}
        onChange={(event) =>
          updateSaleAddress("shippingAddress", event.target.value)
        }
        aria-label="Shipping address"
      />
      <label className="ns-same">
        <input
          type="checkbox"
          checked={saleSameAsBilling}
          disabled={!selectedCustomer || isInvoiceEdit}
          onChange={(event) => handleSaleSameAsBilling(event.target.checked)}
        />
        Same as billing
      </label>
    </div>
  </>
)}

  <button
    type="button"
    className="ns-btn soft"
    disabled={!selectedCustomer || isInvoiceEdit}
    onClick={() => openCustomerModal(selectedCustomer)}
    title={
      selectedCustomer
        ? "Edit customer and addresses"
        : "Select a customer first"
    }
  >
    <Pencil size={13} /> Edit Customer / Addresses
  </button>
</div>

        {/* ============ BILL ITEMS ============ */}
        <section className="ns-panel">
          <div className="ns-items-head">
            <div className="ns-items-title">
              <h2>Bill Items</h2>
              <span className="ns-badge">{billItemCount} item(s)</span>
            </div>
            <button
              type="button"
              className={`ns-reset-cols-btn ${hasCustomWidths ? "is-customized" : ""}`}
              onClick={resetAllColumns}
              title="Reset all column widths to default (Double-click any column header border to reset that column)"
            >
              <RotateCcw size={12} />
              <span>Reset Columns</span>
            </button>
          </div>

          {bulkSalePreview && (
            <div
              className={`ns-bulk ${bulkSalePreview.invalidRows > 0 ? "has-errors" : ""}`}
            >
              <div className="ns-bulk-head">
                <strong>{bulkSalePreview.totalRows} rows uploaded</strong>
                <span>
                  {bulkSalePreview.validRows} valid ·{" "}
                  {bulkSalePreview.invalidRows} invalid
                </span>
              </div>
              {bulkSalePreview.invalidRows > 0 && (
                <>
                  <p>
                    Rejected rows are excluded from this {isProforma ? "proforma" : "bill"}. Valid rows can be
                    saved. Upload corrections to add them; previously accepted
                    items are kept.
                  </p>
                  <div className="ns-bulk-errors">
                    {(bulkSalePreview.rows || [])
                      .filter((row) => !row.valid)
                      .map((row) => (
                        <p key={`${row.rowNumber}-${row.partNumber}`}>
                          <strong>
                            Row {row.rowNumber}
                            {row.partNumber ? ` · ${row.partNumber}` : ""}
                          </strong>
                          <span>{(row.errors || []).join(". ")}</span>
                        </p>
                      ))}
                  </div>
                </>
              )}
            </div>
          )}

          {conversionIssues.length > 0 && !createdOrderId && (
            <div className="ns-bulk has-errors" role="alert">
              <div className="ns-bulk-head">
                <strong>This proforma cannot be converted yet</strong>
                <span>{conversionIssues.length} of {conversionSource.items.length} items to fix</span>
              </div>
              <p>The total below includes every item. Fix these items before you save the sale.</p>
              <div className="ns-bulk-errors">
                {conversionIssues.map((issue) => (
                  <p key={issue.id}>
                    <strong>{issue.label}</strong>
                    <span>{issue.message}</span>
                  </p>
                ))}
              </div>
            </div>
          )}

          {changedPrices.length > 0 && !createdOrderId && (
            <div className="ns-bulk is-info" role="status">
              <div className="ns-bulk-head">
                <strong>Stock price is different now</strong>
              </div>
              <p>The sale keeps the quoted price. Prices are before GST.</p>
              <div className="ns-bulk-errors">
                {changedPrices.map((item) => (
                  <p key={item.proformaItemId}>
                    <strong>{item.partNumber || item.itemName}</strong>
                    <span>Quoted {money(item.sellingPrice)}, current stock price {money(item.currentUnitPrice)}</span>
                  </p>
                ))}
              </div>
            </div>
          )}

          <div className="ns-table-wrap">
            <table
              className="ns-table"
              style={{
                width: "100%",
                minWidth: `${colWidths.reduce((a, b) => a + b, 0)}px`,
              }}
            >
              <colgroup>
                {[3.5, 12, 14, 5, 7, 8, 5.5, 6.5, 8, 7.5, 7, 9, 4].map((w, i) => (
                  <col key={i} style={{ width: `${w}%` }} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  <th rowSpan={2}>S.No</th>
                  <th rowSpan={2}>Part Number</th>
                  <th rowSpan={2}>Part Name</th>
                  <th rowSpan={2} className="num">Qty</th>
                  <th rowSpan={2} className="num">MRP</th>
                  <th rowSpan={2} className="num">
                    <div>Price / Unit</div>
                    <select
                      className="ns-th-select"
                      value={columnPriceMode}
                      onChange={(event) => handleColumnPriceModeChange(event.target.value)}
                      aria-label="Price tax mode"
                      style={{ marginTop: 4 }}
                    >
                      <option value="GST_EXCLUSIVE">Without Tax</option>
                      <option value="GST_INCLUSIVE">With Tax</option>
                    </select>
                  </th>
                  <th colSpan={2} className="ctr">Discount</th>
                  <th rowSpan={2} className="num">Taxable</th>
                  <th colSpan={2} className="ctr">GST</th>
                  <th rowSpan={2} className="num">Total</th>
                  <th rowSpan={2} className="ctr">Actions</th>
                </tr>
                <tr>
                  <th className="num">Disc %</th>
                  <th className="num">Disc (₹)</th>
                  <th>
                    <select
                      className="ns-th-select"
                      value={
                        defaultGstType === "NONE"
                          ? "NONE:0"
                          : `${defaultGstType}:${defaultGstPercentage}`
                      }
                      onChange={(event) =>
                        handleDefaultGstChange(event.target.value)
                      }
                      aria-label="Tax type and GST rate"
                    >
                      <optgroup label="GST (CGST + SGST)">
                        {GST_PERCENTAGES.filter((p) => p > 0).map((p) => (
                          <option key={`g${p}`} value={`CGST_SGST:${p}`}>
                            GST {p}%
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="IGST">
                        {GST_PERCENTAGES.filter((p) => p > 0).map((p) => (
                          <option key={`i${p}`} value={`IGST:${p}`}>
                            IGST {p}%
                          </option>
                        ))}
                      </optgroup>
                      <option value="NONE:0">No Tax</option>
                    </select>
                    {renderResizer(10)}
                  </th>
                  <th className="num ns-th-resizable">
                    Amount
                    {renderResizer(11)}
                  </th>
                </tr>
              </thead>

              <tbody>
                {displayRows.map(
                  ({ item, itemIndex, line, allocationIndex }, index) => {
                    const rowQty = Math.max(0, Number(line?.quantity ?? item.quantity ?? 0) || 0);
                    const unitPrice = Number(
                      line?.sellingPrice ?? item.sellingPrice ?? 0,
                    );
                    const gstPct = Number(item.gstPercentage || 0);
                    const gstFactor = gstPct / 100;

                    const discountPct = effectiveDiscountPct(item);
                    const discountBase = unitPrice * rowQty;
                    const discountAmt = lineDiscountAmount(item, unitPrice, rowQty);
                    const computedTaxable = Math.max(0, unitPrice * rowQty - discountAmt);
                    const rowTaxable = Number(
                      line?.taxableAmount != null && Number(line.taxableAmount) > 0
                        ? line.taxableAmount
                        : computedTaxable,
                    );
                    const computedGst = rowTaxable * gstFactor;
                    const rowGstAmount = Number(
                      line?.gstAmount != null && Number(line.gstAmount) > 0
                        ? line.gstAmount
                        : computedGst,
                    );
                    const rowTotal = Number(
                      line?.lineTotal != null && Number(line.lineTotal) > 0
                        ? line.lineTotal
                        : (rowTaxable + rowGstAmount),
                    );
                    const lockedLine = isInvoiceEdit && Boolean(item.orderItemId);

                    return (
                      <tr
                        /* No batch in the key: it changes while the bill recalculates, and the box being typed in would lose focus. */
                        key={`${item.inventoryId || "row"}-${itemIndex}-${allocationIndex}`}
                      >
                        <td>{index + 1}</td>
                        <td className="ns-cell-box ns-part">
                          <input
                            type="text"
                            className="ns-cell-input text-left"
                            placeholder="Search / enter part..."
                            value={item.partNumber || ""}
                            disabled={lockedLine || creatingInvoice}
                            onChange={(event) =>
                              handlePartNumberSearch(
                                itemIndex,
                                event.target.value,
                                event.currentTarget,
                              )
                            }
                            onFocus={(event) => {
                              if ((item.partNumber || "").trim().length >= 2) {
                                handlePartNumberSearch(
                                  itemIndex,
                                  item.partNumber,
                                  event.currentTarget,
                                );
                              }
                            }}
                            aria-label={`Part number for row ${index + 1}`}
                          />
                        </td>
                        <td className="ns-cell-box ns-name">
                          <input
                            type="text"
                            className="ns-cell-input text-left"
                            placeholder="Part name"
                            value={item.itemName || ""}
                            disabled={lockedLine || creatingInvoice}
                            onChange={(event) =>
                              updateItemField(
                                itemIndex,
                                "itemName",
                                event.target.value,
                              )
                            }
                            aria-label={`Part name for row ${index + 1}`}
                          />
                        </td>
                        <td className="ns-cell-box num">
                          <input
                            type="number"
                            min="0"
                            max={isProforma ? undefined : item.availableQuantity}
                            className="ns-cell-input text-right ns-input-qty"
                            placeholder="0"
                            value={
                              item.quantity === 0 || item.quantity === "" || item.quantity == null
                                ? ""
                                : item.quantity
                            }
                            disabled={lockedLine || creatingInvoice}
                            onFocus={(event) => event.currentTarget.select()}
                            onChange={(event) =>
                              updateItemQuantity(
                                itemIndex,
                                event.target.value,
                              )
                            }
                            onBlur={() => finishItemQuantityEdit(itemIndex)}
                            aria-label={`Quantity for ${item.partNumber || index + 1}`}
                          />
                        </td>
                        <td className="ns-cell-box num">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            className="ns-cell-input text-right"
                            placeholder="0.00"
                            value={
                              item.mrp === 0 || item.mrp === "" || item.mrp == null
                                ? ""
                                : item.mrp
                            }
                            disabled={lockedLine || creatingInvoice}
                            onFocus={(event) => event.currentTarget.select()}
                            onChange={(event) =>
                              updateItemField(
                                itemIndex,
                                "mrp",
                                event.target.value,
                              )
                            }
                            aria-label={`MRP for ${item.partNumber || index + 1}`}
                          />
                        </td>
                        <td className="ns-cell-box num">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            className="ns-cell-input text-right ns-input-price"
                            placeholder="0.00"
                            value={shownUnitPrice(item, itemIndex)}
                            disabled={lockedLine || creatingInvoice}
                            title={columnPriceMode === "GST_INCLUSIVE" ? "Unit price (including tax)" : "Unit price (excluding tax)"}
                            onFocus={(event) => event.currentTarget.select()}
                            onChange={(event) =>
                              updateUnitPrice(itemIndex, event.target.value)
                            }
                            onBlur={() => finishPriceEdit(itemIndex)}
                            aria-label={`Unit price for ${item.partNumber || index + 1}`}
                          />
                        </td>
                        <td className="ns-cell-box num">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            className="ns-cell-input text-right"
                            placeholder="0"
                            value={
                              typedDiscount(itemIndex, "PERCENT") ??
                              (!discountPct ? "" : roundTo2(discountPct))
                            }
                            disabled={lockedLine || creatingInvoice}
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) =>
                              updateItemDiscountPercent(itemIndex, e.target.value)
                            }
                            onBlur={() => finishItemDiscount(itemIndex, "PERCENT")}
                            aria-label="Discount percentage"
                          />
                        </td>
                        <td className="ns-cell-box num">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            className="ns-cell-input text-right"
                            placeholder="0.00"
                            value={
                              typedDiscount(itemIndex, "AMOUNT") ??
                              (!discountAmt ? "" : roundTo2(discountAmt).toFixed(2))
                            }
                            disabled={lockedLine || creatingInvoice}
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) =>
                              updateItemDiscountAmount(
                                itemIndex,
                                e.target.value,
                                discountBase,
                              )
                            }
                            onBlur={() => finishItemDiscount(itemIndex, "AMOUNT")}
                            aria-label="Discount amount"
                          />
                        </td>
                        <td className="num ns-calc-cell">
                          {money(rowTaxable)}
                        </td>
                        <td className="num ns-calc-cell">
                          {item.gstType === "NONE" ? (
                            "No Tax"
                          ) : (
                            <>
                              {item.gstPercentage}%
                              <small className="ns-sub">
                                {item.gstType === "IGST"
                                  ? "IGST"
                                  : "CGST + SGST"}
                              </small>
                            </>
                          )}
                        </td>
                        <td className="num ns-calc-cell">
                          {money(rowGstAmount)}
                        </td>
                        <td className="num ns-strong ns-calc-cell ns-calc-total">
                          {money(rowTotal)}
                        </td>
                        <td className="ctr">
                          <button
                            type="button"
                            className="ns-del"
                            onClick={() => removeItem(itemIndex)}
                            disabled={creatingInvoice}
                            title="Remove item"
                            aria-label="Remove item"
                          >
                            <Trash2 size={15} />
                          </button>
                        </td>
                      </tr>
                    );
                  },
                )}
              </tbody>

              {displayRows.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={3}>TOTAL</td>
                    <td className="num">{totals.qty || 0}</td>
                    <td className="num">{money(totals.mrp)}</td>
                    <td className="num">{money(totals.price)}</td>
                    <td className="num" />
                    <td className="num">{money(totals.discount)}</td>
                    <td className="num">{money(totals.taxable)}</td>
                    <td />
                    <td className="num">{money(calculatedGstTotal)}</td>
                    <td className="num">{money(totals.total)}</td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          <div className="ns-table-foot">
            <button type="button" className="ns-add-row" onClick={addNewItemRow}>
              + Add row
            </button>
          </div>
        </section>

        {/* ============ PAYMENT / OVERALL DISCOUNT / EDIT REASON ============ */}
        <div className="ns-bottom">
          <div className="ns-bottom-left">
            {isProforma && (
              <div className="ns-payment">
                <h2>Received</h2>

                <div
                  className="ns-seg"
                  role="group"
                  aria-label="Advance payment mode"
                >
                  {[
                    ["CASH", "Cash"],
                    ["UPI", "UPI"],
                    ["CARD", "Card"],
                  ].map(([method, label]) => (
                    <button
                      key={method}
                      type="button"
                      className={paymentMethod === method ? "active" : ""}
                      onClick={() => {
                        setPaymentMethod(method);
                        setPaymentReference("");
                      }}
                      disabled={creatingInvoice}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {paymentMethod !== "CASH" && (
                  <input
                    className="ns-input"
                    value={paymentReference}
                    maxLength={100}
                    onChange={(event) =>
                      setPaymentReference(event.target.value)
                    }
                    aria-label={
                      paymentMethod === "UPI"
                        ? "UTR number"
                        : "Card transaction/reference number"
                    }
                    placeholder={
                      paymentMethod === "UPI"
                        ? "Enter UPI UTR number"
                        : "Enter card reference number"
                    }
                  />
                )}
              </div>
            )}

            {!isProforma && (
              <div className="ns-payment">
                <h2>Payment</h2>

                {isInvoiceEdit && (
                  <p className="ns-payment-note">
                    Already collected: {money(paidAmount)}. Select Paid to
                    collect the remaining balance when you save.
                    {canKeepPayments && ` Or keep the collected money and leave ${money(Math.max(0, netPayable - paidAmount))} due.`}
                  </p>
                )}

                <div
                  className="ns-seg"
                  role="group"
                  aria-label="Payment status"
                >
                  {paymentStatusOptions.map(([status, label]) => (
                    <button
                      key={status}
                      type="button"
                      className={activePaymentStatus === status ? "active" : ""}
                      onClick={() => {
                        setPaymentStatus(status);
                        if (status === "UNPAID" && recordsReceived) setReceivedAmount("");
                      }}
                      disabled={creatingInvoice || Boolean(createdOrderId) || (mustStayUnpaid && status !== "UNPAID")}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {mustStayUnpaid && (
                  <p className="ns-payment-note">
                    You do not have permission to collect payment, so this sale will be saved as Unpaid.
                  </p>
                )}

                {activePaymentStatus === "PAID" && (
                  <div
                    className="ns-seg"
                    role="group"
                    aria-label="Payment mode"
                  >
                    {[
                      ["CASH", "Cash"],
                      ["UPI", "UPI"],
                      ["CARD", "Card"],
                    ].map(([method, label]) => (
                      <button
                        key={method}
                        type="button"
                        className={paymentMethod === method ? "active" : ""}
                        onClick={() => {
                          setPaymentMethod(method);
                          setPaymentReference("");
                        }}
                        disabled={creatingInvoice || Boolean(createdOrderId)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}

                {activePaymentStatus === "PAID" && paymentMethod !== "CASH" && (
                  <input
                    className="ns-input"
                    value={paymentReference}
                    maxLength={100}
                    onChange={(event) =>
                      setPaymentReference(event.target.value)
                    }
                    aria-label={
                      paymentMethod === "UPI"
                        ? "UTR number"
                        : "Card transaction/reference number"
                    }
                    placeholder={
                      paymentMethod === "UPI"
                        ? "Enter UPI UTR number"
                        : "Enter card reference number"
                    }
                  />
                )}

                {createdOrderId && (
                  <p className="ns-payment-note">
                    Sale #{createdOrderId} was created and stock was deducted.
                    Correct the payment details and save again; a second sale
                    will not be created.
                  </p>
                )}
              </div>
            )}

            {isDraft && (
              <p className="ns-payment-note">
                Draft: stock is deducted only when you complete this sale.
              </p>
            )}

            {isInvoiceEdit && (
              <div className="ns-edit">
                <label htmlFor="invoice-edit-reason">
                  {activePaymentStatus === "UNPAID"
                    ? "Reason for invoice edit & Unpaid status"
                    : "Reason for invoice edit"}{" "}
                  <span aria-hidden="true">*</span>
                </label>
                <textarea
                  id="invoice-edit-reason"
                  required
                  maxLength={500}
                  disabled={creatingInvoice}
                  value={editReason}
                  placeholder={
                    activePaymentStatus === "UNPAID"
                      ? "Specify the reason for editing and marking this invoice as Unpaid..."
                      : undefined
                  }
                  onChange={(event) => {
                    setEditReason(event.target.value);
                    setInvoiceEditError("");
                  }}
                />
                <p className="ns-payment-note">
                  Collected: {money(paidAmount)}. Existing payments are
                  retained.
                </p>
                {paidAmount > netPayable && (
                  <p className="ns-payment-note refund">
                    Refund due: {money(paidAmount - netPayable)}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="ns-bottom-right">
            <div className="ns-overall">
              <label htmlFor="ns-overall-discount">Overall Discount</label>
              <div className="ns-overall-input">
                <input
                  id="ns-overall-discount"
                  className="ns-input"
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={billDiscountPercent}
                  onChange={(event) =>
                    handleBillDiscountChange(event.target.value)
                  }
                />
                <span>%</span>
              </div>
            </div>

            {/* MIDDLE PROMINENT GRAND TOTAL DISPLAY */}
            <div className="ns-overall ns-middle-grand-total">
              <label>Grand Total</label>
              <div className="ns-grand-display">
                <strong>{money(calculation?.netPayable != null ? calculation.netPayable : (totals.total || (totals.taxable + calculatedGstTotal)))}</strong>
              </div>
            </div>

            {!isInvoiceEdit && <div className="ns-overall">
              <label htmlFor="ns-received-amount">
                Received
              </label>
              <div className="ns-overall-input">
                <span>₹</span>
                <input
                  id="ns-received-amount"
                  className="ns-input"
                  type="number"
                  min="0"
                  step="0.01"
                  value={receivedAmount}
                  onChange={(e) => setReceivedAmount(e.target.value)}
                  disabled={
                    creatingInvoice ||
                    Boolean(createdOrderId) ||
                    Boolean(location.state?.proforma) ||
                    (recordsReceived && activePaymentStatus === "UNPAID")
                  }
                  placeholder={recordsReceived && activePaymentStatus === "PAID" ? "Full amount" : "0.00"}
                />
              </div>
            </div>}

            {recordsReceived && paymentMethod === "CASH" && netPayable > 0 && Number(receivedAmount) > netPayable && (
              <p className="ns-payment-note">Change to return: {money(Number(receivedAmount) - netPayable)}</p>
            )}

            {!isInvoiceEdit && Number(receivedAmount) > 0 &&
              !(location.state?.proforma && activePaymentStatus === "PAID") && (
              <div className="ns-balance-due-display">
                <span>Balance Due:</span>
                <strong>{money(Math.max(0, (calculation?.netPayable != null ? Number(calculation.netPayable) : Number(totals.total || (totals.taxable + calculatedGstTotal))) - Number(receivedAmount)))}</strong>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ============ FOOTER: BILL SUMMARY (left) + SAVE (right) ============ */}
      <div className="ns-actions">
        <div className="ns-foot-left">
          <div className="ns-eq" aria-label="Bill summary">
            <div className="ns-term" style={{ "--accent": "#64748b" }}>
              <span>Taxable amount</span>
              <strong>
                {money(
                  calculation?.taxableAmount != null
                    ? calculation.taxableAmount
                    : totals.taxable,
                )}
              </strong>
            </div>

            {defaultGstType === "IGST" ? (
              <>
                <b className="ns-op">+</b>
                <div className="ns-term" style={{ "--accent": "#2563eb" }}>
                  <span>IGST</span>
                  <strong>
                    {money(
                      calculation?.igst != null
                        ? calculation.igst
                        : calculatedGstTotal,
                    )}
                  </strong>
                </div>
              </>
            ) : defaultGstType === "CGST_SGST" ? (
              <>
                <b className="ns-op">+</b>
                <div className="ns-term" style={{ "--accent": "#2563eb" }}>
                  <span>CGST</span>
                  <strong>
                    {money(
                      calculation?.cgst != null
                        ? calculation.cgst
                        : calculatedGstTotal / 2,
                    )}
                  </strong>
                </div>
                <b className="ns-op">+</b>
                <div className="ns-term" style={{ "--accent": "#465160" }}>
                  <span>SGST</span>
                  <strong>
                    {money(
                      calculation?.sgst != null
                        ? calculation.sgst
                        : calculatedGstTotal / 2,
                    )}
                  </strong>
                </div>
              </>
            ) : null}

            {Number(billDiscountPercent) > 0 && (
              <>
                <b className="ns-op">−</b>
                <div className="ns-term" style={{ "--accent": "#16a34a" }}>
                  <span>Bill discount ({billDiscountPercent}%)</span>
                  <strong>{money(calculation?.billDiscount)}</strong>
                </div>
              </>
            )}

            <b className="ns-op">{roundOffValue < 0 ? "−" : "+"}</b>
            <div className="ns-term" style={{ "--accent": "#d97706" }}>
              <span>Round off</span>
              <strong>{money(Math.abs(roundOffValue))}</strong>
            </div>

            <b className="ns-op">=</b>
            <div className="ns-term grand">
              <span>Grand total</span>
              <strong>
                {money(
                  calculation?.netPayable != null
                    ? calculation.netPayable
                    : totals.total || (totals.taxable + calculatedGstTotal),
                )}
              </strong>
            </div>
          </div>

          {calcLoading && <em className="ns-foot-note">Calculating...</em>}
          {(mrpError || calcError) && <em className="ns-foot-note error">{mrpError || calcError}</em>}
        </div>

        <div className="ns-foot-right">
          {(!isInvoiceEdit || isProforma) && !createdOrderId && (
            <button
              type="button"
              className="ns-btn"
              disabled={creatingInvoice}
              onClick={() => createInvoice(true)}
            >
              Save Draft
            </button>
          )}

          <button
            type="button"
            className="ns-btn primary"
            onClick={() => createInvoice()}
            disabled={creatingInvoice}
          >
            {creatingInvoice ? (
              <Loader2 size={14} className="ns-spin" />
            ) : isInvoiceEdit ? (
              "Save Invoice Changes"
            ) : isProforma ? (
              proformaEditId ? (
                "Update Proforma"
              ) : (
                "Save Proforma"
              )
            ) : isDraft ? (
              "Complete Sale"
            ) : (
              "Save Sale"
            )}
          </button>
        </div>
      </div>

      {/* ============ TOASTS ============ */}
      <div className="ns-toasts" aria-live="polite">
        {toasts.map((entry) => {
          const Icon =
            entry.type === "success"
              ? CheckCircle2
              : entry.type === "error"
                ? AlertCircle
                : entry.type === "warning"
                  ? AlertTriangle
                  : Info;
          return (
            <div
              key={entry.id}
              className={`ns-toast ${entry.type}`}
              role={entry.type === "error" ? "alert" : "status"}
            >
              <Icon size={16} className="ns-toast-ico" />
              <span className="ns-toast-msg">{entry.text}</span>
              <button
                type="button"
                onClick={() => dismissToast(entry.id)}
                aria-label="Dismiss"
              >
                <X size={14} />
              </button>
            </div>
          );
        })}
      </div>

      {/* ============ IN-TABLE ROW SEARCH DROPDOWN ============ */}
      {rowSearch && rowSearch.results?.length > 0 && (
        <div
          className="ns-results fixed"
          style={{
            left: rowSearch.left,
            top: rowSearch.top,
            width: rowSearch.width,
            maxHeight: "320px",
            overflowY: "auto",
            zIndex: 5000,
          }}
          onMouseDown={(event) => event.stopPropagation()}
        >
          {rowSearch.results.map((product, index) =>
            renderStockResult(product, index, (picked) =>
              handleAddProduct(picked, rowSearch.itemIndex),
            ),
          )}
        </div>
      )}

      {/* ============ CUSTOMER & ADDRESS MODAL ============ */}
      {customerModal && (
        <CustomerModal
          customer={customerModal.customer}
          prefillMobile={customerModal.prefillMobile}
          storeId={selectedStoreId}
          toast={toast}
          onClose={() => setCustomerModal(null)}
          onSaved={handleCustomerSaved}
        />
      )}

      {/* ============ BATCH MODAL (invoice edit, multiple batches) ============ */}
      {batchModalOpen && (
        <div className="ns-overlay">
          <div className="ns-modal">
            <div className="ns-modal-head">
              <div>
                <h2>Select Batch</h2>
                <p>{selectedProductForBatch?.itemName ?? "Product"}</p>
              </div>
              <button
                type="button"
                onClick={closeBatchSelector}
                aria-label="Close batch selector"
              >
                <X size={17} />
              </button>
            </div>
            <div className="ns-batch-list">
              {availableBatches.map((batch) => {
                const selected =
                  String(selectedBatchId) === String(batch.batchId ?? batch.id);
                return (
                  <button
                    type="button"
                    key={batch.batchId ?? batch.id}
                    className={`ns-batch-opt ${selected ? "selected" : ""}`}
                    onClick={() =>
                      setSelectedBatchId(batch.batchId ?? batch.id)
                    }
                  >
                    <div>
                      <strong>
                        {batch.batchNumber ?? batch.batchNo ?? batch.id}
                      </strong>
                      {(batch.recommended || batch.fifo || batch.isFifo) && (
                        <span className="ns-fifo">FIFO</span>
                      )}
                    </div>
                    <span>
                      Available: {Number(batch.availableQuantity ?? 0)}
                    </span>
                    <span>MRP: {money(batch.mrp)}</span>
                    <span>
                      Selling:{" "}
                      {money(
                        batch.sellingPrice ?? batch.sellingPriceAmount ?? 0,
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="ns-modal-foot">
              <button
                type="button"
                className="ns-btn"
                onClick={closeBatchSelector}
              >
                Cancel
              </button>
              <button
                type="button"
                className="ns-btn primary"
                disabled={!selectedBatchId || batchLoading}
                onClick={confirmBatchSelection}
              >
                Select Batch
              </button>
            </div>
          </div>
        </div>
      )}
      {addItemOpen &&
  createPortal(
    <>
      <div
        className="stock-drawer-overlay"
        onClick={() => setAddItemOpen(false)}
        aria-hidden="true"
      />
      <aside
        className="stock-drawer stock-drawer--wide"
        role="dialog"
        aria-modal="true"
        aria-label="Add Item"
      >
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
            storeId={selectedStoreId || null}
            validatePrices={defaultValidatePrices}
            onCreated={handleItemCreated}
            onSelectApproved={() => setAddItemOpen(false)}
          />
        </div>
      </aside>
    </>,
    document.body,
  )}
    </section>
  );
}
