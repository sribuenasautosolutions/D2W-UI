import { invoiceExportCss } from "./printInvoice";

// Print and Save PDF both use the pages built here from the invoice on the screen, so the two
// outputs always have the same layout, page breaks and values.

const PAPER_MM = { A4: [210, 297], A5: [148, 210] }; // portrait [width, height]
const PAGE_MARGIN_MM = 10;

// Parts of the invoice sheet. The sale-style sheet uses vy-*, Navy and Soft use invoice-*.
const ITEMS_TABLE = ".vy-table, .invoice-items";
const FIRST_PAGE_ONLY = ".vy-titlebox, .vy-parties, .invoice-titlebox, .invoice-party-grid";
const ITEMS_TOTAL = ".vy-table > tfoot, .vy-count, .invoice-items > tfoot, .invoice-items-count";
const LAST_PAGE_END = ".vy-bottom, .invoice-summary-grid, .invoice-footer";

// Every page is laid out at A4 size. Smaller paper shows the same page, reduced.
function pageGeometry({ paperSize, orientation }) {
  const [shortSide, longSide] = PAPER_MM[paperSize] || PAPER_MM.A4;
  const scale = shortSide / PAPER_MM.A4[0];
  const [width, height] = orientation === "landscape" ? [longSide, shortSide] : [shortSide, longSide];
  return { width, height, scale, layoutWidth: width / scale, layoutHeight: height / scale };
}

const pageCss = ({ width, height, scale, layoutWidth, layoutHeight }) => `
@page { size: ${width}mm ${height}mm; margin: 0 !important; }
.invoice-pages { font-family: Arial, Helvetica, "Liberation Sans", sans-serif; color: #111111; }
.invoice-paper { width: ${layoutWidth}mm; height: ${layoutHeight}mm; overflow: hidden; contain: size; background: #ffffff; }
.invoice-paper-body { width: ${layoutWidth}mm; height: ${layoutHeight}mm; padding: ${PAGE_MARGIN_MM}mm; box-sizing: border-box; transform-origin: 0 0; }
.invoice-paper .invoice-sheet { page: auto !important; width: 100% !important; max-width: 100% !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; border: 0 !important; box-shadow: none !important; }
.invoice-paper [data-page-off][data-page-off] { display: none !important; }
@media print {
  body { padding: 0 !important; }
  .invoice-paper { width: ${width}mm; height: ${height - 0.2}mm; break-after: page; }
  .invoice-paper:last-child { break-after: auto; }
  .invoice-paper-body { transform: scale(${scale}); }
}`;

const setShown = (sheet, selector, shown) =>
  sheet.querySelectorAll(selector).forEach((part) => part.toggleAttribute("data-page-off", !shown));

// Large amounts must not run into the next column: reduce only the item table text until they fit.
export function fitItemsTable(sheet) {
  const table = sheet.querySelector(ITEMS_TABLE);
  const tooWide = () => [...table.querySelectorAll("th, td")].some((cell) => cell.scrollWidth > cell.clientWidth + 1);
  let size = Number(getComputedStyle(sheet).getPropertyValue("--doc-scale")) || 1;
  while (size > 0.6 && tooWide()) {
    size -= 0.05;
    table.style.setProperty("--doc-scale", size.toFixed(2));
  }
}

