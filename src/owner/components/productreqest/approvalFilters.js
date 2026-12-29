/* Filters of the pending approvals list. They use what the list already holds, so nothing is loaded again. */

export const ALL = "ALL";
export const NO_FILTERS = { brand: ALL, category: ALL, kind: ALL };
export const KINDS = [
  { value: ALL, label: "New and existing parts" },
  { value: "READY", label: "Ready to approve (all details)" },
  { value: "NEW", label: "New to the catalogue" },
  { value: "MERGE", label: "Already in the catalogue (merge)" },
  { value: "MISSING", label: "Details missing" },
];

const key = (value) => String(value ?? "").trim().toLowerCase();
const NONE = "NONE";
const REQUIRED = ["productName", "partNumber", "brand", "category", "master"]; // HSN is optional

/** Newest request first. Request numbers only go up, so the highest one is the latest. */
export const newestFirst = (products) =>
  [...products].sort((a, b) => b.approvalRequestId - a.approvalRequestId);

/** Only parts that were never fetched or that failed. The server does not fetch the others again. */
export const canFetch = (product) => !product.fetchStatus || product.fetchStatus === "FAILED";

/** The different values of one field with their counts, ignoring capitals. Missing values come last. */
export function valuesOf(products, field) {
  const found = new Map();
  for (const product of products) {
    const id = key(product[field]) || NONE;
    const entry = found.get(id) || { value: id, name: id === NONE ? "Not given" : String(product[field]).trim(), total: 0 };
    entry.total += 1;
    found.set(id, entry);
  }
  return [...found.values()]
    .sort((a, b) => (a.value === NONE) - (b.value === NONE) || a.name.localeCompare(b.name))
    .map(({ value, name, total }) => ({ value, label: `${name} (${total})` }));
}

export function matchesFilters(product, { brand, category, kind }) {
  if (brand !== ALL && (key(product.brand) || NONE) !== brand) return false;
  if (category !== ALL && (key(product.category) || NONE) !== category) return false;
  if (kind === "MERGE") return product.inCatalogue === true;
  if (kind === "NEW") return product.inCatalogue !== true;
  if (kind === "READY") {
    if (product.inCatalogue === true) return false;
    return product.fetchStatus === "FETCHED" || REQUIRED.every((field) => Boolean(key(product[field])));
  }
  if (kind === "MISSING") {
    if (product.fetchStatus === "FETCHED") return false;
    return REQUIRED.some((field) => !key(product[field]));
  }
  return true;
}
