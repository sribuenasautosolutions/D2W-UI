import { useEffect, useMemo, useState } from "react";
import { ArrowRight, CheckCircle2, X } from "lucide-react";
import api from "../../../services/api";
import "./BillColumnMapperModal.css";

const TARGET_FIELDS = [
  { value: "IGNORE", label: "— Ignore —" },
  { value: "partNumber", label: "Part No." },
  { value: "itemName", label: "Item Name" },
  { value: "brandName", label: "Brand" },
  { value: "hsnCode", label: "HSN" },
  { value: "quantity", label: "Qty" },
  { value: "purchasePrice", label: "Purchase Price" },
  { value: "mrp", label: "MRP" },
  { value: "sellingPrice", label: "Rate" },
  { value: "discountPercentage", label: "Disc %" },
  { value: "splDiscountPercentage", label: "Spl Disc %" },
  { value: "gstPercentage", label: "GST %" },
  { value: "cgstPct", label: "CGST % (auto-adds to GST %)" },
  { value: "sgstPct", label: "SGST % (auto-adds to GST %)" },
  { value: "igstPct", label: "IGST % (auto-adds to GST %)" },
  { value: "taxableValue", label: "Taxable Value (calculates Purchase Price)" },
  { value: "lineAmountWithTax", label: "Amount (With Tax → calculates Purchase Price)" },
  { value: "rackNumber", label: "Rack" },
];

