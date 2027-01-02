import { formatDate } from "../../utils/formatDate";
import { ProductUnitLabel } from "../../components/ProductUnitFields";
import { SaleDocumentSheet } from "../../components/InvoiceThemeSwitch";
import { documentLayout } from "../../components/invoiceLayout";
import { printCleanDocument } from "../../utils/cleanPrint";
import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Mail, MapPin, Pencil, Phone, Printer } from "lucide-react";
import { getProforma, loadProformaSaleSource } from "../../services/proformaService";
import { useAuth } from "../../auth/AuthContext";
import d2wLogo from "../../assets/deals2wheels-logo100.png";
import "./ProformaPage.css";

/* ------------------------------------------------------------------ */
/* 1. Helpers (formats are the original ones)                          */
/* ------------------------------------------------------------------ */
const money = (value) => `₹${Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const date = (value) => formatDate(value);

const displayNumber = (record) => record?.proformaNumber?.startsWith("D2W-") ? record.proformaNumber : `D2W-${String(record?.storeName || "S").trim().charAt(0).toUpperCase()}-${String(record?.id || 0).padStart(5, "0")}`;
const maskPartNo = (value) => {
  const part = String(value ?? "").trim();
  if (!part) return "—";
  if (part.length <= 4) return "*".repeat(part.length);
  return part.slice(0, 2) + "*".repeat(part.length - 4) + part.slice(-2);
};

// GST charged on one line (shown under the GST % in the GST column).
const lineGstAmount = (item) => Number(item.cgstAmount || 0) + Number(item.sgstAmount || 0) + Number(item.igstAmount || 0);

const hasText = (v) => v != null && String(v).trim() !== "" && String(v).trim() !== "-" && String(v).trim() !== "—";
const hasPos = (v) => Number(v || 0) > 0;

// Colour name for the status badge (styles: .doc-badge--* in ProformaPage.css).
const statusTone = (s) => { const v = String(s || "").toUpperCase(); return v.includes("CANCEL") ? "danger" : v.includes("CONVERT") ? "ok" : "neutral"; };

// Column widths (percent). Each array adds up to 100.
// S.No | Part Details | Brand | HSN | Qty | Rate | MRP | [Discount] | GST | Amount
const COLUMN_WIDTHS_WITH_DISCOUNT = [4, 24, 10, 8, 6, 10, 10, 9, 8, 11];
const COLUMN_WIDTHS_NO_DISCOUNT = [4, 29, 11, 9, 7, 11, 11, 8, 10];

// The unit label (e.g. "Piece") is only shown for units other than PCS; the Qty column already carries the unit.

const showUnitLabel = (item) => Boolean(item.stockUnit && item.stockUnit !== "PCS");
const qtyText = (qty, unit) => `${qty} ${unit || "PCS"}`;

/* ------------------------------------------------------------------ */
/* 2. Data for the "Sale" layout (drawn by SaleDocumentSheet)          */
/* ------------------------------------------------------------------ */
const buildProformaSaleDoc = ({ record, items, maskPartNos, showDiscount, showMrp, totalMrp, totalItemDiscount, grandTotal, advanceRows }) => {
  const gstin = String(record.customerGstin || "").trim();
  const gstType = String(record.customerGstRegistrationType || "").trim();
  const hasCustomerGst = Boolean(gstin) && !/^unregistered/i.test(gstin) && !/^unregistered/i.test(gstType);

  return {
    pageSpace: true,
    tableVariant: "proforma", // keeps the proforma's own columns inside the Sale layout
    title: "Proforma Invoice",
    notice: "NOT A TAX INVOICE",
    logo: d2wLogo,
    detailsTitle: "Proforma Details",
    invoiceNumber: displayNumber(record),
    store: {
      name: record.storeName,
      lines: [record.storeAddress || "Address not available", `GSTIN: ${record.storeGstin || "—"}`],
    },
    billTo: {
      name: record.customerLegalName || record.customerName,
      lines: [
        record.customerLegalName && record.customerName && record.customerLegalName.trim().toLowerCase() !== record.customerName.trim().toLowerCase()
          ? `Trade Name: ${record.customerName}`
          : null,
        record.billingAddress,
        record.customerMobile && `Mobile: ${record.customerMobile}`,
        record.customerEmail && `Email: ${record.customerEmail}`,
        hasCustomerGst && `GSTIN: ${gstin}`,
        hasCustomerGst && gstType && `GST Type: ${gstType}`,
        record.placeOfSupply && `Place of Supply: ${record.placeOfSupply}`,
      ].filter(Boolean),
    },
    shipTo: { lines: (record.shippingAddress && (!record.billingAddress || record.shippingAddress.trim().toLowerCase() !== record.billingAddress.trim().toLowerCase())) ? [String(record.shippingAddress)] : [] },
    details: [
      { label: "Proforma No.", value: displayNumber(record) },
      { label: "Proforma Date", value: date(record.invoiceDate) },
      { label: "Status", value: record.status ? String(record.status).replaceAll("_", " ") : "—", tone: statusTone(record.status) },
      { label: "Total Items", value: String(items.length) },
    ],
    showDiscount,
    items: items.map((item, index) => ({
      key: `${item.id || item.inventoryId}-${index}`,
      raw: item,
      name: item.itemName,
      showUnit: showUnitLabel(item),
      partNo: maskPartNos ? maskPartNo(item.partNumber) : (item.partNumber || "—"),
      hsn: item.hsnCode || "—",
      brand: item.brandName,
      qty: qtyText(Number(item.quantity || 0), item.stockUnit),
      rate: item.unitPrice,
      mrp: item.mrp,
      discountAmount: Number(item.discountAmount || 0),
      discountPct: Number(item.discountPercentage || 0),
      gst: lineGstAmount(item),
      gstPct: Number(item.gstPercentage || 0),
      amount: item.lineTotal,
      extras: record.sourceLeadId ? [
        item.description,
        `${item.availabilityStatus?.replaceAll("_", " ") || ""}${item.estimatedAvailabilityDate ? ` · Expected ${date(item.estimatedAvailabilityDate)}` : ""}`.trim(),
      ] : [],
    })),
    payments: [],
    description: "",
    words: "",
    dueDate: "",
    terms: ["This is a proforma invoice and does not create a tax liability or deduct stock."],
    bank: [],
    summary: [
      showMrp && totalMrp > 0 && { label: "Total MRP", value: totalMrp },
      totalItemDiscount > 0 && { label: "Item Discount", value: totalItemDiscount, subtract: true },
      Number(record.billDiscountAmount || 0) > 0 && { label: "Bill Discount", value: record.billDiscountAmount, subtract: true },
      { label: "Taxable Amount", value: record.taxableAmount, strong: true },
      Number(record.cgstAmount || 0) > 0 && { label: "CGST", value: record.cgstAmount },
      Number(record.sgstAmount || 0) > 0 && { label: "SGST", value: record.sgstAmount },
      Number(record.igstAmount || 0) > 0 && { label: "IGST", value: record.igstAmount },
      Number(record.roundOffAmount || 0) !== 0 && { label: "Round Off", value: record.roundOffAmount },
      { label: "Grand Total", value: grandTotal, bar: true },
      ...advanceRows,
    ].filter(Boolean),
    customerSignature: false,
    footerNote: "",
  };
};

/* ------------------------------------------------------------------ */
/* 3. The page                                                         */
/* ------------------------------------------------------------------ */
export default function ProformaViewPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const base = location.pathname.startsWith("/owner/") ? "/owner/sales" : "/store/sales";
  // Store RBAC F2: Edit needs PROFORMA.CREATE; Convert needs PROFORMA.CONVERT, SALES.CREATE and SALES.VIEW.
  const { hasPermission } = useAuth();
  const canEditProforma = hasPermission?.("PROFORMA.CREATE") === true;
  const canConvertProforma = ["PROFORMA.CONVERT", "SALES.CREATE", "SALES.VIEW"].every((code) => hasPermission?.(code) === true);
  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [maskPartNos, setMaskPartNos] = useState(false);

  useEffect(() => {
    getProforma(id).then(setRecord)
      .catch((e) => setError(e?.response?.data?.message || "Proforma Invoice not found."))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <div className="proforma-page"><div className="proforma-empty">Loading invoice…</div></div>;
  if (!record) return <div className="proforma-page"><div className="proforma-empty">{error}</div></div>;

  // The layout of the proforma's own store, whichever store is selected.
  const settings = documentLayout(record.invoiceLayout);
  const { themeKey } = settings;

  const convert = async () => {
    try { navigate(`${base}/new`, { state: { proforma: await loadProformaSaleSource(record) } }); }
    catch (requestError) { alert(requestError?.response?.data?.message || "Unable to open this proforma for conversion."); }
  };
  const items = record.items || [];
  const gstin = String(record.customerGstin || "").trim();
  const gstType = String(record.customerGstRegistrationType || "").trim();
  const hasCustomerGst = Boolean(gstin) && !/^unregistered/i.test(gstin) && !/^unregistered/i.test(gstType);
  const hasBrand = items.some((item) => hasText(item.brandName));
  const hasHsn = items.some((item) => hasText(item.hsnCode));
  const hasPartNo = items.some((item) => hasText(item.partNumber));
  const hasMrp = items.some((item) => hasPos(item.mrp));
  const hasGst = items.some((item) => hasPos(item.gstPercentage) || lineGstAmount(item) > 0);
  const showDiscount = settings.showDiscountCol !== false && items.some((item) => Number(item.discountPercentage || 0) > 0 || Number(item.discountAmount || 0) > 0);
  const showMrp = settings.showMrpCol !== false; // hides the MRP column and the Total MRP line together
  const cols = {
    slNo: settings.showSlNoCol !== false,
    partNo: settings.showPartNoCol !== false && hasPartNo,
    brand: settings.showBrandCol !== false && hasBrand,
    hsn: settings.showHsnCol !== false && hasHsn,
    unit: settings.showUnitCol !== false,
    rate: settings.showRateCol !== false,
    mrp: showMrp && hasMrp,
    discount: showDiscount,
    gst: (settings.showGstRateCol !== false || settings.showTaxAmountCol !== false) && hasGst,
    gstRate: settings.showGstRateCol !== false,
    taxAmount: settings.showTaxAmountCol !== false,
  };
  const baseColWidths = [
    cols.slNo && 4,
    24,
    cols.partNo && 12,
    cols.hsn && 8,
    6,
    cols.rate && 10,
    cols.mrp && 10,
    cols.discount && 9,
    cols.gst && 8,
    11,
  ].filter(Boolean);
  const colWidthSum = baseColWidths.reduce((sum, w) => sum + w, 0) || 100;
  const colWidths = baseColWidths.map((w) => (w / colWidthSum) * 100);

  const totalMrp = items.reduce((sum, item) => sum + Number(item.mrp || 0) * Number(item.quantity || 0), 0);
  const totalItemDiscount = items.reduce((sum, item) => sum + Number(item.discountAmount || 0), 0);
  const grandTotal = Number(record.netPayable || 0);
  // Saved and draft proformas can still be edited or converted.
  const isOpen = record.status === "SAVED" || record.status === "DRAFT";
  const advance = Number(record.advanceAmount || 0);
  const advanceNote = [record.paymentMethod, record.paymentMethod !== "CASH" && record.paymentReference && `Ref ${record.paymentReference}`].filter(Boolean).join(", ");
  // After conversion the balance is on the sale, so it is not shown here.
  const advanceRows = advance > 0 ? [
    { label: advanceNote ? `Advance Paid (${advanceNote})` : "Advance Paid", value: advance },
    isOpen && { label: "Balance Due", value: Number(record.balanceDue || 0), strong: true },
  ].filter(Boolean) : [];

  return <div className="proforma-invoice-page">
    <header className="proforma-view-header">
      <div className="proforma-view-heading">
        <button className="proforma-icon-button" onClick={() => navigate(`${base}/proforma`)}><ArrowLeft size={17}/></button>
        <div><h1>Proforma Invoice</h1><span>{displayNumber(record)}</span></div>
      </div>
      <div className="proforma-view-actions">
        <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, cursor: "pointer" }}>
          <input type="checkbox" checked={maskPartNos} onChange={(event) => setMaskPartNos(event.target.checked)} />
          Mask part numbers
        </label>
        <button className="quiet" onClick={() => printCleanDocument()}><Printer size={15}/> PDF / Print</button>
        {canEditProforma && isOpen && <button className="quiet" onClick={() => navigate(`${base}/proforma/${record.id}/edit`, { state: { proformaRecord: record } })}><Pencil size={15}/> Edit</button>}
        {canConvertProforma && isOpen && <button onClick={convert}>Convert to Sale</button>}
      </div>
    </header>

    {(themeKey === "sale" || themeKey === "landscape" || themeKey === "charcoal") && <SaleDocumentSheet
      className={themeKey === "landscape" ? "proforma-invoice-sheet vy-sheet--landscape" : "proforma-invoice-sheet"}
      settings={settings}
      doc={{
        ...buildProformaSaleDoc({ record, items, maskPartNos, showDiscount, showMrp, totalMrp, totalItemDiscount, grandTotal, advanceRows }),
        landscape: themeKey === "landscape",
        charcoal: themeKey === "charcoal",
      }}
    />}

    {(themeKey === "navy" || themeKey === "soft") && <article className="proforma-invoice-sheet" data-template={themeKey}>
      <table className="proforma-page-container">
        <thead>
          <tr>
            <td>
              <header className="proforma-letterhead">
                <div className="proforma-brand">
                  {settings.showLogo && <img className="proforma-brand-logo" src={d2wLogo} alt="Deals2Wheels"/>}
                  <div className="proforma-entity">
                    <strong>{record.storeName}</strong>
                    <span><MapPin size={12}/>{record.storeAddress || "Address not available"}</span>
                    <span>GSTIN {record.storeGstin || "—"}</span>
                  </div>
                </div>
                <div className="proforma-title-block">
                  <h1 className="proforma-invoice-title">PROFORMA INVOICE</h1>
                  <p className="proforma-not-tax">NOT A TAX INVOICE</p>
                  <div className="proforma-info-line"><span>Proforma No.</span><strong>{displayNumber(record)}</strong></div>
                  <div className="proforma-info-line"><span>Proforma Date</span><strong>{date(record.invoiceDate)}</strong></div>
                </div>
              </header>
            </td>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <section className="proforma-party-grid">
        <div className="proforma-bill-to">
          <small>BILL TO</small>
          <strong>{record.customerLegalName || record.customerName}</strong>
          {record.customerLegalName && record.customerName && record.customerLegalName.trim().toLowerCase() !== record.customerName.trim().toLowerCase() && (
            <span style={{ fontSize: "12px", color: "#64748b", margin: "2px 0 4px", display: "block" }}>
              Trade Name: {record.customerName}
            </span>
          )}
          {record.billingAddress && <span><MapPin size={12}/>{record.billingAddress}</span>}
          {record.customerMobile && <span><Phone size={12}/>{record.customerMobile}</span>}
          {record.customerEmail && <span><Mail size={12}/>{record.customerEmail}</span>}
          {hasCustomerGst && <span>GSTIN {gstin}</span>}
          {hasCustomerGst && gstType && <span>GST Type {gstType}</span>}
          {record.shippingAddress && settings.showShipTo !== false && <span>Shipping Address: {record.shippingAddress}</span>}
          {record.placeOfSupply && <span>Place of Supply: {record.placeOfSupply}</span>}
        </div>
        <div className="proforma-meta">
          <small>PROFORMA DETAILS</small>
          <div className="proforma-info-line"><span>Status</span><strong><span className={`doc-badge doc-badge--${statusTone(record.status)}`}>{record.status ? String(record.status).replaceAll("_", " ") : "—"}</span></strong></div>
          <div className="proforma-info-line"><span>Total Items</span><strong>{items.length}</strong></div>
        </div>
      </section>

      <div className="proforma-items-wrap">
        <table className="proforma-invoice-table">
          <colgroup>{colWidths.map((width, index) => <col key={index} style={{ width: `${width}%` }} />)}</colgroup>
          <thead>
  <tr>
    {cols.slNo && <th className="ctr">Sl No</th>}
    <th>Part Details</th>
    {cols.partNo && <th style={{ whiteSpace: "nowrap" }}>Part No</th>}
    {cols.hsn && <th className="ctr">HSN</th>}
    <th className="ctr">Qty</th>
    {cols.rate && <th className="num">Rate</th>}
    {cols.mrp && <th className="num">MRP</th>}
    {cols.discount && <th className="num">Discount</th>}
    {cols.gst && <th className="num">GST</th>}
    <th className="num">Amount</th>
  </tr>
</thead>
          <tbody>
            {items.map((item, index) => <tr key={`${item.id || item.inventoryId}-${index}`}>
  {cols.slNo && <td className="ctr">{index + 1}</td>}
  <td className="item-description">
    <strong>{item.itemName}</strong>
    {cols.unit && showUnitLabel(item) && <ProductUnitLabel product={item}/>}
    {cols.brand && item.brandName && <small className="proforma-partno">
      <span>Brand: {item.brandName}</span>
    </small>}
    {record.sourceLeadId && <>
      <small>{item.description}</small>
      <small>{item.availabilityStatus?.replaceAll("_", " ")}{item.estimatedAvailabilityDate ? ` · Expected ${date(item.estimatedAvailabilityDate)}` : ""}</small>
    </>}
  </td>
  {cols.partNo && <td className="vy-partno-col" style={{ whiteSpace: "nowrap" }}>{maskPartNos ? maskPartNo(item.partNumber) : (item.partNumber || "—")}</td>}
  {cols.hsn && <td className="ctr">{item.hsnCode || "—"}</td>}
  <td className="ctr">{cols.unit ? qtyText(Number(item.quantity || 0), item.stockUnit) : Number(item.quantity || 0)}</td>
  {cols.rate && <td className="num">{money(item.unitPrice)}</td>}
  {cols.mrp && <td className="num">{money(item.mrp)}</td>}
  {cols.discount && <td className="num"><span>{Number(item.discountPercentage || 0)}%</span><small>{money(item.discountAmount)}</small></td>}
  {cols.gst && <td className="num">
    {cols.gstRate && <span>{Number(item.gstPercentage || 0)}%</span>}
    {cols.taxAmount && <small>{money(lineGstAmount(item))}</small>}
  </td>}
  <td className="num"><strong>{money(item.lineTotal)}</strong></td>
</tr>)}
          </tbody>
        </table>
      </div>

      <section className="proforma-summary-row">
        <div className="proforma-summary-card">
          <h2>BILL SUMMARY</h2>
          {showMrp && totalMrp > 0 && <div><span>Total MRP</span><strong>{money(totalMrp)}</strong></div>}
          {totalItemDiscount > 0 && <div><span>Item Discount</span><strong>- {money(totalItemDiscount)}</strong></div>}
          {Number(record.billDiscountAmount || 0) > 0 && <div><span>Bill Discount</span><strong>- {money(record.billDiscountAmount)}</strong></div>}
          <div><span>Taxable Amount</span><strong>{money(record.taxableAmount)}</strong></div>
          {Number(record.cgstAmount || 0) > 0 && <div><span>CGST</span><strong>{money(record.cgstAmount)}</strong></div>}
          {Number(record.sgstAmount || 0) > 0 && <div><span>SGST</span><strong>{money(record.sgstAmount)}</strong></div>}
          {Number(record.igstAmount || 0) > 0 && <div><span>IGST</span><strong>{money(record.igstAmount)}</strong></div>}
          {Number(record.roundOffAmount || 0) !== 0 && <div><span>Round Off</span><strong>{money(record.roundOffAmount)}</strong></div>}
          <div className="grand-total"><span>GRAND TOTAL</span><strong>{money(grandTotal)}</strong></div>
          {advanceRows.map((row) => <div key={row.label}><span>{row.label}</span><strong>{money(row.value)}</strong></div>)}
        </div>
      </section>

      {settings.showTerms !== false && <footer className="proforma-footer"><strong>Terms</strong><span>This is a proforma invoice and does not create a tax liability or deduct stock.</span></footer>}
            </td>
          </tr>
        </tbody>
        <tfoot className="proforma-page-space" aria-hidden="true"><tr><td /></tr></tfoot>
      </table>
    </article>}
  </div>;
}
