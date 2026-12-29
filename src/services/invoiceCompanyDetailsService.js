import api from "./api";

const url = (storeId) => `/stores/${storeId}/invoice-company-details`;

/** { storeId, canEdit, revision, details } of one store. */
export const getInvoiceCompanyDetails = async (storeId) => (await api.get(url(storeId))).data;

/** `revision` is the one last read. The backend answers 409 when someone else has saved since. */
export const saveInvoiceCompanyDetails = async (storeId, revision, details) => (await api.put(url(storeId), { revision, details })).data;
