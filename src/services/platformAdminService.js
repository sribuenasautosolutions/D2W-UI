import api, { isNetworkError, isTimeoutError } from "./api";

/*
 * P1 Platform Admin API (/platform-admins, proposal §11.7).
 * Every list endpoint returns {content, totalElements, totalPages, number, size}.
 * The backend is the only authority; these helpers just call it.
 */

const BASE = "/platform-admins";

export const listPlatformAdmins = async ({ search = "", status = "", page = 0, size = 20 } = {}) => {
    const params = { page, size };
    if (search.trim()) params.search = search.trim();
    if (status) params.status = status;
    const response = await api.get(BASE, { params });
    return response.data;
};

export const listEligibleUsers = async ({ search = "", page = 0, size = 10 } = {}) => {
    const params = { page, size };
    if (search.trim()) params.search = search.trim();
    const response = await api.get(`${BASE}/eligible-users`, { params });
    return response.data;
};

export const getPlatformAdmin = async (id) => (await api.get(`${BASE}/${id}`)).data;

export const authorizePlatformAdmin = async (userId, canAppointOrgAdmins) =>
    (await api.post(BASE, { userId, canAppointOrgAdmins: canAppointOrgAdmins === true })).data;

export const suspendPlatformAdmin = async (id) => (await api.put(`${BASE}/${id}/suspend`)).data;

export const reactivatePlatformAdmin = async (id) => (await api.put(`${BASE}/${id}/reactivate`)).data;

export const revokePlatformAdmin = async (id) => (await api.put(`${BASE}/${id}/revoke`)).data;

export const setAppointmentDelegation = async (id, enabled) =>
    (await api.put(`${BASE}/${id}/appointment-delegation`, { enabled })).data;

export const grantPlatformAdminScope = async (id, organizationId, storeId = null) =>
    (await api.post(`${BASE}/${id}/scopes`, { organizationId, storeId })).data;

export const revokePlatformAdminScope = async (id, scopeId) =>
    (await api.put(`${BASE}/${id}/scopes/${scopeId}/revoke`)).data;

export const getEffectivePermissions = async (id) =>
    (await api.get(`${BASE}/${id}/effective-permissions`)).data;

export const getAssignableRoles = async (id) => (await api.get(`${BASE}/${id}/assignable-roles`)).data;

export const addPlatformAdminRole = async (id, roleId) =>
    (await api.post(`${BASE}/${id}/roles`, { roleId })).data;

export const revokePlatformAdminRole = async (id, assignmentId) =>
    (await api.put(`${BASE}/${id}/roles/${assignmentId}/revoke`)).data;

export const getOwnPlatformScope = async () => (await api.get(`${BASE}/me/scope`)).data;

/* Pickers for the scope grant form (Platform Owner only). */
export const listOrganizationsForScopes = async () =>
    (await api.get("/access-control/organizations")).data;

export const listScopeStoreOptions = async (organizationId) =>
    (await api.get(`${BASE}/scope-options/stores`, { params: { organizationId } })).data;

/**
 * Maps an API error to the message rules of proposal §11.9. 401 is handled centrally by api.js.
 */
export const describePlatformAdminError = (error) => {
    if (isTimeoutError(error) || isNetworkError(error)) {
        return { kind: "network", message: "Network problem — check your connection and retry." };
    }
    const status = error?.response?.status;
    const data = error?.response?.data;
    const backendMessage =
        (typeof data === "string" && data) || data?.message || data?.error || null;
    if (status === 404) return { kind: "notFound", message: "Not found." };
    if (status === 403) return { kind: "forbidden", message: "You don't have permission to do this." };
    if (status === 400 || status === 409) {
        return { kind: "business", message: backendMessage || "The request was rejected." };
    }
    if (status >= 500) return { kind: "server", message: "Server error — please retry." };
    return { kind: "unknown", message: backendMessage || "Something went wrong." };
};
