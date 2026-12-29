// Turns the rows accepted by the proforma Excel upload into proforma form lines.

const partKey = (value) => String(value ?? "").trim().toLowerCase();
const uniqueId = (index) => `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`;

// The rate before GST. rateFromMrp: the form's own rule for a unit price equal to the MRP (it already includes GST).
const rateBeforeGst = (row, gst, rateFromMrp) => {
  const mrp = Number(row.mrp || 0);
  const unitPrice = Number(row.unitPrice);
  return mrp > 0 && unitPrice === mrp ? rateFromMrp(mrp, gst) : unitPrice;
};

/**
 * Rejects rows whose rupee discount is more than the line value before GST. The server cannot check this
 * on upload, because the GST is chosen on the proforma and is not in the file.
 */
export function rejectLargeDiscounts(preview, { gstType, gstPercentage, rateFromMrp }) {
  const gst = gstType === "NONE" ? 0 : Number(gstPercentage || 0);
  const errorOf = (row) => {
    if (row.discountType !== "AMOUNT") return null;
    const lineValue = Math.round(rateBeforeGst(row, gst, rateFromMrp) * Number(row.requestedQuantity) * 100) / 100;
    return Number(row.discountValue || 0) > lineValue
      ? `Discount ₹${Number(row.discountValue).toFixed(2)} cannot be more than the line value before GST ₹${lineValue.toFixed(2)}`
      : null;
  };
  const rows = (preview.rows || []).map((row) => {
    const error = row.valid ? errorOf(row) : null;
    return error ? { ...row, valid: false, errors: [...(row.errors || []), error] } : row;
  });
  const validRows = rows.filter((row) => row.valid).length;
  return {
    ...preview,
    rows,
    items: (preview.items || []).filter((row) => !errorOf(row)),
    validRows,
    invalidRows: rows.length - validRows,
  };
}

/** preview.items -> form lines. GST comes from the proforma, not from the file. */
export function proformaExcelLines(rows, { gstType, gstPercentage, rateFromMrp }) {
  const gst = gstType === "NONE" ? 0 : Number(gstPercentage || 0);
  return (rows || []).map((row, index) => {
    const quantity = Number(row.requestedQuantity);
    const mrp = Number(row.mrp || 0);
    const sellingPrice = rateBeforeGst(row, gst, rateFromMrp);
    const isAmount = row.discountType === "AMOUNT";
    const discountValue = Number(row.discountValue || 0);
    const base = sellingPrice * quantity;
    return {
      _rowId: `row-${uniqueId(index)}`,
      inventoryId: `manual-${uniqueId(index)}`, // the server finds the catalogue part by its part number
      productId: null,
      localProductId: null,
      batchId: null,
      batchNumber: null,
      partNumber: row.partNumber || "",
      itemName: row.itemName || "",
      brandName: row.brandName || "",
      brand: row.brandName || "",
      hsnCode: "",
      stockUnit: "PCS",
      packSize: null,
      contentsUnit: null,
      quantity,
      availableQuantity: 999999,
      mrp,
      sellingPrice,
      isManualPriceOverride: true, // the file's price stays when the GST choice changes
      discountMode: isAmount ? "AMOUNT" : "PERCENT",
      discountPercentage: isAmount ? Math.min(100, (discountValue / base) * 100) : discountValue,
      discountAmount: isAmount ? discountValue : (base * discountValue) / 100,
      discountValue,
      gstType,
      gstPercentage: gst,
      gstAmount: 0,
      taxableAmount: 0,
      lineTotal: 0,
      excelPartNumber: row.partNumber || "",
    };
  });
}

const isBlank = (item) =>
  !partKey(item.partNumber) && !partKey(item.itemName) && !item.productId && !item.localProductId &&
  !(Number(item.mrp) > 0) && !(Number(item.sellingPrice) > 0);

// A line stops being an Excel line when another part is chosen on it.
const isExcelLine = (item) => Boolean(partKey(item.excelPartNumber)) && partKey(item.excelPartNumber) === partKey(item.partNumber);

const discountOf = (item) =>
  item.discountMode === "AMOUNT"
    ? Number(item.discountAmount || 0)
    : (Number(item.sellingPrice || 0) * Number(item.quantity || 0) * Number(item.discountPercentage || 0)) / 100;

const isSameLine = (a, b) =>
  partKey(a.partNumber) === partKey(b.partNumber) &&
  Number(a.quantity) === Number(b.quantity) &&
  Math.abs(Number(a.sellingPrice) - Number(b.sellingPrice)) < 0.005 &&
  Math.abs(Number(a.mrp || 0) - Number(b.mrp || 0)) < 0.005 &&
  // Saved discounts are rounded percentages, so allow that much difference.
  Math.abs(discountOf(a) - discountOf(b)) <= 0.01 + Number(a.sellingPrice) * Number(a.quantity) * 0.0001;

/**
 * Adds the uploaded lines to the form lines.
 * - Earlier Excel lines with a part number in the new file are replaced, so uploading a file again never doubles quantities.
 * - Typed lines and saved lines are always kept.
 * - A saved line (it has an id) that is exactly the same as an uploaded one is not added a second time.
 * - Every line of the file stays its own line, so one part can have two prices.
 */
export function mergeProformaExcelLines(current, uploaded) {
  const inFile = new Set(uploaded.map((item) => partKey(item.partNumber)));
  const kept = (current || []).filter((item) => !isBlank(item) && !(isExcelLine(item) && inFile.has(partKey(item.partNumber))));

  const savedLines = kept.filter((item) => item.id != null);
  const added = uploaded.filter((line) => {
    const match = savedLines.findIndex((saved) => isSameLine(saved, line));
    if (match < 0) return true;
    savedLines.splice(match, 1);
    return false;
  });

  const addedParts = new Set(added.map((item) => partKey(item.partNumber)));
  const repeatedParts = [...new Set(kept.filter((item) => addedParts.has(partKey(item.partNumber))).map((item) => item.partNumber))];
  return { items: [...kept, ...added], addedCount: added.length, alreadySavedCount: uploaded.length - added.length, repeatedParts };
}
