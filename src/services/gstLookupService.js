import { GST_STATES, GSTIN_ERROR, isValidGstin } from "../utils/gstin";

/**
 * Details that belong to a GSTIN: any of legalName, tradeName, state and billingAddress.
 *
 * No free GST API was found that gives names and addresses (only paid ones and short trials), so this reads what the
 * number itself holds: the state. Nothing is sent anywhere. To use an API later, return its values here; the forms
 * already handle every field, a failure and a slow answer.
 */
export async function fetchGstDetails(gstin) {
    const value = String(gstin || "").trim().toUpperCase();
    if (!isValidGstin(value)) throw new Error(GSTIN_ERROR);
    const state = GST_STATES[value.slice(0, 2)];
    if (!state) throw new Error("The state of this GST number is not known. Please enter the details yourself.");
    return { state };
}
