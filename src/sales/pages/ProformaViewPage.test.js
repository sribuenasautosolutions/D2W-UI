import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { createServer } from "vite";

// Draws the real proforma page. Only its data loading and sign-in are replaced, because both need the backend.
const PAGE = "/src/sales/pages/ProformaViewPage.jsx";
const THEMES = ["sale", "charcoal", "landscape", "navy", "soft"];

const testData = {
  name: "proforma-test-data",
  enforce: "pre",
  transform(code, id) {
    if (!id.replaceAll("\\", "/").endsWith(PAGE)) return null;
    const swap = (text, from, to) => {
      assert.ok(text.includes(from), `ProformaViewPage no longer contains: ${from}`);
      return text.replace(from, to);
    };
    let page = swap(code, "useState(null)", "useState(globalThis.proformaTestRecord)");
    page = swap(page, "useState(true)", "useState(false)");
    page = swap(page, 'import { useAuth } from "../../auth/AuthContext";', "const useAuth = () => ({ hasPermission: () => false });");
    return swap(page, 'import { getProforma, loadProformaSaleSource } from "../../services/proformaService";', "const getProforma = null, loadProformaSaleSource = null;");
  },
};

let server;
let Page;

before(async () => {
  server = await createServer({
    appType: "custom",
    logLevel: "error",
    cacheDir: path.join(os.tmpdir(), "d2w-proforma-test"),
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
    plugins: [testData],
  });
  Page = (await server.ssrLoadModule(PAGE)).default;
});

after(() => server?.close());

const print = (themeKey, showMrpCol, mrp) => {
  globalThis.proformaTestRecord = {
    id: 1, proformaNumber: "D2W-T-00001", status: "SAVED", storeName: "Test Store", customerName: "Test Customer",
    invoiceLayout: { themeKey, showMrpCol },
    taxableAmount: 180, cgstAmount: 16.2, sgstAmount: 16.2, roundOffAmount: -0.4, netPayable: 212,
    items: [{
      id: 1, itemName: "Test Filter", partNumber: "TF-1", brandName: "Test", hsnCode: "84212300", quantity: 2, unitPrice: 100, mrp,
      discountPercentage: 10, discountAmount: 20, gstPercentage: 18, cgstAmount: 16.2, sgstAmount: 16.2, lineTotal: 212.4,
    }],
  };
  return renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Page)));
};

const mrpHeading = /<th[^>]*>MRP<\/th>/;
const withoutMrp = (html) => html
  .replace(/<colgroup>.*?<\/colgroup>/g, "")
  .replace(/<th[^>]*>MRP<\/th>/g, "")
  .replace(/<td class="num">₹150\.00<\/td>/g, "")
  .replace(/<div[^>]*><span>Total MRP<\/span>.*?<\/div>/g, "");

for (const themeKey of THEMES) {
  test(`${themeKey}: MRP on prints the MRP column and the Total MRP line`, () => {
    const html = print(themeKey, true, 150);
    assert.match(html, mrpHeading);
    assert.match(html, /Total MRP<\/span><strong>₹ ?300\.00/);
  });

  test(`${themeKey}: MRP off hides both and changes nothing else`, () => {
    const html = print(themeKey, false, 150);
    assert.doesNotMatch(html, mrpHeading);
    assert.doesNotMatch(html, /Total MRP/);
    for (const label of ["Item Discount", "Taxable Amount", "CGST", "SGST", "Round Off"]) assert.ok(html.includes(label), label);
    assert.match(html, /212\.00/);
    assert.equal(withoutMrp(html), withoutMrp(print(themeKey, true, 150)));
  });

  test(`${themeKey}: MRP off with no MRP on the items prints no Total MRP line`, () => {
    assert.doesNotMatch(print(themeKey, false, 0), /Total MRP/);
  });
}