function paginate(pagesNode, template) {
  const doc = pagesNode.ownerDocument;
  const pages = [];

  const startPage = () => {
    const paper = doc.createElement("section");
    paper.className = "invoice-paper";
    const body = doc.createElement("div");
    body.className = "invoice-paper-body";
    const sheet = template.cloneNode(true);
    body.append(sheet);
    paper.append(body);
    pagesNode.append(paper);

    const table = sheet.querySelector(ITEMS_TABLE);
    const rows = table.tBodies[0];
    rows.replaceChildren();
    setShown(sheet, FIRST_PAGE_ONLY, pages.length === 0);
    setShown(sheet, `${ITEMS_TOTAL}, ${LAST_PAGE_END}`, false);

    const style = getComputedStyle(body);
    const available = body.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    const page = { sheet, table, rows, available, fits: () => sheet.offsetHeight <= available + 1 };
    pages.push(page);
    return page;
  };

  let page = startPage();
  for (const source of template.querySelector(ITEMS_TABLE).tBodies[0].rows) {
    const row = source.cloneNode(true);
    page.rows.append(row);
    if (!page.fits() && (page.rows.rows.length > 1 || pages.length === 1)) {
      page = startPage();
      page.rows.append(row);
    }
  }

  setShown(page.sheet, ITEMS_TOTAL, true);
  if (!page.fits() && page.rows.rows.length > 1) {
    // Keep the total row together with at least one item.
    setShown(page.sheet, ITEMS_TOTAL, false);
    const lastRow = page.rows.lastElementChild;
    page = startPage();
    page.rows.append(lastRow);
    setShown(page.sheet, ITEMS_TOTAL, true);
  }

  setShown(page.sheet, LAST_PAGE_END, true);
  if (!page.fits()) {
    setShown(page.sheet, LAST_PAGE_END, false);
    page = startPage();
    setShown(page.sheet, LAST_PAGE_END, true);
  }

  for (const { sheet, table, rows, available } of pages) {
    if (!rows.rows.length) table.toggleAttribute("data-page-off", true);
    sheet.querySelectorAll("[data-page-off]").forEach((part) => part.remove());
    // Safety net: content that is taller than a whole page is reduced, never cut off.
    if (sheet.offsetHeight > available + 1) {
      sheet.style.transformOrigin = "top center";
      sheet.style.transform = `scale(${available / sheet.offsetHeight})`;
    }
  }
}

// `layout` is the layout of the invoice's own store.
async function renderPages(node, copyLabel, layout) {
  const geometry = pageGeometry(layout);
  const frame = document.createElement("iframe");
  frame.title = "Invoice pages";
  frame.style.cssText = "position:fixed;left:-10000px;top:0;width:1200px;height:1200px;border:0";
  try {
    const loaded = new Promise((resolve) => { frame.onload = resolve; });
    frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><style>${invoiceExportCss}\n${pageCss(geometry)}</style></head><body><main class="invoice-pages"><section class="invoice-paper"><div class="invoice-paper-body">${node.outerHTML}</div></section></main></body></html>`;
    document.body.appendChild(frame);
    await loaded;

    const doc = frame.contentDocument;
    await doc.fonts?.ready;
    const pagesNode = doc.querySelector(".invoice-pages");
    const source = pagesNode.firstElementChild;
    const template = source.querySelector(".invoice-sheet");
    if (copyLabel) {
      const mark = doc.createElement("p");
      mark.className = "invoice-copy-label";
      mark.textContent = copyLabel;
      template.querySelector(".vy-titlebox, .invoice-titlebox")?.append(mark);
    }
    fitItemsTable(template);
    source.remove();
    paginate(pagesNode, template);
    // Wait for load, not decode(): decode() can stall while the browser tab is in the background.
    await Promise.all([...doc.images].filter((image) => !image.complete)
      .map((image) => new Promise((resolve) => { image.onload = image.onerror = resolve; })));
    return { frame, geometry, papers: [...pagesNode.children] };
  } catch (error) {
    frame.remove();
    throw error;
  }
}

export async function printInvoicePages(node, copyLabel, layout) {
  const { frame } = await renderPages(node, copyLabel, layout);
  const view = frame.contentWindow;
  const timer = setTimeout(() => frame.remove(), 60000);
  view.addEventListener("afterprint", () => { clearTimeout(timer); frame.remove(); }, { once: true });
  view.focus();
  view.print();
}

export async function saveInvoicePagesAsPdf(node, copyLabel, fileName, layout) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);
  const { frame, geometry: { width, height }, papers } = await renderPages(node, copyLabel, layout);
  // html2canvas finds the text position with a tiny GIF added to this page. The app-wide
  // "img { display: block }" rule breaks that and moves all PDF text down, so keep the GIF inline.
  const measureStyle = document.createElement("style");
  measureStyle.textContent = 'body > div > img[src^="data:image/gif;base64,R0lGODlhAQAB"] { display: inline !important; }';
  document.head.append(measureStyle);
  try {
    const orientation = width > height ? "landscape" : "portrait";
    const pdf = new jsPDF({ unit: "mm", format: [width, height], orientation });
    for (const [index, paper] of papers.entries()) {
      const canvas = await html2canvas(paper, { scale: 3, backgroundColor: "#ffffff", logging: false });
      if (index > 0) pdf.addPage([width, height], orientation);
      pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, width, height);
    }
    pdf.save(fileName);
  } finally {
    measureStyle.remove();
    frame.remove();
  }
}
