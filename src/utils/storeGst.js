/* How GST details fill the form of a new store. */

/** Limits of the server (StoreRequestDTO). A longer value is not cut: the user types a shorter one. */
const LIMITS = { storeName: 100, address: 250 };
const LABELS = { storeName: "Store name", address: "Address", pincode: "Pincode" };

const text = (value) => String(value ?? "").trim();
const names = (keys) => keys.map((key) => LABELS[key]).join(", ");

/**
 * Fills the store name (the legal name), address and pincode. What the user typed is kept: only an empty field, or one
 * that still has the value of an earlier lookup, changes. `written` is what lookups filled so far.
 */
export function fillStoreGst(form, details, written = {}) {
    const found = { storeName: text(details?.legalName), address: text(details?.principalAddress), pincode: text(details?.pincode) };
    const free = (key) => !text(form[key]) || form[key] === written[key];
    const tooLong = Object.keys(LIMITS).filter((key) => free(key) && found[key].length > LIMITS[key]);
    // An address of the user's own can be another place than the pincode of the GST address.
    const fits = (key) => found[key] && free(key) && !tooLong.includes(key) && (key !== "pincode" || free("address"));
    const filled = Object.fromEntries(Object.keys(LABELS).filter(fits).map((key) => [key, found[key]]));
    const kept = Object.keys(LABELS).filter((key) => found[key] && !free(key) && text(form[key]) !== found[key]);
    const message = [
        !Object.keys(filled).length && !tooLong.length && !kept.length ? "GST details found, but no name or address." : "",
        kept.length ? `Kept as entered: ${names(kept)}.` : "",
        ...tooLong.map((key) => `The GST ${LABELS[key].toLowerCase()} is longer than ${LIMITS[key]} characters. Enter a shorter one${key === "address" ? `: ${found.address}` : "."}`),
    ].filter(Boolean).join(" ");
    return { form: { ...form, ...filled }, written: { ...written, ...filled }, message };
}

/** After another GST number is entered: without the details of the previous one, unless the user changed them. */
export function clearStoreGst(form, written) {
    const stale = Object.keys(written).filter((key) => form[key] === written[key]);
    return { ...form, ...Object.fromEntries(stale.map((key) => [key, ""])) };
}

/** Two stores cannot have the same name, and all stores of a company have the same legal name. */
export function storeNameTaken(name, stores) {
    const wanted = text(name).replace(/\s+/g, " ").toLowerCase();
    return Boolean(wanted) && stores.some((store) => text(store.storeName).toLowerCase() === wanted);
}
