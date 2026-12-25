import api from "./api";

export const createLocalProduct = async (product, storeId) => {
    const response = await api.post("/local-products", product, { params: { storeId } });
    return response.data;
};

export const getMyLocalProducts = async (storeId) => {
    const response = await api.get("/local-products/my", { params: { storeId } });
    return response.data;
};

/* =========================
   PENDING APPROVALS
========================= */

export const getPendingApprovalRequests = async () => {
    const response = await api.get("/local-products/pending");
    return response.data;
};

/* =========================
   APPROVAL REVIEW
========================= */

export const getApprovalReview = async (approvalRequestId) => {
    const response = await api.get(
        `/local-products/${approvalRequestId}`
    );

    return response.data;
};

/* =========================
   APPROVE AS NEW PRODUCT
========================= */

export const approveLocalProduct = async (
    approvalRequestId,
    productData
) => {

    const response = await api.post(
        `/local-products/${approvalRequestId}/approve`,
        productData
    );

    return response.data;

};

/* =========================
   MERGE PRODUCT
========================= */

export const mergeLocalProduct = async (approvalRequestId, globalProductId) => {
    const response = await api.post(
        `/local-products/${approvalRequestId}/merge`,
        { globalProductId }
    );

    return response.data;
};

/* =========================
   AUTO-MERGE MATCHING
========================= */

export const autoMergeMatchingProducts = async (storeId) => {
    const response = await api.post(
        "/local-products/auto-merge-matching",
        null,
        storeId != null ? { params: { storeId } } : undefined
    );

    return response.data;
};

/* =========================
   BOODMO APPROVAL ENRICHMENT
========================= */

export const fetchMissingEnrichment = async (storeId, limit = 200) => {
    const params = { limit };
    if (storeId != null) params.storeId = storeId;
    const response = await api.post("/local-products/enrichment/fetch-missing", null, { params });
    return response.data;
};

export const fetchSingleEnrichment = async (approvalRequestId) => {
    const response = await api.post(`/local-products/${approvalRequestId}/fetch-enrichment`);
    return response.data;
};

export const getEnrichmentStatus = async () => {
    const response = await api.get("/local-products/enrichment/status");
    return response.data;
};

export const getEnrichmentFailures = async (limit = 50) => {
    const response = await api.get("/local-products/enrichment/failures", { params: { limit } });
    return response.data;
};

export const pauseEnrichment = async () => {
    const response = await api.post("/local-products/enrichment/pause");
    return response.data;
};

export const resumeEnrichment = async () => {
    const response = await api.post("/local-products/enrichment/resume");
    return response.data;
};

export const retryEnrichmentFitments = async (limit = 50) => {
    const response = await api.post("/local-products/enrichment/retry-fitments", null, { params: { limit } });
    return response.data;
};

export const bulkApproveReadyProducts = async (storeId, limit = 100) => {
    const params = { limit };
    if (storeId != null) params.storeId = storeId;
    const response = await api.post("/local-products/bulk-approve-ready", null, { params });
    return response.data;
};

/* =========================
   REJECT PRODUCT
========================= */

export const rejectLocalProduct = async (approvalRequestId, reason) => {
    const response = await api.post(
        `/local-products/${approvalRequestId}/reject`,
        { reason }
    );

    return response.data;
};

