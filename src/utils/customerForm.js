import { GSTIN_ERROR, isValidGstin } from "./gstin.js";

/* Rules of the customer forms. The server checks the same ones in CustomerService. */

const TEXT_FIELDS = ["customerName", "mobileNumber", "gstin", "legalName", "tradeName", "state", "email", "billingAddress", "shippingAddress"];
// The billing address is not here: GST details never change it.
const LOOKUP_FIELDS = ["customerName", "legalName", "tradeName", "state"];
const LABELS = { customerName: "Party name", legalName: "Legal name", tradeName: "Trade name", state: "State", shippingAddress: "Shipping address" };
const MAX_NAME = 150;
const MAX_ADDRESS = 500;

const text = (value) => String(value ?? "").trim();
/** A looked-up detail for a field. The party name is the legal name; one that is too long is not cut but left to the user. */
const lookedUp = (details, key) => {
    if (key !== "customerName") return text(details?.[key]);
    const name = text(details?.legalName);
    return name.length > MAX_NAME ? "" : name;
};
export const isRegistered = (customer) => customer?.gstRegistrationType === "REGISTERED";

/**
 * The form of a saved customer, or an empty one. The shipping address follows the billing address unless it differs.
 * `shippingAuto` is true while nobody typed the shipping address: it is empty, a copy of billing or from GST details.
 */
export function customerToForm(customer = null) {
    const form = Object.fromEntries(TEXT_FIELDS.map((key) => [key, customer?.[key] ?? ""]));
    const shipping = text(form.shippingAddress);
    const differentShipping = Boolean(shipping) && shipping !== text(form.billingAddress);
    return {
        ...form,
        gstRegistrationType: isRegistered(customer) ? "REGISTERED" : "UNREGISTERED",
        differentShipping,
        shippingAuto: !differentShipping,
    };
}

/** { field: message } for everything that is wrong. `original` is the saved customer when editing. */
export function customerFormErrors(form, original = null) {
    const errors = {};
    const registered = isRegistered(form);
    const phone = text(form.mobileNumber);
    if (!text(form.customerName)) errors.customerName = "Enter the customer name.";
    if (!registered && !phone) {
        errors.mobileNumber = "Enter a phone number.";
    } else if (phone && !/^\d{6,15}$/.test(phone)) {
        errors.mobileNumber = "Enter a phone number with 6 to 15 digits.";
    }
    if (registered) {
        const gstin = text(form.gstin).toUpperCase();
        // A number saved before the check digit was checked stays usable until it is changed.
        const unchanged = /^[0-9A-Z]{15}$/.test(gstin) && gstin === text(original?.gstin).toUpperCase();
        if (!gstin) errors.gstin = "Enter the GSTIN.";
        else if (!unchanged && !isValidGstin(gstin)) errors.gstin = GSTIN_ERROR;
        if (!text(form.legalName)) errors.legalName = "Enter the legal name.";
    }
    return errors;
}

/** What is sent to the server. Without GST registration no GST details are sent. */
export function customerPayload(form, original = null) {
    const values = Object.fromEntries(TEXT_FIELDS.map((key) => [key, text(form[key]) || null]));
    if (!form.differentShipping) values.shippingAddress = values.billingAddress;
    if (isRegistered(form)) {
        values.gstin = values.gstin?.toUpperCase() ?? null;
    } else {
        values.gstin = null;
        values.tradeName = null;
        // Older unregistered customers can have a legal name, which this form does not show: it is kept.
        values.legalName = isRegistered(original) ? null : text(original?.legalName) || null;
    }
    return { ...values, gstRegistrationType: form.gstRegistrationType };
}

/** One edit by the user. Ticking "Ship to a different address" uses the GST details that are already loaded, if any. */
export function changeCustomerField(form, key, value, details = null) {
    const next = { ...form, [key]: value };
    if (key === "shippingAddress") next.shippingAuto = false;
    if (key === "differentShipping" && value && details) return fillShipping(next, details);
    return { form: next, shipping: null };
}

/**
 * Fills in looked-up details. What the user typed is kept: only an empty field, or one that still has the value of an
 * earlier lookup, changes. A detail that was not found clears nothing.
 */
export function mergeGstDetails(form, details, earlier = {}) {
    const next = { ...form };
    const filled = [];
    const kept = [];
    const outdated = [];
    for (const key of LOOKUP_FIELDS) {
        const found = lookedUp(details, key);
        const current = text(form[key]);
        const fromLookup = Boolean(current) && current === text(earlier[key]);
        if (!found) {
            if (fromLookup) outdated.push(key);
        } else if (found !== current && (!current || fromLookup)) {
            next[key] = found;
            filled.push(key);
        } else if (key !== "customerName" && found.toLowerCase() !== current.toLowerCase()) {
            // A party name of the user's own is normal, so it is kept without a message.
            kept.push(key);
        }
    }
    return { ...fillShipping(next, details), filled, kept, outdated };
}

/** The principal address goes to the shipping address only, and only when the user ticked it and typed nothing there. */
function fillShipping(form, details) {
    const found = text(details?.principalAddress);
    const current = text(form.shippingAddress);
    if (!found) return { form, shipping: null };
    if (!form.differentShipping) return { form, shipping: "NOT_TICKED" };
    if (current === found) return { form, shipping: null };
    if (current && !form.shippingAuto) return { form, shipping: "KEPT" };
    if (found.length > MAX_ADDRESS) return { form, shipping: "TOO_LONG" };
    return { form: { ...form, shippingAddress: found, shippingAuto: true }, shipping: "FILLED" };
}

/** Adds the found details to those of earlier lookups. */
export function rememberGstDetails(earlier, details) {
    return { ...earlier, ...Object.fromEntries(LOOKUP_FIELDS.filter((key) => lookedUp(details, key)).map((key) => [key, lookedUp(details, key)])) };
}

/** What a lookup, or ticking the shipping address after it, did to the form. */
export function gstLookupMessage({ filled = [], kept = [], outdated = [], shipping = null }) {
    const names = (keys) => keys.map((key) => LABELS[key]).join(", ");
    const changed = shipping === "FILLED" ? [...filled, "shippingAddress"] : filled;
    const unchanged = shipping === "KEPT" ? [...kept, "shippingAddress"] : kept;
    return [
        changed.length ? `Filled: ${names(changed)}.` : "GST details found. Nothing was changed.",
        unchanged.length ? `Kept as entered: ${names(unchanged)}.` : "",
        outdated.length ? `Not in this GST record, please check: ${names(outdated)}.` : "",
        shipping === "NOT_TICKED" ? "Tick \"Ship to a different address\" to use the GST address." : "",
        shipping === "TOO_LONG" ? `The GST address is longer than ${MAX_ADDRESS} characters. Please type the shipping address.` : "",
    ].filter(Boolean).join(" ");
}

/** The message for a failed lookup. The details can always be typed instead. */
export function gstLookupError(error) {
    if (error?.message === GSTIN_ERROR) return GSTIN_ERROR;
    const { status, data } = error?.response ?? {};
    if (status === 403) return "You do not have permission to verify GST details for this store";
    if ([400, 404, 503].includes(status) && data?.message) return data.message;
    return "GST details are not available right now. Enter the details yourself";
}
