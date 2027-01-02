// Columns of the sales invoice item table: which ones show, and how wide they are.
// Item, Quantity and Amount have no setting on purpose, so no saved value can hide them.
export const MANDATORY_INVOICE_COLUMNS = ["Item / Product", "Quantity", "Amount"];

export const OPTIONAL_INVOICE_COLUMNS = [
  { key: "slNo", field: "showSlNoCol", label: "Sl No" },
  { key: "partNo", field: "showPartNoCol", label: "Part Number" },
  { key: "hsn", field: "showHsnCol", label: "HSN" },
  { key: "brand", field: "showBrandCol", label: "Brand" },
  { key: "batch", field: "showBatchCol", label: "Batch Number" },
  { key: "unit", field: "showUnitCol", label: "Unit" },
  { key: "mrp", field: "showMrpCol", label: "MRP" },
  { key: "rate", field: "showRateCol", label: "Rate" },
  { key: "discount", field: "showDiscountCol", label: "Discount" },
  { key: "taxable", field: "showTaxableCol", label: "Taxable Value" },
  { key: "gstRate", field: "showGstRateCol", label: "GST Rate" },
  { key: "taxAmount", field: "showTaxAmountCol", label: "Tax Amount" },
];

export const DEFAULT_COLUMN_SETTINGS = {
  showSlNoCol: true,
  showPartNoCol: true,
  showHsnCol: true,
  showBrandCol: true,
  showBatchCol: false,
  showUnitCol: true,
  showMrpCol: true,
  showRateCol: true,
  showDiscountCol: true,
  showTaxableCol: true,
  showGstRateCol: true,
  showTaxAmountCol: null, // not chosen yet: on, except in Navy and Soft, which never printed it
};

export const isBorderedTheme = (themeKey) => themeKey === "navy" || themeKey === "soft";

/** { slNo: true, partNo: false, ... }. A missing or damaged value counts as the default. */
export function visibleInvoiceColumns(settings, bordered) {
  const isOn = ({ key, field }) => {
    const saved = settings?.[field];
    if (typeof saved === "boolean") return saved;
    return key === "taxAmount" ? !bordered : DEFAULT_COLUMN_SETTINGS[field];
  };
  return Object.fromEntries(OPTIONAL_INVOICE_COLUMNS.map((column) => [column.key, isOn(column)]));
}

// Column widths (percent). Each set adds up to 100 when all its columns show.
const WIDTHS = {
  sale: {
    discount: { slNo: 5, item: 21, partNo: 10, qty: 6, mrp: 9, rate: 9, discount: 11, taxable: 9, gst: 10, amount: 10 },
    noDiscount: { slNo: 5, item: 28, partNo: 11, qty: 6, mrp: 10, rate: 10, taxable: 10, gst: 10, amount: 10 },
  },
  bordered: {
    discount: { slNo: 4, item: 23, partNo: 13, qty: 5, mrp: 8, rate: 8, discount: 10, taxable: 8, gst: 9, amount: 12 },
    noDiscount: { slNo: 5, item: 30, partNo: 11, qty: 6, mrp: 10, rate: 10, taxable: 10, gst: 8, amount: 10 },
  },
};

/** Widths (percent) for the columns that show. The space of hidden columns is shared by the others in proportion; Sl No keeps its size. */
export function invoiceColumnWidths(keys, bordered) {
  const set = WIDTHS[bordered ? "bordered" : "sale"][keys.includes("discount") ? "discount" : "noDiscount"];
  const fixed = keys.includes("slNo") ? set.slNo : 0;
  const total = keys.reduce((sum, key) => sum + set[key], 0) - fixed;
  return keys.map((key) => (key === "slNo" ? fixed : (set[key] * (100 - fixed)) / total));
}
