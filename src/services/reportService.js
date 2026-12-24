import api from "./api";



/* ===========================
   SALES REPORT
=========================== */

// dates: { from, to } as YYYY-MM-DD; leave one out for no limit on that side.
export const getSalesReport = async (storeId, dates) => {
  const response = await api.get("/reports/sales", {
    params: { storeId, ...dates },
  });
  return response.data;
};

export const getSalesOrders = async (storeId, dates) => {
  const response = await api.get("/reports/sales/orders", {
    params: { storeId, ...dates },
  });
  return response.data;
};

export const getTopProducts = async (storeId, dates) => {
  const response = await api.get("/reports/sales/top-products", {
    params: { storeId, ...dates },
  });
  return response.data;
};

export const getTopCategories = async (storeId, dates) => {
  const response = await api.get("/reports/sales/top-categories", {
    params: { storeId, ...dates },
  });
  return response.data;
};

export const getTopBrands = async (storeId, dates) => {
  const response = await api.get("/reports/sales/top-brands", {
    params: { storeId, ...dates },
  });
  return response.data;
};

export const getTopVehicles = async (storeId, dates) => {
  const response = await api.get("/reports/sales/top-vehicles", {
    params: { storeId, ...dates },
  });
  return response.data;
};

/* ===========================
   LOW STOCK REPORT
=========================== */

export const getLowStockReport = async (storeId) => {
  const response = await api.get(
    storeId ? `/store-inventory/dashboard/store/${storeId}` : "/store-inventory/dashboard"
  );
  return response.data;
};

export const getLowStockItems = async (storeId) => {
  const response = await api.get(
    storeId ? `/store-inventory/low-stock/${storeId}` : "/store-inventory/low-stock"
  );
  return response.data;
};

/* ===========================
   CUSTOMER REPORT
=========================== */

export const getCustomerReport = async (storeId) => {
  const response = await api.get(
    `/reports/customers?storeId=${storeId}`
  );
  return response.data;
};

export const getCustomerList = async (storeId) => {
  const response = await api.get(
    `/reports/customers/list?storeId=${storeId}`
  );
  return response.data;
};

/* ===========================
   CUSTOMER DETAILS
=========================== */

export const getCustomerDetails = async (id, storeId) => {
  const response = await api.get(
    `/reports/customers/${id}`,
    { params: { storeId } }
  );
  return response.data;
};

export const getCustomerOrderHistory = async (id, storeId) => {
  const response = await api.get(
    `/reports/customers/${id}/orders`,
    { params: { storeId } }
  );
  return response.data;
};
