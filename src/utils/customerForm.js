import { GSTIN_ERROR, isValidGstin } from "./gstin.js";

/* Rules of the customer forms. The server checks the same ones in CustomerService. */

const TEXT_FIELDS = ["customerName", "mobileNumber", "gstin", "legalName", "tradeName", "state", "email", "billingAddress", "shippingAddress"];
const LOOKUP_FIELDS = ["legalName", "tradeName", "state", "billingAddress"];

const text = (value) => String(value ?? "").trim();
export const isRegistered = (customer) => customer?.gstRegistrationType === "REGISTERED";

/** The form of a saved customer, or an empty one. The shipping address follows the billing address unless it differs. */
export function customerToForm(customer = null) {
    const form = Object.fromEntries(TEXT_FIELDS.map((key) => [key, customer?.[key] ?? ""]));
    const shipping = text(form.shippingAddress);
    return {
        ...form,
        gstRegistrationType: isRegistered(customer) ? "REGISTERED" : "UNREGISTERED",
        differentShipping: Boolean(shipping) && shipping !== text(form.billingAddress),
    };
}

/** { field: message } for everything that is wrong. `original` is the saved customer when editing. */
export function customerFormErrors(form, original = null) {
    const errors = {};
    if (!text(form.customerName)) errors.customerName = "Enter the customer name.";
    if (!/^\d{10}$/.test(text(form.mobileNumber))) errors.mobileNumber = "Enter a 10-digit mobile number.";
    if (isRegistered(form)) {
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

/**
 * Fills in looked-up details. What the user typed is kept: only an empty field, or one that still has the value of the
 * last lookup, changes.
 */
export function mergeGstDetails(form, details, lastDetails = {}) {
    const next = { ...form };
    const filled = [];
    for (const key of LOOKUP_FIELDS) {
        const found = text(details?.[key]);
        const current = text(form[key]);
        if (found && found !== current && (!current || current === text(lastDetails?.[key]))) {
            next[key] = found;
            filled.push(key);
        }
    }
    return { form: next, filled };
}
