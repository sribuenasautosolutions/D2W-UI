/* How GST details fill a new vendor's form. What the user typed, changed or cleared is never replaced. */

const LABELS = { vendorName: "Vendor name", state: "State", address: "Address", pincode: "Pincode" };
export const GST_FIELDS = Object.keys(LABELS);
/** Limits of the server. A longer value is not cut: the user types a shorter one. */
const LIMITS = { vendorName: 150, address: 500 };

const text = (value) => String(value ?? "").trim();
const names = (keys) => keys.map((key) => LABELS[key]).join(", ");

/**
 * Which fields the user has edited: { field: true }. `written` holds what the form last got from GST details, or nothing.
 * Once edited, a field stays edited, also when it is cleared or gets the same text back.
 */
export function noteVendorEdits(edited, written, form) {
    const changed = GST_FIELDS.filter((key) => !edited[key] && form[key] !== (written[key] ?? ""));
    return changed.length ? { ...edited, ...Object.fromEntries(changed.map((key) => [key, true])) } : edited;
}

/** What the form knows about its GST details: the fields the user edited, the values GST filled, and for which GSTIN. */
export const NO_GST = { edited: {}, written: {}, gstin: null };

/**
 * After every change of the form. GST values belong to the GSTIN they came with, so another GST number removes those that
 * the user has not edited. A cleared GST address takes its GST pincode along, unless the user edited the pincode.
 */
export function syncVendorGst(state, form) {
    const edited = noteVendorEdits(state.edited, state.written, form);
    const untouched = (key) => state.written[key] && !edited[key];
    const stale = state.gstin !== null && form.gstNumber !== state.gstin;
    const removed = stale ? GST_FIELDS.filter(untouched)
        : state.written.address && !text(form.address) && untouched("pincode") ? ["pincode"] : [];
    if (!stale && !removed.length) return { state: { ...state, edited }, form, stale, removed };
    return {
        state: {
            edited, gstin: stale ? null : state.gstin,
            written: stale ? {} : { ...state.written, pincode: "" },
        },
        form: removed.length ? { ...form, ...Object.fromEntries(removed.map((key) => [key, ""])) } : form,
        stale, removed,
    };
}

export const staleGstMessage = (removed) => (removed.length
    ? `The GST number changed. Removed: ${names(removed)}. Verify the new number, or enter the details yourself.` : "");

/** The trade name when there is one, otherwise the legal name. */
export const gstVendorName = (details) => text(details?.tradeName) || text(details?.legalName);

/** The form with the GST details in every field that the user has not edited, and what happened to each field. */
export function mergeVendorGst(form, details, edited = {}) {
    const found = {
        vendorName: gstVendorName(details), state: text(details?.state),
        address: text(details?.principalAddress), pincode: text(details?.pincode),
    };
    const next = { ...form };
    const result = { filled: [], kept: [], outdated: [], tooLong: [], pincodeSkipped: false };
    for (const key of GST_FIELDS) {
        const differs = found[key] !== text(form[key]);
        if (edited[key]) {
            if (found[key] && differs) result.kept.push(key);
        } else if (found[key].length > LIMITS[key]) {
            result.tooLong.push(key);
            if (text(form[key])) result.outdated.push(key);
        } else if (key === "pincode" && edited.address) {
            // The user's own address can be another place than the pincode of the GST address.
            if (text(form.pincode) && differs) result.outdated.push(key);
            else if (found.pincode && differs) result.pincodeSkipped = true;
        } else if (!found[key]) {
            if (text(form[key])) result.outdated.push(key);
        } else if (differs) {
            next[key] = found[key];
            result.filled.push(key);
        }
    }
    return { form: next, ...result };
}

/** What the user should know after a lookup. Empty when the fields were just filled: the form shows that itself. */
export function vendorGstMessage({ filled, kept, outdated, tooLong, pincodeSkipped }, details) {
    return [
        filled.length ? "" : "GST details found. Nothing was changed.",
        kept.length ? `Kept as entered: ${names(kept)}.` : "",
        pincodeSkipped ? "Pincode was not filled because you entered the address." : "",
        outdated.length ? `Not updated from this GST record, please check: ${names(outdated)}.` : "",
        tooLong.includes("vendorName") ? `The GST name has ${gstVendorName(details).length} characters. The limit is ${LIMITS.vendorName}. Please enter a shorter vendor name.` : "",
        tooLong.includes("address") ? `The GST address has ${text(details.principalAddress).length} characters. The limit is ${LIMITS.address}. Please enter a shorter address.` : "",
    ].filter(Boolean).join(" ");
}
