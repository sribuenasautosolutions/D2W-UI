import api from "./api";
import { boodmoBase as base } from "./boodmoCompatibilityService";

/* ==========================================================================
   Boodmo review — BoodmoReviewController
   The Boodmo rows that could not be matched automatically. A person approves a
   row by linking it to an existing vehicle variant, or rejects it with a reason.
   storeId can be CATALOGUE, except for the store-wide list.
   The backend checks the permission, the item's version and the removal history.
   ========================================================================== */

// The items of the product's latest completed fetch: { runId, runFinishedAt, pendingCount, items }.
// status: PENDING_REVIEW, APPROVED, REJECTED or ALL.
export const getReviewItems = async (storeId, productItemId, status = "PENDING_REVIEW") => {
  const response = await api.get(`${base(storeId)}/products/${productItemId}/boodmo-review-items`, {
    params: { status },
  });
  return response.data?.data;
};

// Every product of the store, latest completed fetch of each: { storeId, pendingCount, products, items, page, size,
// totalItems, totalPages }. pendingCount and products cover the whole store, whatever the filters.
// status: PENDING_REVIEW (default), APPROVED, REJECTED or ALL. productItemId: optional.
export const getStoreReviewItems = async (storeId, { status = "PENDING_REVIEW", productItemId, page = 0, size = 50 } = {}) => {
  const params = { status, page, size };
  if (productItemId) params.productItemId = productItemId;
  const response = await api.get(`${base(storeId)}/boodmo-review-items`, { params });
  return response.data?.data;
};

// version: the item's version as the list returned it. Answers with the updated item.
export const approveReviewItem = async (storeId, itemId, variantId, version) => {
  const response = await api.post(`${base(storeId)}/boodmo-review-items/${itemId}/approve`, { variantId, version });
  return response.data?.data;
};

export const rejectReviewItem = async (storeId, itemId, reason, version) => {
  const response = await api.post(`${base(storeId)}/boodmo-review-items/${itemId}/reject`, { reason, version });
  return response.data?.data;
};

/* Vehicle lookups for choosing the variant. Makes and models come from vehicleService. */

export const getGenerationsByModel = async (modelId) => {
  const response = await api.get(`/vehicle-generations/by-model/${modelId}`);
  return response.data?.data || [];
};

export const getVariantsByGeneration = async (generationId) => {
  const response = await api.get(`/vehicle-variants/by-generation/${generationId}`);
  return response.data?.data || [];
};

export const getVariantById = async (variantId) => {
  const response = await api.get(`/vehicle-variants/${variantId}`);
  return response.data?.data;
};

/** The backend's message for a failed review request. */
export const reviewErrorMessage = (error, fallback) => {
  const { status, data } = error?.response || {};
  if (data?.message) return data.message;
  if (status === 403) return "You do not have permission to do this.";
  return fallback;
};
