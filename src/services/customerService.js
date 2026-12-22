import api from "./api";

/* =========================
   CUSTOMER MANAGEMENT
========================= */

export const getCustomerByMobile = async (mobile, storeId) => {
    const response = await api.get(
        `/customers/mobile/${mobile}`,
        { params: { storeId } }
    );

    return response.data;
};

export const saveCustomer = async (customer) => {
    const response = await api.post(
        `/customers`,
        customer
    );

    return response.data;
};

export const searchCustomersByStore = async (storeId, search = "") => {
    const response = await api.get("/customers/search", {
        params: { storeId, search },
    });
    return response.data;
};

export const updateCustomer = async (customerId, customer) => {
    const response = await api.put(`/customers/${customerId}`, customer);
    return response.data;
};
