import api from "./api";

const url = (storeId) => `/stores/${storeId}/invoice-layout`;

/** { storeId, canEdit, revision, layout } of one store. layout is null when the store has not saved one. */
export const getInvoiceLayout = async (storeId) => (await api.get(url(storeId))).data;

/** `revision` is the one last read. The backend answers 409 when someone else has saved since. */
export const saveInvoiceLayout = async (storeId, revision, layout) => (await api.put(url(storeId), { revision, layout })).data;
