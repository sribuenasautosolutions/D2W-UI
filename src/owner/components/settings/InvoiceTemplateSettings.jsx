import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, Lock, RotateCcw, Save, TriangleAlert } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { INVOICE_THEMES, invoiceTextSizeClass, usePrintSettings, SaleDocumentSheet } from "../../../components/InvoiceThemeSwitch";
import InvoiceItemsTable from "../../../components/InvoiceItemsTable";
import { DEFAULT_LAYOUT } from "../../../components/invoiceLayout";
import { invoiceStoreBlock } from "../../../components/invoiceCompanyDetails";
import { MANDATORY_INVOICE_COLUMNS, OPTIONAL_INVOICE_COLUMNS, isBorderedTheme, visibleInvoiceColumns } from "../../../components/invoiceColumns";
import Button from "../../../components/ui/Button";
import PageHeader from "../../../components/ui/PageHeader";
import { useAuth } from "../../../auth/AuthContext";
import { fitItemsTable } from "../../../pos/utils/invoicePages";
import d2wLogo from "../../../assets/deals2wheels-logo100.png";
import "../../../pos/pages/InvoicePage.css";
import CompanyDetailsSection, { useStoreCompanyDetails } from "./CompanyDetailsSection";
import useStoreInvoiceLayout from "./useStoreInvoiceLayout";
import "./InvoiceTemplateSettings.css";

// Text and header colour of each theme card. The colours are the ones the invoice itself uses.
const THEME_CARDS = {
  sale: { name: "Modern Violet", hint: "Default layout", bar: "#5c6bc0" },
  navy: { name: "Navy", hint: "Bordered boxes, navy headings", bar: "#1e3a5f" },
  soft: { name: "Soft", hint: "Bordered boxes, grey headings", bar: "#4a4a4a" },
  charcoal: { name: "Charcoal", hint: "Modern layout in grey", bar: "#374151" },
  landscape: { name: "Landscape", hint: "Modern layout on a wide page", bar: "#5c6bc0" },
};

const ACCENT_THEMES = ["sale", "landscape"]; // the other themes have fixed colours
const ACCENT_COLORS = [
  { label: "Violet (default)", value: "" },
  { label: "Royal blue", value: "#2563eb" },
  { label: "Deep navy", value: "#1e3a5f" },
  { label: "Emerald", value: "#047857" },
  { label: "Slate", value: "#334155" },
  { label: "Crimson", value: "#b91c1c" },
];

const PAGE_CHOICES = [
  { field: "paperSize", label: "Paper size", options: [["A4", "A4"], ["A5", "A5"]] },
  { field: "orientation", label: "Orientation", options: [["portrait", "Portrait"], ["landscape", "Landscape"]] },
  { field: "textSize", label: "Text size", options: [["small", "Small"], ["medium", "Medium"], ["large", "Large"]] },
];

const SECTIONS = [
  ["showLogo", "Logo"],
  ["showShipTo", "Shipping address"],
  ["showPayments", "Payment details"],
  ["showAmountInWords", "Amount in words"],
  ["showTerms", "Terms and conditions"],
  ["showCustomerSignature", "Customer signature"],
];

/* ------------------------------------------------------------------ */
/* Sample invoice for the preview                                      */
/* ------------------------------------------------------------------ */
const SAMPLE = {
  title: "Tax Invoice",
  logo: d2wLogo,
  detailsTitle: "Invoice Details",
  billTo: { name: "Sample Customer", lines: ["45 Market Street, Hyderabad", "Mobile: 91111 11111"] },
  shipTo: { lines: ["99 Auto Nagar, Warangal"] },
  details: [
    { label: "Invoice No.", value: "INV-000001" },
    { label: "Invoice Date", value: "16 Nov 2026" },
    { label: "Order No.", value: "#1" },
    { label: "Payment", value: "UPI" },
  ],
  showDiscount: true,
  items: [
    { key: 1, name: "Brake pad set", partNo: "PN-00124", brand: "Brand A", hsn: "87083000", batchNo: "ST001-B000000101", qty: "2 PCS", qtyOnly: "2", mrp: 560, rate: 450, discountAmount: 90, discountPct: 10, taxable: 810, gst: 145.8, gstPct: 18, amount: 955.8 },
    { key: 2, name: "Clutch plate", partNo: "PN-00582", brand: "Brand B", hsn: "87089300", batchNo: "ST001-B000000102", qty: "1 PCS", qtyOnly: "1", mrp: 1250, rate: 1000, discountAmount: 100, discountPct: 10, taxable: 900, gst: 162, gstPct: 18, amount: 1062 },
    { key: 3, name: "Oil filter", partNo: "PN-00791", brand: "Brand A", hsn: "84212300", batchNo: "ST001-B000000103", qty: "3 PCS", qtyOnly: "3", mrp: 250, rate: 200, discountAmount: 30, discountPct: 5, taxable: 570, gst: 102.6, gstPct: 18, amount: 672.6 },
  ],
  totals: { qty: "6 PCS", qtyOnly: "6", discount: 220, taxable: 2280, gst: 410.4, amount: 2690.4 },
  payments: [{ key: 1, label: "16 Nov 2026 - UPI", amount: 2000 }],
  words: "Indian Rupees Two Thousand Six Hundred Ninety Only",
  terms: ["Returns and exchanges are subject to store approval.", "Warranty is subject to the manufacturer or brand policy.", "Disputes are subject to the store's local jurisdiction."],
  summary: [
    { label: "Gross Amount", value: 2500 },
    { label: "Item Discount", value: 220, subtract: true },
    { label: "Taxable Amount", value: 2280, strong: true },
    { label: "CGST", value: 205.2 },
    { label: "SGST", value: 205.2 },
    { label: "Round Off", value: -0.4 },
    { label: "Grand Total", value: 2690, bar: true },
    { label: "Paid Amount", value: 2000 },
    { label: "Balance Due", value: 690, strong: true },
  ],
  customerSignature: true,
};

