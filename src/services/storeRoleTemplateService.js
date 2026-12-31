import api from "./api";

/* Store role templates of one organization. Only its Owner and the Platform Owner may use them. */
const base = (organizationId) => `/access-control/organizations/${organizationId}/store-role-templates`;

export const listStoreRoleTemplates = async (organizationId) => {
    const { data } = await api.get(base(organizationId));
    return Array.isArray(data) ? data : [];
};
export const createStoreRoleTemplate = async (organizationId, { name, permissions }) =>
    (await api.post(base(organizationId), { name, permissions })).data;
export const updateStoreRoleTemplate = async (organizationId, id, { name, permissions, version }) =>
    (await api.put(`${base(organizationId)}/${id}`, { name, permissions, version })).data;
export const setStoreRoleTemplateActive = async (organizationId, id, active) =>
    (await api.put(`${base(organizationId)}/${id}/${active ? "activate" : "deactivate"}`)).data;
/** Returns { added: [{ storeName, leftOut }], skipped: [{ storeName, reason }] }. */
export const addStoreRoleTemplateToStores = async (organizationId, id, storeIds) =>
    (await api.post(`${base(organizationId)}/${id}/stores`, { storeIds: storeIds.map(Number) })).data;
