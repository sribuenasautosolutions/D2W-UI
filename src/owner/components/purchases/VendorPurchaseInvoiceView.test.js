import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

// Draws the real vendor bill. The theme is read from the browser, as in the app.
let server;
let View;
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
    cacheDir: path.join(os.tmpdir(), "d2w-vendor-bill-test"),
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  View = (await server.ssrLoadModule("/src/owner/components/purchases/VendorPurchaseInvoiceView.jsx")).default;
});

after(() => server?.close());

// The names of these fields are the ones the backend sends (VendorPurchaseReceiptItemDTO).
const line = (itemId, itemName, brandName) => ({
  itemId, itemName, brandName, partNumber: `PN-${itemId}`, hsnCode: "84212300", acceptedQuantity: 2, receivedQuantity: 2,
  purchasePrice: 174.65, mrp: 303.73, discountPercentage: 32.15, discountAmount: 0, gstPercentage: 18, gstAmount: 62.87, lineTotal: 412.17,
});

const print = (themeKey, items, settings) => {
  browser.clear();
  browser.set("invoiceTheme", themeKey);
  browser.set("invoicePrintSettings", JSON.stringify({ themeKey, ...settings }));
  return renderToStaticMarkup(createElement(View, {
    bill: { receiptId: 1, vendorInvoiceNumber: "T-1", vendorName: "Test Vendor", storeName: "Test Store", status: "OPEN", paymentStatus: "UNPAID", taxableAmount: 349.3, totalGstAmount: 62.87, totalAmount: 412, balanceDue: 412, items },
  }));
};

/** The table row of one product. */
const row = (html, name) => html.match(new RegExp(`<tr>(?:(?!</tr>).)*<strong>${name}</strong>.*?</tr>`))[0];
const brands = (html) => [...html.matchAll(/Brand: ([^<]*)/g)].map((match) => match[1]);

