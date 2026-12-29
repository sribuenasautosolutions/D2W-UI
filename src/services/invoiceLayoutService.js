import api from "./api";

const invoiceUrl = (storeId) => `/stores/${storeId}/invoice-layout`;
const proformaUrl = (storeId) => `/stores/${storeId}/proforma-layout`;

/** { storeId, canEdit, revision, layout } of one store. layout is null when the store has not saved one. */
export const getInvoiceLayout = async (storeId) => (await api.get(invoiceUrl(storeId))).data;

/** `revision` is the one last read. The backend answers 409 when someone else has saved since. */
export const saveInvoiceLayout = async (storeId, revision, layout) =>
  (await api.put(invoiceUrl(storeId), { revision, layout })).data;

/** Separate Proforma layout settings (independent of Sales Invoice layout). */
export const getProformaLayout = async (storeId) => (await api.get(proformaUrl(storeId))).data;

export const saveProformaLayout = async (storeId, revision, layout) =>
  (await api.put(proformaUrl(storeId), { revision, layout })).data;
