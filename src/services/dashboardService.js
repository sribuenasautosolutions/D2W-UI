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

export const getStoreDashboard = async (storeId) => {
    const response = await api.get(`/dashboard/store/${storeId}`);
    return response.data;
};