const SAMPLE_STORE = {
  storeName: "Sample Store", storeAddress: "12 Main Road, Hyderabad", storePhone: "90000 00000", storeEmail: "store@example.com",
  storeGstno: "36AAAAA0000A1Z5", storeState: "Telangana", storePincode: "500001",
};

const money = (value) => Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// The Navy and Soft invoice (same markup as InvoicePage.jsx) filled with the sample.
function BorderedPreview({ settings, store, className }) {
  const showShipTo = settings.showShipTo !== false;
  return <article className={`${className}${invoiceTextSizeClass(settings)}`} data-template={settings.themeKey}>
    <header className="invoice-header">
      <div className="invoice-store-copy">
        {!store.hideName && <h1>{store.name}</h1>}
        {store.lines.map((line) => <p key={line}>{line}</p>)}
      </div>
      {settings.showLogo !== false && <img className="invoice-brand-logo" src={d2wLogo} alt="Deals2Wheels" />}
    </header>
    <div className="invoice-titlebox"><h2 className="invoice-title">TAX INVOICE</h2></div>
    <section className={`invoice-party-grid ${showShipTo ? "invoice-party-grid--three" : "invoice-party-grid--two"}`}>
      <div className="invoice-party">
        <h3>BILL TO</h3>
        <strong className="invoice-customer-name">{SAMPLE.billTo.name}</strong>
        {SAMPLE.billTo.lines.map((line) => <p key={line}>{line}</p>)}
      </div>
      {showShipTo && <div className="invoice-party"><h3>SHIP TO</h3><p>{SAMPLE.shipTo.lines[0]}</p></div>}
      <div className="invoice-meta">
        <h3>INVOICE DETAILS</h3>
        {SAMPLE.details.map((row) => <div className="invoice-info-line" key={row.label}><span>{row.label}</span><strong>{row.value}</strong></div>)}
      </div>
    </section>
    <section className="invoice-items-wrap">
      <InvoiceItemsTable bordered items={SAMPLE.items} totals={SAMPLE.totals} hasDiscount={SAMPLE.showDiscount} settings={settings} />
    </section>
    <section className="invoice-summary-grid">
      <div className="invoice-lower-left">
        {settings.showPayments !== false && <div className="invoice-payment-block">
          <h3>PAYMENT DETAILS</h3>
          {SAMPLE.payments.map((payment) => <div className="invoice-payment-row" key={payment.key}><span>{payment.label}</span><strong>₹ {money(payment.amount)}</strong></div>)}
        </div>}
        {settings.showAmountInWords !== false && <div className="invoice-words"><h3>AMOUNT IN WORDS</h3><p>{SAMPLE.words}</p></div>}
        {settings.showTerms !== false && <div className="invoice-terms"><h3>TERMS &amp; CONDITIONS</h3><ol>{SAMPLE.terms.map((term) => <li key={term}>{term}</li>)}</ol></div>}
      </div>
      <div className="invoice-totals">
        <h3>BILL SUMMARY</h3>
        {SAMPLE.summary.map((row) => row.bar
          ? <div className="invoice-grand-total" key={row.label}><span>GRAND TOTAL</span><strong>₹ {money(row.value)}</strong></div>
          : <div className={`invoice-total-line${row.strong ? " is-strong" : ""}`} key={row.label}><span>{row.label}</span><strong>{row.subtract ? "(-) " : ""}₹ {money(row.value)}</strong></div>)}
      </div>
    </section>
    <footer className="invoice-footer">
      <div style={settings.showCustomerSignature === false ? { visibility: "hidden" } : undefined}><span>Customer Signature</span></div>
      <div><span>Authorized Signatory</span></div>
    </footer>
  </article>;
}

