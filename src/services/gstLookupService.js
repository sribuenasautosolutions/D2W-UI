import api from "./api";
import { GSTIN_ERROR, isValidGstin } from "../utils/gstin";

/**
 * GST details of a GSTIN: { gstin, legalName, tradeName, state, principalAddress, pincode }. Everything except the GSTIN
 * and legal name can be null. The server reuses details that any store has looked up before.
 *
 * `purpose` decides which permission the server checks: CUSTOMER_CREATE, CUSTOMER_UPDATE or VENDOR_CREATE in the store, or
 * STORE_CREATE in the organization that gets a new store.
 */
export async function fetchGstDetails({ gstin, storeId, organizationId, purpose }) {
    const value = String(gstin || "").trim().toUpperCase();
    if (!isValidGstin(value)) throw new Error(GSTIN_ERROR);
    const { data } = await api.post("/gst-verifications/verify", {
        ...(organizationId ? { organizationId: Number(organizationId) } : { storeId: Number(storeId) }),
        gstin: value,
        purpose,
    });
    if (data?.gstin !== value) throw new Error("The answer is for another GSTIN");
    return data;
}
