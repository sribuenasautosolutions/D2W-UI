import api from "./api";

export async function createD2WStockRequest(payload) {
  const response = await api.post("/purchase-orders", payload);
  return response.data;
}

export async function getD2WStockRequests(storeId) {
  const response = await api.get("/purchase-orders", {
    params: storeId ? { storeId } : {},
  });
  return Array.isArray(response.data) ? response.data : [];
}

export async function searchD2WRequestProducts(text, storeId) {
  const response = await api.get("/products/search", {
    params: { text, storeId },
  });
  return Array.isArray(response.data) ? response.data : [];
}

// The source warehouse belongs to the requesting store's organization, so the lookup is always
// scoped to that store. Never call the endpoint without a valid storeId (no global fallback).
export async function getD2WSourceWarehouse(storeId) {
  const id = Number(storeId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error("A requesting store is required to resolve the D2W warehouse");
  }
  const response = await api.get("/purchase-orders/source-warehouse", {
    params: { storeId: id },
  });
  return response.data;
}
