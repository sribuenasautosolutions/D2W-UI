import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { createServer } from "vite";

// Draws the real sales invoice page. Only its data loading and sign-in are replaced, because both need the backend.
const PAGE = "/src/pos/pages/InvoicePage.jsx";
const THEMES = ["sale", "charcoal", "landscape", "navy", "soft"];
const BROWSER_KEY = "invoicePrintSettings"; // the choice kept in one browser before layouts were saved per store

const testData = {
  name: "sales-invoice-test-data",
  enforce: "pre",
  transform(code, id) {
    if (!id.replaceAll("\\", "/").endsWith(PAGE)) return null;
    const swap = (text, from, to) => {
      assert.ok(text.includes(from), `InvoicePage no longer contains: ${from}`);
      return text.replace(from, to);
    };
    let page = swap(code, "[invoice, setInvoice] = useState(null)", "[invoice, setInvoice] = useState(globalThis.salesInvoiceTestRecord)");
    page = swap(page, "[loading, setLoading] = useState(true)", "[loading, setLoading] = useState(false)");
    page = swap(page, 'import { useAuth } from "../../auth/AuthContext";', "const useAuth = () => ({ hasPermission: () => false });");
    return swap(page, 'import api from "../../services/api";', "const api = null;");
  },
};

let server;
let Page;
let browser;

before(async () => {
  browser = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (key) => browser.get(key) ?? null, setItem: (key, value) => browser.set(key, String(value)), removeItem: (key) => browser.delete(key) },
  });
  server = await createServer({
    appType: "custom",
    logLevel: "error",
    cacheDir: path.join(os.tmpdir(), "d2w-sales-invoice-test"),
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
    plugins: [testData],
  });
  Page = (await server.ssrLoadModule(PAGE)).default;
});

after(() => server?.close());

/** invoiceLayout is what the backend sends with the invoice: the Sales layout saved for its store, or null. */
const print = (invoiceLayout) => {
  globalThis.salesInvoiceTestRecord = {
    orderId: 1, invoiceNumber: "INV-000001", orderStatus: "PENDING_PAYMENT", storeId: 1, storeName: "Test Store", customerName: "Test Customer",
    invoiceLayout, subtotal: 200, taxableAmount: 200, gstAmount: 36, cgstAmount: 18, sgstAmount: 18, totalAmount: 236,
    items: [{
      orderItemId: 1, productName: "Test Filter", partNumber: "TF-1", brandName: "Test", hsncode: "84212300", quantity: 2,
      mrp: 150, sellingPrice: 100, gstPercentage: 18, gstAmount: 36, taxableAmount: 200, totalPrice: 236,
    }],
  };
  return renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Page)));
};

const check = (html, { hsn, mrp }) => {
  assert.equal(/HSN/.test(html), hsn, "HSN label");
  assert.equal(html.includes("84212300"), hsn, "HSN code");
  assert.equal(/<th[^>]*>MRP<\/th>/.test(html), mrp, "MRP column");
  assert.equal(/MRP/.test(html), mrp, "any MRP text");
  assert.equal(html.includes("150.00"), mrp, "MRP amount");
  for (const text of ["Test Filter", "TF-1", "236.00"]) assert.ok(html.includes(text), text);
};

for (const themeKey of THEMES) {
  for (const hsn of [true, false]) {
    for (const mrp of [true, false]) {
      test(`${themeKey}: HSN ${hsn ? "on" : "off"}, MRP ${mrp ? "on" : "off"}`, () => {
        browser.clear();
        check(print({ themeKey, showHsnCol: hsn, showMrpCol: mrp }), { hsn, mrp });
      });
    }
  }
}

test("each invoice uses the layout of its own store, not the one kept in this browser", () => {
  browser.set(BROWSER_KEY, JSON.stringify({ showHsnCol: true, showMrpCol: true }));
  check(print({ themeKey: "sale", showHsnCol: false, showMrpCol: false }), { hsn: false, mrp: false });
  check(print({ themeKey: "sale", showHsnCol: true, showMrpCol: false }), { hsn: true, mrp: false });
});

test("no saved layout: HSN and MRP show", () => {
  browser.clear();
  check(print(null), { hsn: true, mrp: true });
});

test("no saved layout: an older choice kept in this browser is still used", () => {
  browser.clear();
  browser.set(BROWSER_KEY, JSON.stringify({ showHsnCol: false, showMrpCol: false }));
  check(print(null), { hsn: false, mrp: false });
});
