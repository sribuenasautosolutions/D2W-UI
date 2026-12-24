import { formatDate, formatDateTime } from "../../utils/formatDate";
import { ProductUnitLabel } from "../../components/ProductUnitFields";
import { useInvoiceTheme, SaleDocumentSheet } from "../../components/InvoiceThemeSwitch";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Download, Printer } from "lucide-react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import api from "../../services/api";
import { printDisplayedInvoice } from "../utils/printInvoice";
import d2wLogo from "../../assets/deals2wheels-logo100.png";
import "./InvoicePage.css";

/* ------------------------------------------------------------------ */
/* 1. Formatting helpers                                               */
/* ------------------------------------------------------------------ */
const money = (value) => Number(value || 0).toLocaleString("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const date = (value, withTime = false) => (withTime ? formatDateTime(value, "-") : formatDate(value, "-"));

const wordsBelowThousand = (number) => {
  const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  if (!number) return "";
  if (number < 20) return ones[number];
  if (number < 100) return `${tens[Math.floor(number / 10)]} ${ones[number % 10]}`.trim();
  return `${ones[Math.floor(number / 100)]} Hundred ${wordsBelowThousand(number % 100)}`.trim();
};

const amountInWords = (value) => {
  let amount = Math.floor(Number(value || 0));
  if (!amount) return "Indian Rupees Zero Only";
  const groups = [
    [10000000, "Crore"], [100000, "Lakh"], [1000, "Thousand"],
  ];
  const result = [];
  groups.forEach(([unit, label]) => {
    const count = Math.floor(amount / unit);
    if (count) result.push(`${wordsBelowThousand(count)} ${label}`);
    amount %= unit;
  });
  if (amount) result.push(wordsBelowThousand(amount));
  return `Indian Rupees ${result.join(" ")} Only`;
};

const text = (value) => value === null || value === undefined || value === "" ? "-" : value;
const qtyText = (qty, unit) => `${qty} ${unit || "PCS"}`;

const paymentSummary = (payments) => {
  const methods = [...new Set((payments || []).map((payment) => payment.paymentMethod).filter(Boolean))];
  return methods.length ? methods.map((method) => method.replaceAll("_", " ")).join(" + ") : "Not paid";
};

// Reads the currently logged-in user's name, as stored by LoginPage.jsx
// (localStorage.setItem("user", JSON.stringify(loginResponse))).
const loggedInUserName = () => {
  try {
    const raw = localStorage.getItem("user");
    if (!raw) return null;
    const user = JSON.parse(raw);
    return user.name || null;
  } catch {
    return null;
  }
};

// Per-item taxable amount: use the value from the API if present,
// otherwise derive it from rate * qty minus the discount.
const itemTaxable = (item) => {
  if (item.taxableAmount !== undefined && item.taxableAmount !== null) return item.taxableAmount;
  const gross = Number(item.sellingPrice || 0) * Number(item.quantity || 0);
  return gross - Number(item.discountAmount || 0);
};

// The HSN code has shown up under a couple of different field names
// depending on the API response, so check all of them before falling back.
const itemHsn = (item) => item.hsncode ?? item.hsnCode ?? item.hsn_code ?? item.hsn;

// GST charged on one line = line total minus taxable value.
const lineGst = (item) => Number(item.totalPrice || 0) - Number(itemTaxable(item) || 0);

// Colour name for the status badge (styles live in InvoicePage.css: .doc-badge--*).
const statusTone = (status) => {
  const s = String(status || "").toUpperCase();
  if (s.includes("CANCEL") || s.includes("VOID")) return "danger";
  if (s.includes("PENDING") || s.includes("PARTIAL") || s.includes("UNPAID") || s.includes("DUE")) return "warn";
  if (s.includes("PAID") || s.includes("COMPLETE")) return "ok";
  return "neutral";
};

/* ------------------------------------------------------------------ */
/* 2. Small shared components                                          */
/* ------------------------------------------------------------------ */
function InfoLine({ label, value }) {
  return <div className="invoice-info-line"><span>{label}</span><strong>{text(value)}</strong></div>;
}

function StatusLine({ label, value }) {
  const display = value ? String(value).replaceAll("_", " ") : "-";
  return <div className="invoice-info-line"><span>{label}</span><strong><span className={`doc-badge doc-badge--${statusTone(value)}`}>{display}</span></strong></div>;
}

function TotalLine({ label, value, subtract = false, strong = false }) {
  return <div className={`invoice-total-line${strong ? " is-strong" : ""}`}>
    <span>{label}</span><strong>{subtract ? "(-) " : ""}{"\u20B9"} {money(value)}</strong>
  </div>;
}

/* ------------------------------------------------------------------ */
/* 3. Data for the "Sale" layout (drawn by components/SaleDocumentSheet) */
/* ------------------------------------------------------------------ */
const buildInvoiceSaleDoc = ({ invoice, items, payments, collectedBy, totals, hasDiscount }) => {
  const sum = (fn) => items.reduce((total, item) => total + Number(fn(item) || 0), 0);
  const totalDiscount = Number(invoice.itemDiscountAmount || 0) + Number(invoice.billDiscountAmount || 0);
  const isB2B = invoice.saleType === "B2B";
  const billingAddress = invoice.billingAddress || invoice.customerAddress;
  const registration = invoice.customerGstRegistrationType ? String(invoice.customerGstRegistrationType).replaceAll("_", " ") : "-";
  // Bank fields are optional: rename them to match your API, or ignore them.
  const bank = [
    invoice.storeBankName && `Bank Name: ${invoice.storeBankName}`,
    invoice.storeBankAccountNo && `Bank Account No.: ${invoice.storeBankAccountNo}`,
    invoice.storeBankIfsc && `Bank IFSC code: ${invoice.storeBankIfsc}`,
  ].filter(Boolean);

  return {
    title: "Tax Invoice",
    notice: "",
    logo: d2wLogo,
    detailsTitle: "Invoice Details",
    invoiceNumber: invoice.invoiceNumber || "",
    store: {
      name: text(invoice.storeName),
      lines: [
        invoice.storeAddress,
        [invoice.storePhone && `Phone: ${invoice.storePhone}`, invoice.storeEmail && `Email: ${invoice.storeEmail}`].filter(Boolean).join("  |  "),
        `GSTIN: ${text(invoice.storeGstno)}`,
        invoice.storeState && `State: ${invoice.storeState}`,
      ].filter(Boolean),
    },
    billTo: {
      name: text(invoice.customerLegalName || invoice.customerName),
      lines: [
        invoice.customerLegalName && invoice.customerName && invoice.customerLegalName.trim().toLowerCase() !== invoice.customerName.trim().toLowerCase()
          ? `Trade Name: ${text(invoice.customerName)}`
          : null,
        billingAddress && String(billingAddress),
        `Mobile: ${text(invoice.phone)}`,
        ...(isB2B ? [
          `GSTIN: ${text(invoice.customerGstin)}`,
          `Registration: ${registration}`,
          `State / Place of Supply: ${text(invoice.placeOfSupply || invoice.customerState)}`,
        ] : []),
        invoice.customerEmail && `Email: ${invoice.customerEmail}`,
      ].filter(Boolean),
    },
    shipTo: { lines: (invoice.shippingAddress && (!billingAddress || invoice.shippingAddress.trim().toLowerCase() !== billingAddress.trim().toLowerCase())) ? [String(invoice.shippingAddress)] : [] },
    details: [
      { label: "Invoice No.", value: text(invoice.invoiceNumber) },
      { label: "Invoice Date", value: date(invoice.orderDate) },
      { label: "Order No.", value: `#${invoice.orderId}` },
      { label: "Order Date", value: date(invoice.orderDate, true) },
      invoice.dueDate && { label: "Due Date", value: date(invoice.dueDate) },
      { label: "Payment", value: paymentSummary(payments) },
      { label: "Status", value: invoice.orderStatus ? String(invoice.orderStatus).replaceAll("_", " ") : "-", tone: statusTone(invoice.orderStatus) },
      { label: "Collected By", value: text(collectedBy) },
    ].filter(Boolean),
    showDiscount: hasDiscount,
    items: items.map((item, index) => ({
      key: `${item.batchId || "item"}-${index}`,
      raw: item,
      name: text(item.itemName || item.productName),
      showUnit: Boolean(item.stockUnit && item.stockUnit !== "PCS"),
      partNo: item.partNumber,
      hsn: itemHsn(item),
      brand: item.brandName,
      qty: qtyText(text(item.quantity), item.stockUnit),
      mrp: item.mrp ?? item.sellingPrice,
      rate: item.sellingPrice,
      discountAmount: Number(item.discountAmount || 0),
      discountPct: Number(item.discountPercentage || 0),
      taxable: itemTaxable(item),
      gst: lineGst(item),
      gstPct: Number(item.gstPercentage || 0),
      amount: item.totalPrice,
    })),
    totals: { qty: totals.qty, discount: totals.discount, taxable: totals.taxable, gst: sum(lineGst), amount: totals.amount },
    payments: payments.map((payment, index) => ({
      key: payment.id || index,
      label: `${date(payment.paymentDate)} - ${String(text(payment.paymentMethod)).replaceAll("_", " ")}`,
      amount: payment.amount,
      ref: payment.transactionNumber,
    })),
    description: invoice.notes || invoice.description || "",
    words: amountInWords(invoice.totalAmount),
    dueDate: invoice.dueDate ? date(invoice.dueDate) : "",
    terms: [
      "Returns and exchanges are subject to store approval.",
      "Warranty is subject to the manufacturer or brand policy.",
      "Disputes are subject to the store's local jurisdiction.",
    ],
    bank,
    summary: [
      { label: "Gross Amount", value: invoice.grossAmount },
      Number(invoice.itemDiscountAmount) > 0 && { label: "Item Discount", value: invoice.itemDiscountAmount, subtract: true },
      Number(invoice.billDiscountAmount) > 0 && { label: `Bill Discount (${Number(invoice.billDiscountPercentage || 0)}%)`, value: invoice.billDiscountAmount, subtract: true },
      { label: "Taxable Amount", value: invoice.taxableAmount, strong: true },
      Number(invoice.cgstAmount) > 0 && { label: "CGST", value: invoice.cgstAmount },
      Number(invoice.sgstAmount) > 0 && { label: "SGST", value: invoice.sgstAmount },
      Number(invoice.igstAmount) > 0 && { label: "IGST", value: invoice.igstAmount },
      { label: "Round Off", value: invoice.roundOffAmount },
      { label: "Grand Total", value: invoice.totalAmount, bar: true },
      { label: "Paid Amount", value: invoice.paidAmount },
      { label: "Balance Due", value: invoice.balanceAmount, strong: true },
      Number(invoice.refundDue) > 0 && { label: "Refund Due", value: invoice.refundDue, strong: true },
      totalDiscount > 0 && { label: "You Saved", value: totalDiscount },
    ].filter(Boolean),
    customerSignature: true,
    footerNote: "This is a computer-generated invoice.",
  };
};

/* ------------------------------------------------------------------ */
/* 4. Table column widths (percent). Each array adds up to 100.        */
/* ------------------------------------------------------------------ */
// HSN is folded into the Item Description cell rather than given its own column.
const COLUMN_WIDTHS_WITH_DISCOUNT = [4, 23, 13, 5, 8, 8, 10, 8, 9, 12];
const COLUMN_WIDTHS_NO_DISCOUNT = [5, 30, 11, 6, 10, 10, 10, 8, 10];

/* ------------------------------------------------------------------ */
/* 5. The page                                                         */
/* ------------------------------------------------------------------ */
export default function InvoicePage({ orderIdOverride, embedded = false }) {
  const { orderId: routeOrderId } = useParams();
  const orderId = orderIdOverride || routeOrderId;
  const navigate = useNavigate();
  const location = useLocation();
  const { themeKey } = useInvoiceTheme();
  const printedOrder = useRef(null);
  const invoiceSheet = useRef(null);
  const printInProgress = useRef(false);
  const [invoice, setInvoice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pdfError, setPdfError] = useState("");
  const [pdfLoading, setPdfLoading] = useState(false);
  const downloadedOrder = useRef(null);
  const invoiceRequest = useRef(0);
  const currentOrder = useRef(orderId);

  const loadInvoice = useCallback(async () => {
    const version = ++invoiceRequest.current;
    setLoading(true);
    setInvoice(null);
    setError("");
    try {
      if (!orderId) throw new Error("Invoice identifier is missing.");
      const response = await api.get(`/orders/${orderId}`, { timeout: 20000 });
      if (invoiceRequest.current === version) {
        if (response.data.orderStatus === "DRAFT") {
          navigate((location.pathname.startsWith("/owner") ? "/owner" : "/store") + "/sales/edit/" + orderId, { replace: true });
          return;
        }
        setInvoice(response.data);
      }
    } catch (requestError) {
      if (invoiceRequest.current === version) setError(requestError.response?.data?.message || requestError.message || "Unable to load this invoice.");
    } finally {
      if (invoiceRequest.current === version) setLoading(false);
    }
  }, [orderId, navigate, location.pathname]);

  useEffect(() => {
    loadInvoice();
    setPdfError(""); setPdfLoading(false);
    return () => { invoiceRequest.current += 1; };
  }, [loadInvoice]);
  useEffect(() => {
    currentOrder.current = orderId;
    return () => { currentOrder.current = null; };
  }, [orderId]);

  const [includeDuplicate, setIncludeDuplicate] = useState(false);

  const handlePrint = useCallback(async () => {
    if (!invoiceSheet.current || printInProgress.current) return;
    printInProgress.current = true;
    setPdfLoading(true);
    setPdfError("");
    const copies = includeDuplicate
      ? ["Original for recipient", "Duplicate copy"]
      : ["Original for recipient"];
    try { await printDisplayedInvoice(invoiceSheet.current, copies); }
    catch (error) { setPdfError(error.message || "Unable to print invoice. Please retry."); }
    finally {
      printInProgress.current = false;
      setPdfLoading(false);
    }
  }, [includeDuplicate]);

  useEffect(() => {
    if (!location.state?.autoPrint || loading || error || !invoice
        || String(invoice.orderId) !== String(orderId)
        || printedOrder.current === orderId) return;
    // Run after the invoice has rendered. Cleanup also avoids duplicate
    // dialogs during React StrictMode's effect setup/cleanup cycle.
    const timer = window.setTimeout(() => {
      printedOrder.current = orderId;
      navigate(location.pathname, {
        replace: true,
        state: { ...location.state, autoPrint: false },
      });
      handlePrint();
    }, 100);
    return () => window.clearTimeout(timer);
  }, [invoice, loading, error, orderId, location.pathname, location.state, navigate, handlePrint]);

  const items = useMemo(() => invoice?.items || [], [invoice]);
  const payments = useMemo(() => invoice?.payments || [], [invoice]);
  const collectedBy = useMemo(() => invoice?.collectedByName || loggedInUserName(), [invoice]);

  // Only show the Discount column if at least one line item actually has a discount.
  const hasDiscount = useMemo(
    () => items.some((item) => Number(item.discountAmount || 0) > 0),
    [items]
  );
  const colWidths = hasDiscount ? COLUMN_WIDTHS_WITH_DISCOUNT : COLUMN_WIDTHS_NO_DISCOUNT;
  const columnCount = colWidths.length;

  // Totals row under the items table.
  const totals = useMemo(() => {
    const units = new Set(items.map((item) => item.stockUnit || "PCS"));
    const sum = (fn) => items.reduce((total, item) => total + Number(fn(item) || 0), 0);
    return {
      qty: units.size === 1 ? qtyText(sum((item) => item.quantity), [...units][0]) : "",
      discount: sum((item) => item.discountAmount),
      taxable: sum(itemTaxable),
      amount: sum((item) => item.totalPrice),
    };
  }, [items]);

  const handleSavePdf = useCallback(async () => {
    if (!orderId || printInProgress.current) return;
    printInProgress.current = true;
    setPdfLoading(true);
    setPdfError("");
    try {
      const response = await api.get(`/orders/${orderId}/pdf`, {
        params: { duplicate: includeDuplicate },
        responseType: "blob",
        timeout: 20000,
      });
      const blobUrl = window.URL.createObjectURL(new Blob([response.data], { type: "application/pdf" }));
      const link = document.createElement("a");
      link.href = blobUrl;
      const safeName = String(invoice?.invoiceNumber || `INV-${orderId}`).replace(/[^A-Za-z0-9._-]/g, "_");
      link.download = `${safeName}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(blobUrl);
    } catch (error) {
      setPdfError(error.response?.data?.message || error.message || "Unable to download PDF. Please retry.");
    } finally {
      printInProgress.current = false;
      setPdfLoading(false);
    }
  }, [orderId, includeDuplicate, invoice?.invoiceNumber]);

  useEffect(() => {
    if (loading || !invoice || new URLSearchParams(location.search).get("download") !== "1"
        || downloadedOrder.current === orderId) return;
    const timer = window.setTimeout(() => {
      downloadedOrder.current = orderId;
      handleSavePdf();
      navigate(location.pathname, { replace: true });
    }, 100);
    return () => window.clearTimeout(timer);
  }, [loading, invoice, orderId, location.search, location.pathname, navigate, handleSavePdf]);

  if (loading) return <div className="invoice-state">Loading invoice...</div>;
  if (error || !invoice) return <div className="invoice-state invoice-state--error"><div>{error || "Invoice not found."}<br /><button className="invoice-button" onClick={loadInvoice}>Retry</button></div></div>;

  return <main className="invoice-page">
    <nav className="invoice-toolbar" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
      {!embedded ? (
        <button className="invoice-button invoice-button--quiet" onClick={() => navigate(-1)}>
          <ArrowLeft size={16} /> Back
        </button>
      ) : <div />}
      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
        <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", cursor: "pointer", userSelect: "none" }}>
          <input
            type="checkbox"
            checked={includeDuplicate}
            disabled={pdfLoading}
            onChange={(e) => setIncludeDuplicate(e.target.checked)}
          />
          Include duplicate copy
        </label>
        <button className="invoice-button invoice-button--quiet" disabled={pdfLoading} onClick={handlePrint}>
          <Printer size={16} /> {pdfLoading ? "Preparing…" : "Print"}
        </button>
        <button className="invoice-button invoice-button--quiet" disabled={pdfLoading} onClick={handleSavePdf}>
          <Download size={16} /> {pdfLoading ? "Preparing PDF…" : "Save PDF"}
        </button>
      </div>
    </nav>

    {pdfError && <div className="invoice-pdf-error" role="alert">{pdfError}</div>}

    {(themeKey === "sale" || themeKey === "landscape" || themeKey === "charcoal") && <SaleDocumentSheet
      className={themeKey === "landscape" ? "invoice-sheet vy-sheet--landscape" : "invoice-sheet"}
      id="invoice-export-sheet"
      sheetRef={invoiceSheet}
      doc={{
        ...buildInvoiceSaleDoc({ invoice, items, payments, collectedBy, totals, hasDiscount }),
        landscape: themeKey === "landscape",
        charcoal: themeKey === "charcoal"
      }}
    />}
    {false && <SaleDocumentSheet
      className="invoice-sheet"
      id="invoice-export-sheet"
      sheetRef={invoiceSheet}
      doc={buildInvoiceSaleDoc({ invoice, items, payments, collectedBy, totals, hasDiscount })}
    />}

    {(themeKey === "navy" || themeKey === "soft") && <article className="invoice-sheet" id="invoice-export-sheet" ref={invoiceSheet} data-template={themeKey}>
      <table className="invoice-page-container">
        <thead>
          <tr>
            <td>
              <header className="invoice-header">
                <div className="invoice-store-copy">
                  <h1>{text(invoice.storeName)}</h1>
                  {invoice.storeAddress && <p>{text(invoice.storeAddress)}</p>}
                  <p>{invoice.storePhone && `Phone: ${invoice.storePhone}`}{invoice.storePhone && invoice.storeEmail && "  |  "}{invoice.storeEmail && `Email: ${invoice.storeEmail}`}</p>
                  <p className="invoice-gstin"><span>GSTIN:</span> {text(invoice.storeGstno)}</p>
                  {invoice.storeState && <p><span>State:</span> {text(invoice.storeState)}</p>}
                </div>
                <img className="invoice-brand-logo" src={d2wLogo} alt="Deals2Wheels" />
              </header>
              </td></tr></thead><tbody><tr><td>
              <div className="invoice-titlebox">
                <h2 className="invoice-title">TAX INVOICE</h2>
              </div>
              <section className={`invoice-party-grid ${Boolean(invoice.shippingAddress && String(invoice.shippingAddress).trim() && String(invoice.shippingAddress).trim().toLowerCase() !== String(invoice.billingAddress || invoice.customerAddress || "").trim().toLowerCase()) ? "invoice-party-grid--three" : "invoice-party-grid--two"}`}>
        <div className="invoice-party">
          <h3>BILL TO</h3>
          <strong className="invoice-customer-name">{text(invoice.customerLegalName || invoice.customerName)}</strong>
          {invoice.customerLegalName && invoice.customerName && invoice.customerLegalName.trim().toLowerCase() !== invoice.customerName.trim().toLowerCase() && (
            <p className="invoice-customer-trade-name" style={{ fontSize: "12px", color: "#64748b", margin: "2px 0 4px" }}>
              Trade Name: {text(invoice.customerName)}
            </p>
          )}
          <p>Mobile: {text(invoice.phone)}</p>
          {invoice.saleType === "B2B" && <>
            <p>GSTIN: {text(invoice.customerGstin)}</p>
            <p>Registration: {text(invoice.customerGstRegistrationType)?.replaceAll?.("_", " ")}</p>
            <p>State / Place of Supply: {text(invoice.placeOfSupply || invoice.customerState)}</p>
            <p>Billing Address: {text(invoice.billingAddress || invoice.customerAddress)}</p>
            {invoice.customerEmail && <p>Email: {invoice.customerEmail}</p>}
          </>}
        </div>
        <div className="invoice-meta">
          <h3>INVOICE DETAILS</h3>
          <InfoLine label="Invoice No." value={invoice.invoiceNumber} />
          <InfoLine label="Invoice Date" value={date(invoice.orderDate)} />
          <InfoLine label="Order No." value={`#${invoice.orderId}`} />
          <InfoLine label="Payment" value={paymentSummary(payments)} />
          <StatusLine label="Status" value={invoice.orderStatus} />
          <InfoLine label="Collected By" value={collectedBy} />
        </div>
      </section>

      <section className="invoice-items-wrap">
        <table className="invoice-items">
          <colgroup>
            {colWidths.map((width, index) => <col key={index} style={{ width: `${width}%` }} />)}
          </colgroup>
          <thead>
            <tr>
              <th>Sl No</th>
              <th>Item Description</th>
              <th>Brand</th>
              <th className="invoice-num">Qty</th>
              <th className="invoice-num">MRP</th>
              <th className="invoice-num">Rate</th>
              {hasDiscount && <th className="invoice-num">Discount</th>}
              <th className="invoice-num">Taxable</th>
              <th className="invoice-num">GST %</th>
              <th className="invoice-num">Amount</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, index) => <tr key={`${item.batchId || "item"}-${index}`}>
              <td>{index + 1}</td>
              <td>
                <strong>{text(item.itemName || item.productName)}</strong>
                {item.stockUnit && item.stockUnit !== "PCS" && <ProductUnitLabel product={item} />}
                <small className="invoice-partno"><span>Part No: {text(item.partNumber)}</span><span>HSN: {text(itemHsn(item))}</span></small>
              </td>
              <td>{text(item.brandName)}</td>
              <td className="invoice-num">{qtyText(text(item.quantity), item.stockUnit)}</td>
              <td className="invoice-num">{money(item.mrp ?? item.sellingPrice)}</td>
              <td className="invoice-num">{money(item.sellingPrice)}</td>
              {hasDiscount && (
                <td className="invoice-num">{Number(item.discountAmount || 0) > 0
                  ? <><span>{money(item.discountAmount)}</span><small className="invoice-sub">({Number(item.discountPercentage || 0)}%)</small></>
                  : "-"}</td>
              )}
              <td className="invoice-num">{money(itemTaxable(item))}</td>
              <td className="invoice-num">{Number(item.gstPercentage || 0)}%</td>
              <td className="invoice-num"><strong>{money(item.totalPrice)}</strong></td>
            </tr>)}
            {!items.length && <tr><td colSpan={columnCount} className="invoice-empty">No invoice items found.</td></tr>}
          </tbody>
          {items.length > 0 && <tfoot>
            <tr>
              <td></td><td>Total</td><td></td>
              <td className="invoice-num">{totals.qty}</td><td></td><td></td>
              {hasDiscount && <td className="invoice-num">{money(totals.discount)}</td>}
              <td className="invoice-num">{money(totals.taxable)}</td><td></td>
              <td className="invoice-num">{money(totals.amount)}</td>
            </tr>
          </tfoot>}
        </table>
        <div className="invoice-items-count">Total Items: {items.length}</div>
      </section>

      <section className="invoice-summary-grid">
        <div className="invoice-lower-left">
          {payments.length > 0 && <div className="invoice-payment-block">
            <h3>PAYMENT DETAILS</h3>
            {payments.map((payment, index) => <div className="invoice-payment-row" key={payment.id || index}>
              <span>{date(payment.paymentDate)} - {text(payment.paymentMethod)?.replaceAll?.("_", " ") || "-"}</span>
              <strong>{"\u20B9"} {money(payment.amount)}</strong>
              {payment.transactionNumber && <small>{payment.transactionNumber}</small>}
            </div>)}
          </div>}
          <div className="invoice-words"><h3>AMOUNT IN WORDS</h3><p>{amountInWords(invoice.totalAmount)}</p></div>
          <div className="invoice-terms"><h3>TERMS &amp; CONDITIONS</h3><ol><li>Returns and exchanges are subject to store approval.</li><li>Warranty is subject to the manufacturer or brand policy.</li><li>Disputes are subject to the store's local jurisdiction.</li></ol></div>
        </div>
        <div className="invoice-totals">
          <h3>BILL SUMMARY</h3>
          <TotalLine label="Gross Amount" value={invoice.grossAmount} />
          {Number(invoice.itemDiscountAmount) > 0 && <TotalLine label="Item Discount" value={invoice.itemDiscountAmount} subtract />}
          {Number(invoice.billDiscountAmount) > 0 && <TotalLine label={`Bill Discount (${Number(invoice.billDiscountPercentage || 0)}%)`} value={invoice.billDiscountAmount} subtract />}
          <TotalLine label="Taxable Amount" value={invoice.taxableAmount} strong />
          {Number(invoice.cgstAmount) > 0 && <TotalLine label="CGST" value={invoice.cgstAmount} />}
          {Number(invoice.sgstAmount) > 0 && <TotalLine label="SGST" value={invoice.sgstAmount} />}
          {Number(invoice.igstAmount) > 0 && <TotalLine label="IGST" value={invoice.igstAmount} />}
          <TotalLine label="Round Off" value={invoice.roundOffAmount} />
          <div className="invoice-grand-total"><span>GRAND TOTAL</span><strong>{"\u20B9"} {money(invoice.totalAmount)}</strong></div>
          <TotalLine label="Paid Amount" value={invoice.paidAmount} />
          <TotalLine label="Balance Due" value={invoice.balanceAmount} strong />
          {Number(invoice.refundDue) > 0 && <TotalLine label="Refund Due" value={invoice.refundDue} strong />}
        </div>
      </section>

      <footer className="invoice-footer">
        <div><span>Customer Signature</span></div>
        <div><span>Authorized Signatory</span></div>
      </footer>
      <p className="invoice-generated">This is a computer-generated invoice.</p>
            </td>
          </tr>
        </tbody>
      </table>
    </article>}
  </main>;
}