for (const themeKey of ["sale", "charcoal", "landscape", "navy", "soft"]) {
  const bordered = themeKey === "navy" || themeKey === "soft";

  test(`${themeKey}: every line prints its own saved brand once`, () => {
    const html = print(themeKey, [line(1, "Oil filter", "PUROLATOR"), line(2, "Brake pad", "BOSCH")]);
    assert.deepEqual(brands(row(html, "Oil filter")), ["PUROLATOR"]);
    assert.deepEqual(brands(row(html, "Brake pad")), ["BOSCH"]);
    assert.equal(brands(html).length, 2);
  });

  test(`${themeKey}: a line without a brand never gets the brand of another line`, () => {
    const html = print(themeKey, [line(1, "Oil filter", "PUROLATOR"), line(2, "Brake pad", null)]);
    assert.deepEqual(brands(row(html, "Oil filter")), ["PUROLATOR"]);
    assert.deepEqual(brands(row(html, "Brake pad")), bordered ? [] : ["—"]);
  });

  test(`${themeKey}: a bill without any brand prints no brand label`, () => {
    assert.deepEqual(brands(print(themeKey, [line(1, "Oil filter", null), line(2, "Brake pad", "")])), []);
  });

  test(`${themeKey}: the brand changes nothing else on the line`, () => {
    const withBrand = row(print(themeKey, [line(1, "Oil filter", "PUROLATOR")]), "Oil filter");
    const without = row(print(themeKey, [line(1, "Oil filter", null)]), "Oil filter");
    const text = (html) => html.replace(/Brand: PUROLATOR/, "").replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
    assert.equal(text(withBrand), text(without));
    for (const value of ["PN-1", "84212300", "174.65", "303.73", "18%", "62.87", "412.17"]) assert.ok(withBrand.includes(value), value);
  });

  test(`${themeKey}: HSN on prints each code once, in the HSN column`, () => {
    const html = print(themeKey, [{ ...line(1, "Oil filter", "PUROLATOR"), hsnCode: "84212300" }, { ...line(2, "Brake pad", "BOSCH"), hsnCode: "87083000" }], { showHsnCol: true });
    assert.equal((html.match(/<th[^>]*>HSN<\/th>/g) || []).length, 1);
    assert.equal((html.match(/HSN/g) || []).length, 1, "only the column heading says HSN");
    for (const [name, code] of [["Oil filter", "84212300"], ["Brake pad", "87083000"]]) {
      assert.equal(row(html, name).split(code).length - 1, 1);
      assert.match(row(html, name), new RegExp(`<td[^>]*>${code}</td>`));
    }
  });

  test(`${themeKey}: HSN off prints no HSN and changes nothing else`, () => {
    const items = [line(1, "Oil filter", "PUROLATOR"), line(2, "Brake pad", "BOSCH")];
    const off = print(themeKey, items, { showHsnCol: false });
    assert.doesNotMatch(off, /HSN|84212300/);
    const text = (html) => html.replace(/<th[^>]*>HSN<\/th>/, "").replace(/<td[^>]*>84212300<\/td>/g, "").replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
    assert.equal(text(off), text(print(themeKey, items, { showHsnCol: true })));
  });

  test(`${themeKey}: a line without HSN shows a dash in the column only`, () => {
    const html = print(themeKey, [line(1, "Oil filter", "PUROLATOR"), { ...line(2, "Brake pad", "BOSCH"), hsnCode: null }]);
    assert.match(row(html, "Brake pad"), /<td[^>]*>—<\/td>/);
    assert.doesNotMatch(row(html, "Brake pad"), /HSN|84212300/);
  });

  test(`${themeKey}: a bill without any HSN prints no HSN column`, () => {
    assert.doesNotMatch(print(themeKey, [{ ...line(1, "Oil filter", "PUROLATOR"), hsnCode: "" }]), /HSN/);
  });

  const pctOnly = (id, name) => line(id, name, "PUROLATOR"); // 32.15% saved, amount 0
  const withAmount = (id, name) => ({ ...line(id, name, "PUROLATOR"), discountPercentage: 10, discountAmount: 12.5 }); // 2 pieces: 25.00
  const noDiscount = (id, name) => ({ ...line(id, name, "PUROLATOR"), discountPercentage: 0, discountAmount: 0 });
  const heads = (html) => (html.match(/<th[^>]*>Discount<\/th>/g) || []).length;
  const cell = (html, name) => {
    const names = [...html.matchAll(/<th[^>]*>([^<]*)<\/th>/g)].map((match) => match[1]);
    const cells = [...row(html, name).matchAll(/<td[^>]*>(.*?)<\/td>/g)].map((match) => match[1]);
    return cells[names.indexOf("Discount")].replace(/<[^>]+>/g, "|").replace(/\|+/g, "|").replace(/^\||\|$/g, "");
  };
  // Everything except the Discount column.
  const rest = (html) => {
    const at = [...html.matchAll(/<th[^>]*>([^<]*)<\/th>/g)].findIndex((match) => match[1] === "Discount");
    return ["Oil filter", "Brake pad"].map((name) => [...row(html, name).matchAll(/<td[^>]*>(.*?)<\/td>/g)].map((match) => match[1]).filter((_, i) => i !== at)).concat(html.slice(html.lastIndexOf("</table>") < 0 ? 0 : html.indexOf("Taxable Amount")).replace(/<[^>]+>/g, "|"));
  };

  test(`${themeKey}: a saved percentage without an amount prints the percentage only`, () => {
    const html = print(themeKey, [pctOnly(1, "Oil filter"), noDiscount(2, "Brake pad")], { showDiscountCol: true });
    assert.equal(heads(html), 1);
    assert.equal(cell(html, "Oil filter"), "32.15%");
    assert.equal(cell(html, "Brake pad"), "-");
    assert.doesNotMatch(html, /Total Discount/);
    assert.doesNotMatch(row(html, "Oil filter"), />\u20B9?0\.00</);
  });

  test(`${themeKey}: a saved discount amount prints as before`, () => {
    const html = print(themeKey, [withAmount(1, "Oil filter"), pctOnly(2, "Brake pad")]);
    assert.equal(cell(html, "Oil filter"), bordered ? "25.00|(10%)" : "10%|\u20B925.00");
    assert.equal(cell(html, "Brake pad"), "32.15%");
    assert.equal((html.match(/Total Discount/g) || []).length, 1);
    assert.match(html.replace(/<[^>]+>/g, " "), /Total Discount\s+(\(-\)|-) \u20B9 25\.00/);
  });

  test(`${themeKey}: a bill without any discount prints no Discount column`, () => {
    const html = print(themeKey, [noDiscount(1, "Oil filter"), { ...noDiscount(2, "Brake pad"), discountPercentage: null, discountAmount: null }], { showDiscountCol: true });
    assert.doesNotMatch(html, /Discount/);
  });

  test(`${themeKey}: Discount off hides the column and changes nothing else`, () => {
    for (const make of [pctOnly, withAmount]) {
      const items = [make(1, "Oil filter"), make(2, "Brake pad")];
      const on = print(themeKey, items, { showDiscountCol: true });
      const off = print(themeKey, items, { showDiscountCol: false });
      assert.equal(heads(on), 1);
      assert.equal(heads(off), 0);
      assert.doesNotMatch(off, /32\.15%/);
      assert.deepEqual(rest(off), rest(on));
    }
  });
}
