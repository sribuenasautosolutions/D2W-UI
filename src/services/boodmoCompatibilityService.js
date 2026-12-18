import api from "./api";

/* ==========================================================================
   Fetch Compatibility (Boodmo) — BoodmoCompatibilityController
   The backend finds the part on Boodmo, matches the vehicles and saves the
   fitments itself. These calls only start a fetch and follow it.
   ========================================================================== */

// Use this instead of a store id for the product catalogue (Product Management): no store, and the product needs no
// inventory. The fitments are the same shared ones. BoodmoCatalogueController
export const CATALOGUE = "catalogue";

/** The start of the Boodmo addresses of a store, or of the catalogue. */
export const boodmoBase = (storeId) => (storeId === CATALOGUE ? "/catalogue" : `/store-inventory/store/${storeId}`);

// 200 with status EXISTING (the product already has fitments; nothing fetched),
// 202 with a new run, or 200 with the run that was already queued or running.
// refetch: true asks for a new fetch even when the product already has fitments.
export const startCompatibilityFetch = async (storeId, productItemId, refetch = false) => {
  const body = refetch ? { productItemId, refetch: true } : { productItemId };
  const response = await api.post(`${boodmoBase(storeId)}/boodmo-compatibility-runs`, body);
  return response.data?.data;
};

export const getCompatibilityRun = async (storeId, runId) => {
  const response = await api.get(`${boodmoBase(storeId)}/boodmo-compatibility-runs/${runId}`);
  return response.data?.data;
};

// The product's queued or running fetch in this store, or null.
export const getActiveCompatibilityRun = async (storeId, productItemId) => {
  const response = await api.get(`${boodmoBase(storeId)}/products/${productItemId}/boodmo-compatibility-run`);
  return response.data?.data || null;
};
