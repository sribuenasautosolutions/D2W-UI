import api from "./api";

// P3 (M4/L4): the dashboard is always resolved for an explicit, validated store.
export const getDashboard = async (storeId) => {

    const response = await api.get("/dashboard", { params: { storeId } });

    return response.data;
};

export const getStorePerformance = async () => {
    const response = await api.get("/dashboard/store-performance");
    return response.data;
};

/** Ids of the stores getStorePerformance would answer for; empty when it would refuse. */
export const getStorePerformanceStoreIds = async () => {
    const response = await api.get("/dashboard/store-performance/stores");
    return Array.isArray(response.data) ? response.data : [];
};

/**
 * Sales of the stores this person may see, or [] when there are none. With storeIds, sales are asked for
 * only when one of those stores is allowed. If the allowed stores cannot be read, the backend decides.
 */
export const getPermittedStorePerformance = async (storeIds) => {
    // Only pre-check allowed store ids when scoped to specific stores; otherwise call directly to avoid a 2-step waterfall.
    if (storeIds && storeIds.length > 0) {
        const allowed = await getStorePerformanceStoreIds().catch(() => null);
        const wanted = storeIds.map(String);
        if (allowed && !allowed.some((id) => wanted.includes(String(id)))) return [];
    }
    try {
        return await getStorePerformance();
    } catch (failure) {
        // 403 means no store where this person may see the dashboard. Anything else is a real failure.
        if (failure.response?.status === 403) return [];
        throw failure;
    }
};

export const getStoreDashboard = async (storeId) => {
    const response = await api.get(`/dashboard/store/${storeId}`);
    return response.data;
};