// A5 is the A4 page at 70%, as in Print and Save PDF.
const paperScale = (settings) => (settings.paperSize === "A5" ? 148 / 210 : 1);

/* ------------------------------------------------------------------ */
/* Small print warning                                                 */
/* ------------------------------------------------------------------ */
// Text size "Small" on A4 (--doc-scale 0.9 in InvoiceThemeSwitch.css). Anything smaller gets the warning.
const SMALLEST_EASY_SIZE = 0.9;

// A large bill. The invoice reduces its item text until amounts like these fit.
const LARGE_BILL = {
  items: [{ key: 1, name: "Part", partNo: "PN-00124", brand: "Brand", hsn: "87083000", batchNo: "ST001-B000000101", qty: "7 PCS", qtyOnly: "7", mrp: 128395.15, rate: 98765.5, discountAmount: 69135.85, discountPct: 10, taxable: 622222.65, gst: 174222.34, gstPct: 28, amount: 796444.99 }],
  totals: { qty: "42 PCS", qtyOnly: "42", discount: 414815.1, taxable: 3733335.9, gst: 600000, amount: 4333335.9 },
};

// Fits a hidden copy of the item table with the same code as Print and Save PDF, so the warning always matches them.
// It only measures. It never changes a setting or the invoice.
function SmallPrintWarning({ settings }) {
  const sheet = useRef(null);
  const [isSmall, setIsSmall] = useState(false);
  const bordered = isBorderedTheme(settings.themeKey);

  useLayoutEffect(() => {
    const table = sheet.current.querySelector("table");
    table.style.removeProperty("--doc-scale");
    fitItemsTable(sheet.current);
    const size = Number(getComputedStyle(table).getPropertyValue("--doc-scale")) || 1;
    setIsSmall(size * paperScale(settings) < SMALLEST_EASY_SIZE - 0.001);
  }, [settings]);

  return <>
    <div className="inv-set__warning" role="status">
      {isSmall && <div>
        <TriangleAlert size={20} aria-hidden="true" />
        <p><b>Small print warning</b>Text may print very small with these settings. Use A4 Landscape or hide some columns for easier reading.</p>
      </div>}
    </div>
    <div className="inv-set__measure" aria-hidden="true">
      <article ref={sheet} className={`invoice-sheet${bordered ? "" : " vy-sheet"}${invoiceTextSizeClass(settings)}`} style={{ width: settings.orientation === "landscape" ? "277mm" : "190mm" }}>
        <InvoiceItemsTable bordered={bordered} items={LARGE_BILL.items} totals={LARGE_BILL.totals} hasDiscount settings={settings} />
      </article>
    </div>
  </>;
}