const parseNum = (raw) => {
  if (raw == null) return null;
  const cleaned = String(raw).trim().split(/\s+/)[0].replace(/,/g, "").replace(/%/g, "").replace(/₹/g, "");
  if (!cleaned || !/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
};

const safePct = (n) => (n != null && n > 0 && n < 100 ? n : 0);
const safeGst = (n) => (n != null && n > 0 && n <= 100 ? n : 0);

const GST_SLAB_VALUES = new Set([0, 2.5, 5, 6, 9, 12, 14, 18, 28]);

/**
 * Extracts a GST / CGST / SGST / IGST percentage from a cell that may also
 * contain a tax amount (e.g. "55.38 9.00" or "9.00 404.34" -> 9).
 */
const parseTaxSlab = (raw) => {
  if (raw == null) return 0;
  const nums = String(raw)
    .trim()
    .split(/\s+/)
    .map((t) => {
      const cleaned = t.replace(/,/g, "").replace(/%/g, "").replace(/₹/g, "");
      if (!cleaned || !/^\d+(\.\d+)?$/.test(cleaned)) return null;
      const n = Number(cleaned);
      return Number.isFinite(n) && n >= 0 && n <= 28 ? n : null;
    })
    .filter((n) => n !== null);
  if (!nums.length) return 0;
  const exactSlab = nums.find((n) => GST_SLAB_VALUES.has(n));
  if (exactSlab !== undefined) return exactSlab;
  return nums[0];
};

export default function BillColumnMapperModal({
  open,
  preview,
  storeId,
  onClose,
  onApply,
}) {
  const [mapping, setMapping] = useState({});
  const [vendors, setVendors] = useState([]);
  const [selectedVendorId, setSelectedVendorId] = useState("");
  const [saveTemplate, setSaveTemplate] = useState(true);
  const [applying, setApplying] = useState(false);
  const [showIgnored, setShowIgnored] = useState(false);

  const headers = useMemo(() => preview?.headers || [], [preview]);
  const rawRows = useMemo(() => preview?.rows || [], [preview]);
  const hasSavedMapping = Boolean(preview?.savedMapping && Object.keys(preview.savedMapping).length > 0);

  useEffect(() => {
    if (!open || !preview) return;
    const initial = {};
    headers.forEach((h) => {
      initial[h] = preview.savedMapping?.[h] || preview.suggestedMapping?.[h] || "IGNORE";
    });
    setMapping(initial);
    setSelectedVendorId(preview.matchedVendorId ? String(preview.matchedVendorId) : "");
    setSaveTemplate(true);
  }, [open, preview, headers]);

  useEffect(() => {
    if (!open || !storeId) return;
    api
      .get("/vendors", { params: { storeId: Number(storeId), activeOnly: true } })
      .then((res) => setVendors(Array.isArray(res.data) ? res.data : []))
      .catch(() => setVendors([]));
  }, [open, storeId]);

  const handleVendorPick = async (vendorId) => {
    setSelectedVendorId(vendorId);
    if (!vendorId || !storeId) return;
    try {
      const res = await api.get("/vendor-purchases/import/mapping", {
        params: { storeId: Number(storeId), vendorId: Number(vendorId) },
      });
      if (res.data && Object.keys(res.data).length > 0) {
        setMapping((prev) => {
          const next = { ...prev };
          headers.forEach((h) => {
            if (res.data[h]) next[h] = res.data[h];
          });
          return next;
        });
      }
    } catch {
      // ignore
    }
  };

  if (!open || !preview) return null;

  const sampleText = (colIdx) => {
    const samples = [];
    for (let i = 0; i < Math.min(2, rawRows.length); i++) {
      const val = String(rawRows[i]?.[colIdx] || "").trim();
      if (val) samples.push(val.length > 26 ? `${val.slice(0, 26)}…` : val);
    }
    return samples.length ? samples.join("  |  ") : "—";
  };

  const applyMappingAndImport = async () => {
    setApplying(true);
    try {
      if (saveTemplate && selectedVendorId && storeId) {
        try {
          await api.post(
            "/vendor-purchases/import/save-mapping",
            mapping,
            { params: { storeId: Number(storeId), vendorId: Number(selectedVendorId) } }
          );
        } catch {
          // non-blocking: still import rows even if saving template fails
        }
      }

      const builtRows = [];
      let rowNum = 1;
      for (const cells of rawRows) {
        const bucket = {};
        headers.forEach((h, idx) => {
          const target = mapping[h];
          if (!target || target === "IGNORE") return;
          const val = String(cells[idx] || "").trim();
          if (!val) return;
          bucket[target] = bucket[target] ? `${bucket[target]} ${val}` : val;
        });

        // Strip stray leading "%", bullet, or serial numbers spilled from adjacent columns (e.g. "% 1882709080")
        let partRaw = String(bucket.partNumber || "")
          .trim()
          .replace(/^[%•*\s]+/, "")
          .replace(/^\d{1,3}\s+/, "");
        const itemName = String(bucket.itemName || "").trim();
        let qtyDec = parseNum(bucket.quantity);
        // Recover trailing integer qty spilled into Part No. on watermarked PDFs (e.g. "1882709080 12")
        if ((!qtyDec || qtyDec <= 0) && partRaw) {
          const spilled = partRaw.match(/^([A-Z0-9][A-Z0-9\-/]{3,})\s+(\d{1,4})$/i);
          if (spilled) {
            partRaw = spilled[1];
            qtyDec = Number(spilled[2]);
          }
        }
        if (!qtyDec || qtyDec <= 0 || qtyDec > 10000) continue;
        if (!partRaw && !itemName) continue;

        const qty = Math.round(qtyDec);
        // Match 6-8 digit HSN even when preceded by text (e.g. "(VTEC ENGE87089300" -> "87089300")
        const hsnMatch = String(bucket.hsnCode || "").match(/(\d{6,8})(?!\d)/);
        const hsnCode = hsnMatch ? hsnMatch[1] : "";

        const mrpNum = parseNum(bucket.mrp) ?? 0;
        const sellingNum = parseNum(bucket.sellingPrice) ?? 0;
        const ppDirect = parseNum(bucket.purchasePrice);
        const taxable = parseNum(bucket.taxableValue);
        const lineAmtWithTax = parseNum(bucket.lineAmountWithTax);

        let d1 = safePct(parseNum(bucket.discountPercentage));
        let d2 = safePct(parseNum(bucket.splDiscountPercentage));
        // Some tight PDFs merge Discount + Spl Disc into one cell (e.g. "51.70 3.00").
        // Split cleanly into Disc % (first) and Spl Disc % (second) when both are valid %.
        if (d1 === 0 && bucket.splDiscountPercentage) {
          const tokens = String(bucket.splDiscountPercentage)
            .trim()
            .split(/[\s|]+/)
            .map((t) => parseNum(t))
            .filter((n) => n != null && n >= 0 && n < 100);
          if (tokens.length >= 2) {
            d1 = safePct(tokens[0]);
            d2 = safePct(tokens[1]);
          }
        } else if (d2 === 0 && bucket.discountPercentage) {
          const tokens = String(bucket.discountPercentage)
            .trim()
            .split(/[\s|]+/)
            .map((t) => parseNum(t))
            .filter((n) => n != null && n >= 0 && n < 100);
          if (tokens.length >= 2 && tokens[1] < 50) {
            d1 = safePct(tokens[0]);
            d2 = safePct(tokens[1]);
          }
        }
        const d3 = safePct(parseNum(bucket.bulkDiscountPercentage));
        const factor = (1 - d1 / 100) * (1 - d2 / 100) * (1 - d3 / 100);

        const cgstPct = parseTaxSlab(bucket.cgstPct);
        const sgstPct = parseTaxSlab(bucket.sgstPct);
        const igstPct = parseTaxSlab(bucket.igstPct);
        // Pick a single valid GST %:
        // - If both CGST & SGST mapped -> add them (9 + 9 = 18)
        // - If only CGST or only SGST mapped -> multiply by 2 (9 -> 18)
        // - If IGST mapped -> use IGST directly
        const directGstTokens = String(bucket.gstPercentage || "")
          .trim()
          .split(/\s+/)
          .map((t) => safeGst(parseNum(t)))
          .filter((n) => n > 0 && n <= 28);
        const directGstSum = directGstTokens.reduce((a, b) => a + b, 0);
        let splitGst = 0;
        if (cgstPct > 0 && sgstPct > 0) {
          splitGst = cgstPct + sgstPct;
        } else if (cgstPct > 0) {
          splitGst = cgstPct * 2;
        } else if (sgstPct > 0) {
          splitGst = sgstPct * 2;
        } else if (igstPct > 0) {
          splitGst = igstPct;
        }
        const gstPercentage =
          splitGst > 0 && splitGst <= 100
            ? splitGst
            : directGstSum > 0 && directGstSum <= 100
              ? directGstSum
              : 18;

        let purchasePrice = null;
        if (ppDirect != null && ppDirect > 0) {
          purchasePrice = Number(ppDirect.toFixed(2));
        } else if (lineAmtWithTax != null && lineAmtWithTax > 0 && qty > 0) {
          purchasePrice = Number(((lineAmtWithTax / (1 + gstPercentage / 100)) / qty).toFixed(2));
        } else if (taxable != null && taxable > 0 && qty > 0) {
          const perUnitTaxable = taxable / qty;
          // Some vendors (e.g. Essarr Automotives) print Rate * Qty BEFORE discount
          // in a column titled "Taxable Amount". Detect that and apply Disc % / Spl Disc %.
          const matchesPreDiscountRate =
            factor < 1 && sellingNum > 0 && Math.abs(perUnitTaxable - sellingNum) <= 0.5;
          const matchesPreDiscountMrp =
            factor < 1 && mrpNum > 0 && Math.abs(perUnitTaxable - mrpNum) <= 0.5;
          purchasePrice = Number(
            (matchesPreDiscountRate || matchesPreDiscountMrp
              ? perUnitTaxable * factor
              : perUnitTaxable
            ).toFixed(2)
          );
        } else if (sellingNum > 0) {
          purchasePrice = Number((sellingNum * factor).toFixed(2));
        } else if (mrpNum > 0) {
          purchasePrice = Number((mrpNum * factor).toFixed(2));
        }

        builtRows.push({
          rowNumber: rowNum++,
          partNumber: (partRaw || itemName).toUpperCase(),
          itemName,
          brandName: String(bucket.brandName || "").trim(),
          hsnCode,
          quantity: qty,
          purchasePrice,
          mrp: mrpNum > 0 ? Number(mrpNum.toFixed(2)) : 0,
          sellingPrice: sellingNum > 0 ? Number(sellingNum.toFixed(2)) : 0,
          discountPercentage: Number(d1.toFixed(2)),
          splDiscountPercentage: Number(d2.toFixed(2)),
          gstPercentage: Number(gstPercentage.toFixed(2)),
          rackNumber: String(bucket.rackNumber || "").trim(),
          priceSource: "MANUAL",
          errors: [],
        });
      }

      const bulkPct = preview.bulkDiscountPct != null ? Number(preview.bulkDiscountPct) : 0;
      const bulkFactor = bulkPct > 0 && bulkPct < 100 ? 1 - bulkPct / 100 : 1;
      const taxableSum = builtRows.reduce((s, r) => s + Number(r.purchasePrice || 0) * Number(r.quantity || 0), 0) * bulkFactor;
      const gstSum = builtRows.reduce(
        (s, r) => s + Number(r.purchasePrice || 0) * Number(r.quantity || 0) * bulkFactor * (Number(r.gstPercentage || 0) / 100),
        0
      );
      const extractedTotal = Number((taxableSum + gstSum).toFixed(2));
      const pdfTotal = preview.pdfGrandTotal != null ? Number(preview.pdfGrandTotal) : null;
      const warnings = [];
      if (pdfTotal && Math.abs(extractedTotal - pdfTotal) > 1) {
        warnings.push(
          `Extracted total ₹${extractedTotal.toFixed(2)} differs from bill total ₹${pdfTotal.toFixed(2)} — please review before saving.`
        );
      }

      const mappedValues = Object.values(mapping);
      await onApply({
        fileName: preview.fileName,
        providerUsed: "COLUMN MAPPING",
        priceMode:
          mappedValues.includes("taxableValue") ||
          mappedValues.includes("lineAmountWithTax") ||
          mappedValues.includes("sellingPrice")
            ? "GST_EXCLUSIVE"
            : "GST_INCLUSIVE",
        matchedVendorId: selectedVendorId ? Number(selectedVendorId) : preview.matchedVendorId,
        invoiceNumber: preview.invoiceNumber,
        invoiceDate: preview.invoiceDate,
        gstMode: preview.gstMode,
        bulkDiscountPct: preview.bulkDiscountPct ?? null,
        totalRows: builtRows.length,
        validRows: builtRows.length,
        invalidRows: 0,
        rows: builtRows,
        warnings,
      });
    } finally {
      setApplying(false);
    }
  };

  return (
    <div
      className="bcm-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !applying) onClose?.();
      }}
    >
      <div className="bcm-modal" role="dialog" aria-modal="true">
        <div className="bcm-header">
          <div>
            <h2>Map PDF Columns</h2>
            <p className="bcm-sub">
              {preview.fileName} · {preview.pagesProcessed} page{preview.pagesProcessed === 1 ? "" : "s"} ·{" "}
              {rawRows.length} raw rows detected
            </p>
          </div>
          <button type="button" className="bcm-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="bcm-body">
          {hasSavedMapping && (
            <div className="bcm-saved-banner">
              <CheckCircle2 size={15} />
              <span>Loaded saved column mapping for <strong>{preview.vendorName || "this vendor"}</strong>.</span>
            </div>
          )}

          <div className="bcm-vendor-bar">
            <label>
              <span>Vendor (to save &amp; reuse mapping)</span>
              <select value={selectedVendorId} onChange={(e) => handleVendorPick(e.target.value)}>
                <option value="">Select vendor (optional)</option>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.vendorName} {v.gstNumber ? `(${v.gstNumber})` : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="bcm-save-check">
              <input
                type="checkbox"
                checked={saveTemplate}
                disabled={!selectedVendorId}
                onChange={(e) => setSaveTemplate(e.target.checked)}
              />
              <span>Save mapping for this vendor</span>
            </label>
          </div>

          <div className="bcm-table-wrap">
            <table className="bcm-table">
              <thead>
                <tr>
                  <th>PDF Column</th>
                  <th>Sample Values (Rows 1–2)</th>
                  <th>D2W Bill Field</th>
                </tr>
              </thead>
              <tbody>
                {headers.map((header, idx) => {
                  const isIgnored = !mapping[header] || mapping[header] === "IGNORE";
                  if (isIgnored && !showIgnored) return null;
                  return (
                    <tr key={header}>
                      <td className="bcm-col-name">{header}</td>
                      <td className="bcm-sample">{sampleText(idx)}</td>
                      <td>
                        <select
                          className={`bcm-select${!isIgnored ? " is-mapped" : ""}`}
                          value={mapping[header] || "IGNORE"}
                          onChange={(e) =>
                            setMapping((prev) => ({ ...prev, [header]: e.target.value }))
                          }
                        >
                          {TARGET_FIELDS.map((f) => (
                            <option key={f.value} value={f.value}>
                              {f.label}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {headers.some((h) => !mapping[h] || mapping[h] === "IGNORE") && (
            <label className="bcm-save-check" style={{ marginTop: 10, display: "inline-flex" }}>
              <input
                type="checkbox"
                checked={showIgnored}
                onChange={(e) => setShowIgnored(e.target.checked)}
              />
              <span>
                Show ignored columns (
                {headers.filter((h) => !mapping[h] || mapping[h] === "IGNORE").length})
              </span>
            </label>
          )}
        </div>

        <div className="bcm-footer">
          <button type="button" className="bcm-btn-cancel" onClick={onClose} disabled={applying}>
            Cancel
          </button>
          <button
            type="button"
            className="bcm-btn-apply"
            onClick={applyMappingAndImport}
            disabled={applying || rawRows.length === 0}
          >
            {applying ? "Importing..." : `Import ${rawRows.length} rows`}
            <ArrowRight size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}
