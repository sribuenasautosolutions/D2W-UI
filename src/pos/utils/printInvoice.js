import invoiceCss from "../pages/InvoicePage.css?inline";
import tokensCss from "../../styles/tokens.css?inline";
import unitCss from "../../components/ProductUnitFields.css?inline";
import cleanPrintCss from "../../styles/cleanPrint.css?inline";
import { readPrintSettings } from "../../components/InvoiceThemeSwitch";
import themeCss from "../../components/InvoiceThemeSwitch.css?inline";



export const invoiceExportCss = `${tokensCss}\n${unitCss}\n${invoiceCss}\n${themeCss}\n${cleanPrintCss}\nhtml,body{margin:0;padding:0;height:auto;overflow:visible;background:white}.invoice-page{height:auto!important;min-height:0!important;overflow:visible!important;padding:0;margin:0;background:white}.invoice-sheet{box-shadow:none;border:0;padding:0!important;margin:0!important;width:100%!important}.invoice-sheet+.invoice-sheet{break-before:page}.invoice-copy-label{margin:2px 0 0;text-align:center;font-size:10px;font-weight:700;letter-spacing:.3px;text-transform:uppercase}`;
// The print window gets one sheet per entry in `copies`, each with that label under the title.
function sheetHtml(node, label) {
  if (!label) return node.outerHTML;
  const sheet = node.cloneNode(true);
  const mark = document.createElement("p");
  mark.className = "invoice-copy-label";
  mark.textContent = label;
  sheet.querySelector(".vy-titlebox, .invoice-titlebox")?.append(mark);
  return sheet.outerHTML;
}

// A dedicated document keeps dashboard print rules and scroll containers out.
export function printDisplayedInvoice(node, copies = [""]) {
  return new Promise((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.title = "Invoice print document";
    frame.style.cssText = "position:fixed;left:-10000px;top:0;width:900px;height:1200px;border:0";
    let timer;
    const cleanup = () => { clearTimeout(timer); frame.remove(); };
    frame.onload = async () => {
      try {
        const doc = frame.contentDocument;
        if (doc.fonts && doc.fonts.status !== "loaded") {
          await doc.fonts.ready;
        }
        const pendingImages = [...doc.images].filter((img) => !(img.complete && img.naturalWidth > 0));
        if (pendingImages.length > 0) {
          await Promise.all(pendingImages.map((img) => img.decode().catch(() => {})));
        }
        frame.contentWindow.addEventListener("afterprint", cleanup, { once: true });
        frame.contentWindow.focus();
        frame.contentWindow.print();
        timer = setTimeout(cleanup, 60000);
        resolve();
      } catch (error) { cleanup(); reject(error); }
    };
    const invMatch = (node.innerText || node.textContent || "").match(/INV-[\w\d-]+/i);
    const invNo = invMatch ? invMatch[0] : "";
    const { paperSize, orientation } = readPrintSettings();
    const pageRule = `@page { size: ${paperSize || "A4"} ${orientation || "portrait"}; }`;
    frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><style>:root { --inv-no: '${invNo}'; }\n${pageRule}\n${invoiceExportCss}</style></head><body><main class="invoice-page">${copies.map((label) => sheetHtml(node, label)).join("")}</main></body></html>`;
    document.body.appendChild(frame);
  });
}