// The page is drawn at A4 size and reduced to fit.
function InvoicePreview({ settings, store }) {
  const box = useRef(null);
  const [width, setWidth] = useState(0);
  const isLandscape = settings.orientation === "landscape";

  useEffect(() => {
    const observer = new ResizeObserver(([{ contentRect }]) => { if (contentRect.width) setWidth(contentRect.width); });
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  const pageWidth = isLandscape ? 1123 : 794;
  const zoom = Math.min(1, width / pageWidth) * paperScale(settings);
  const className = isLandscape ? "invoice-sheet vy-sheet--landscape" : "invoice-sheet";

  return <div className="inv-set__preview" ref={box}>
    {width > 0 && <div style={{ width: pageWidth, zoom }} aria-hidden="true">
      {isBorderedTheme(settings.themeKey)
        ? <BorderedPreview settings={settings} store={store} className={className} />
        : <SaleDocumentSheet settings={settings} className={className} doc={{ ...SAMPLE, store, landscape: isLandscape, charcoal: settings.themeKey === "charcoal" }} />}
    </div>}
  </div>;
}

/* ------------------------------------------------------------------ */
/* The page                                                            */
/* ------------------------------------------------------------------ */
export default function InvoiceTemplateSettings() {
  const { updateSettings: updateBrowserSettings } = usePrintSettings();
  const { activeStoreId, accessibleStores } = useAuth();
  const [docType, setDocType] = useState("invoice"); // "invoice" | "proforma" (saved separately per store)
  const isProformaTab = docType === "proforma";
  const docLabel = isProformaTab ? "Proforma invoice" : "Sales invoice";
  const store = useStoreInvoiceLayout(activeStoreId, docType);
  const settings = store.layout;
  const updateSettings = store.change;
  const locked = !store.canEdit;
  const company = useStoreCompanyDetails(activeStoreId);
  const storeName = accessibleStores.find((s) => Number(s.id) === activeStoreId)?.storeName || "this store";
  const navigate = useNavigate();
  const location = useLocation();
  const fromInvoice = location.state?.fromInvoice === true;
  const salesPath = location.pathname.startsWith("/owner") ? "/owner/sales" : "/store/sales";

  const selectTheme = (themeKey) => {
    if (themeKey === settings.themeKey) return;
    // Landscape opens on a wide page, and leaving it goes back to portrait. Other themes keep the orientation.
    const orientation = themeKey === "landscape" ? "landscape" : settings.themeKey === "landscape" ? "portrait" : settings.orientation;
    updateSettings({ themeKey, orientation });
  };

  const handleSave = async () => {
    // Only Sales Invoice updates the browser fallback used by vendor bills.
    if ((await store.save()) && !isProformaTab) updateBrowserSettings(settings);
  };

  let notice = "";
  if (activeStoreId == null) notice = `Choose a store at the top of the page to change its ${docLabel.toLowerCase()} settings.`;
  else if (store.loading) notice = "Loading…";
  else if (store.readOnly) notice = `Only a manager can change the ${docLabel.toLowerCase()} settings of ${storeName}.`;
  else if (!store.error && !store.saved) notice = `${storeName} has no saved ${docLabel.toLowerCase()} layout yet. Check the preview, then save.`;

  const columns = visibleInvoiceColumns(settings, isBorderedTheme(settings.themeKey));

  const pageSummary = PAGE_CHOICES.map(({ field, options }) => options.find(([value]) => value === settings[field])?.[1]).filter(Boolean);

  return <div className="ui-page inv-set">
    <PageHeader
      title="Invoice settings"
      subtitle={activeStoreId == null ? "Choose how invoices look." : `Choose how the invoices of ${storeName} look.`}
      actions={<>
        <Button variant="secondary" onClick={() => (fromInvoice ? navigate(-1) : navigate(salesPath))}>
          <ArrowLeft size={16} aria-hidden="true" /> {fromInvoice ? "Back to invoice" : "Back to Sales Invoices"}
        </Button>
        <Button variant="secondary" disabled={locked} onClick={() => updateSettings(DEFAULT_LAYOUT)}><RotateCcw size={16} aria-hidden="true" /> Reset</Button>
        <Button disabled={locked || (store.saved && !store.changed)} loading={store.saving} loadingText="Saving…" onClick={handleSave}><Save size={16} aria-hidden="true" /> Save</Button>
      </>}
    />

    <div className="inv-set__doc-tabs" role="tablist" aria-label="Document type">
      <button
        type="button"
        role="tab"
        aria-selected={!isProformaTab}
        className={`inv-set__doc-tab${!isProformaTab ? " is-active" : ""}`}
        onClick={() => setDocType("invoice")}
      >
        Sales Invoice Settings
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={isProformaTab}
        className={`inv-set__doc-tab${isProformaTab ? " is-active" : ""}`}
        onClick={() => setDocType("proforma")}
      >
        Proforma Invoice Settings
      </button>
    </div>

    <div className="inv-set__status" role="status">
      {notice && <p className="inv-set__note">{notice}</p>}
      {store.error && <p className="inv-set__failed">{store.error}</p>}
      {store.status.message
        ? <p className={["error", "conflict"].includes(store.status.type) ? "inv-set__failed" : "inv-set__note"}>{store.status.message}</p>
        : store.changed && <p className="inv-set__note">Changes for {storeName} are not saved yet. They are lost if you change the store or leave this page.</p>}
      {(store.error || store.status.type === "conflict") && <Button variant="secondary" onClick={store.reload}>Load latest settings</Button>}
    </div>

    <div className="inv-set__grid">
      <div className="inv-set__controls">
        <section className="panel">
          <header><h2 id="inv-set-theme">Theme</h2></header>
          <div className="inv-set__body">
            <div className="inv-set__themes" role="radiogroup" aria-labelledby="inv-set-theme">
              {INVOICE_THEMES.map(({ key }) => <label key={key} className={settings.themeKey === key ? "is-on" : undefined}>
                <input type="radio" name="invoice-theme" disabled={locked} checked={settings.themeKey === key} onChange={() => selectTheme(key)} />
                <i style={{ background: THEME_CARDS[key].bar }} aria-hidden="true" />
                <span><b>{THEME_CARDS[key].name}</b><small>{THEME_CARDS[key].hint}</small></span>
              </label>)}
            </div>
            <p className="inv-set__note">
              {isProformaTab
                ? "Changes here apply only to Proforma invoices. Sales invoices keep their own theme."
                : "Changes here apply only to Sales invoices. Proforma invoices keep their own theme."}
            </p>
          </div>
        </section>

        <section className="panel">
          <header><h2>Page</h2></header>
          <div className="inv-set__body">
            {PAGE_CHOICES.map(({ field, label, options }) => <div className="inv-set__row" key={field}>
              <span id={`inv-set-${field}`}>{label}</span>
              <div className="seg" role="group" aria-labelledby={`inv-set-${field}`}>
                {options.map(([value, text]) => <button key={value} type="button" aria-pressed={settings[field] === value} disabled={locked} onClick={() => updateSettings({ [field]: value })}>{text}</button>)}
              </div>
            </div>)}
          </div>
        </section>

        <section className="panel">
          <header><h2 id="inv-set-accent">Accent colour</h2></header>
          <div className="inv-set__body">
            {ACCENT_THEMES.includes(settings.themeKey)
              ? <div className="inv-set__colors" role="radiogroup" aria-labelledby="inv-set-accent">
                {ACCENT_COLORS.map(({ label, value }) => <label key={label} className={(settings.accentColor || "") === value ? "is-on" : undefined}>
                  <input type="radio" name="invoice-accent" disabled={locked} checked={(settings.accentColor || "") === value} onChange={() => updateSettings({ accentColor: value })} />
                  <i style={{ background: value || "#5c6bc0" }} aria-hidden="true" />
                  <span>{label}</span>
                </label>)}
              </div>
              : <p className="inv-set__note">This theme has fixed colours. Accent colour works with Modern Violet and Landscape.</p>}
          </div>
        </section>

        <section className="panel">
          <header><h2>{isProformaTab ? "Proforma columns" : "Invoice columns"}</h2></header>
          <div className="inv-set__body">
            <ul className="inv-set__fixed" aria-label="Always shown">
              {MANDATORY_INVOICE_COLUMNS.map((label) => <li key={label}><Lock size={14} aria-hidden="true" /> {label}<small>Always on</small></li>)}
            </ul>
            <div className="inv-set__columns">
              {OPTIONAL_INVOICE_COLUMNS.map(({ key, field, label }) => <label key={key}>
                <span>{label}</span>
                <input type="checkbox" role="switch" disabled={locked} checked={columns[key]} onChange={(event) => updateSettings({ [field]: event.target.checked })} />
              </label>)}
            </div>
            <p className="inv-set__note">Hiding a column never changes the bill amounts. A GST invoice may need HSN, unit, taxable value, GST rate and tax amount. Ask your CA before you turn these off.</p>
            <p className="inv-set__note">
              {isProformaTab
                ? "These switches apply only to Proforma invoices. Sales invoices are not affected."
                : "These switches apply only to Sales invoices. Proforma invoices are not affected."}
            </p>
          </div>
        </section>

        <CompanyDetailsSection storeId={activeStoreId} storeName={storeName} company={company} />

        <section className="panel">
          <header><h2>Show on invoice</h2></header>
          <div className="inv-set__body">
            {SECTIONS.map(([field, label]) => <label className="s-check" key={field}>
              <input type="checkbox" disabled={locked} checked={settings[field] !== false} onChange={(event) => updateSettings({ [field]: event.target.checked })} />
              {label}
            </label>)}
            <p className="inv-set__note">A part appears only when the invoice has it.</p>
          </div>
        </section>
      </div>

      <div className="inv-set__result">
        <SmallPrintWarning settings={settings} />
        <section className="panel" aria-label="Preview">
          <header><h2>Preview</h2><span aria-live="polite">{[THEME_CARDS[settings.themeKey].name, ...pageSummary].join(" · ")}</span></header>
          <InvoicePreview settings={settings} store={invoiceStoreBlock(SAMPLE_STORE, company.details)} />
          <p className="inv-set__note">Sample invoice. The layout is used for this store only, after you press Save. Invoice Company Details are saved as soon as you change them. Vendor bills opened in this browser use the last layout saved here.</p>
        </section>
      </div>
    </div>
  </div>;
}
