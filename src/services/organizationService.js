import api, { isNetworkError, isTimeoutError } from "./api";
import { clearStoresCache } from "./storeService";
import { fetchOwnerOrganizations, invalidateOwnerOrganizations } from "../utils/ownerWorkspace";

/*
 * API calls of the Organizations workspace. The backend authorizes every one of them;
 * the UI only decides which controls to show.
 */

const ORGS = "/access-control/organizations";

const list = (response) => (Array.isArray(response.data) ? response.data : []);

export function apiError(error, fallback = "Request failed") {
    if (isTimeoutError(error) || isNetworkError(error)) return "Network problem. Check your connection and retry.";
    const data = error?.response?.data;
    if (typeof data === "string" && data.trim()) return data;
    if (Array.isArray(data?.errors) && data.errors.length) return data.errors.join(" • ");
    return data?.message || data?.error || fallback;
}

const changingOrganizations = async (request) => {
    const response = await request;
    invalidateOwnerOrganizations();
    return response;
};

// Organizations
export const listAllOrganizations = () => fetchOwnerOrganizations(); // Platform Owner only
export const listMyMemberships = async () => list(await api.get(`${ORGS}/my-memberships`));
/** ORG_* codes the caller holds in this organization. Someone without any gets 404, so that means none. */
export const listMyOrganizationPermissions = async (id) => {
    try {
        return list(await api.get(`${ORGS}/${id}/my-permissions`));
    } catch (error) {
        if (error?.response?.status === 404) return [];
        throw error;
    }
};
export const getOrganizationActivity = async (id, { page = 0, size = 20 } = {}) =>
    (await api.get(`${ORGS}/${id}/activity`, { params: { page, size } })).data;
export const getOrganization = async (id) => (await api.get(`${ORGS}/${id}`)).data;
export const createOrganization = async (body) => (await changingOrganizations(api.post(ORGS, body))).data;
export const updateOrganization = async (id, body) => (await changingOrganizations(api.put(`${ORGS}/${id}`, body))).data;
export const getQuota = async (id) => (await api.get(`${ORGS}/${id}/quotas`)).data;
export const updateQuota = async (id, body) => (await api.put(`${ORGS}/${id}/quotas`, body)).data;

// Requests for higher limits: the organization asks, the Platform Owner answers by setting the limits or declining.
export const listLimitRequests = async () => list(await api.get("/access-control/quota-requests"));
export const getLimitRequest = async (id) => list(await api.get(`${ORGS}/${id}/quota-requests`))[0] || null;
export const requestLimit = async (id, body) => (await api.post(`${ORGS}/${id}/quota-requests`, body)).data;
export const declineLimitRequest = async (id) => api.post(`${ORGS}/${id}/quota-requests/decline`);

// Members and Primary Admin
export const listMembers = async (id) => list(await api.get(`${ORGS}/${id}/members`));
export const addMember = async (id, userId) => api.post(`${ORGS}/${id}/members`, { userId: Number(userId) });
export const setMemberStatus = async (id, membershipId, status) =>
    api.put(`${ORGS}/${id}/members/${membershipId}/status`, { status });
export const appointPrimaryAdmin = async (id, membershipId) =>
    api.put(`${ORGS}/${id}/members/${membershipId}/primary-admin`);
export const transferPrimaryAdmin = async (id, membershipId) =>
    api.put(`${ORGS}/${id}/members/${membershipId}/transfer-primary-admin`);
export const getAppointmentOverview = async (id) => (await api.get(`${ORGS}/${id}/primary-admin-appointment`)).data;
export const listVisibleUsers = async () => list(await api.get("/users"));

// Stores. /access-control/stores returns only the active stores the caller may reach, with organizationId.
export async function listOrganizationStores(organizationId) {
    try {
        const stores = list(await api.get("/access-control/stores"));
        return stores.filter((s) => s.organizationId != null && String(s.organizationId) === String(organizationId));
    } catch (error) {
        // The backend answers 403 when the caller can reach no store at all.
        if (error?.response?.status === 403) return [];
        throw error;
    }
}

/** Inactive stores of one organization. GET /stores has no organization filter, so its pages are filtered here. */
export async function listInactiveStores(organizationId) {
    const rows = [];
    for (let page = 0, pages = 1; page < pages; page += 1) {
        const { data } = await api.get("/stores", { params: { active: false, size: 100, page } });
        rows.push(...(data.content || []));
        pages = data.totalPages || 0;
    }
    return rows.filter((s) => s.organizationId != null && String(s.organizationId) === String(organizationId));
}

/** One page of the stores the caller may see, in any organization. status: ALL, ACTIVE or INACTIVE. */
export const listStorePage = async ({ page = 0, size = 25, search = "", status = "ALL" }) =>
    (
        await api.get("/stores", {
            params: { page, size, search: search || undefined, active: status === "ALL" ? undefined : status === "ACTIVE" },
        })
    ).data;

/** Rows: { permissionCode, delegated, permissionActive }. */
export const listStorePermissions = async (storeId) => list(await api.get(`/stores/${storeId}/permissions`));
export const setStorePermission = (storeId, code, on) =>
    api.put(`/stores/${storeId}/permissions/${encodeURIComponent(code)}/${on ? "grant" : "revoke"}`);

const changingStores = async (request) => {
    const response = await request;
    clearStoresCache();
    return response;
};
export const getStore = async (storeId) => (await api.get(`/stores/${storeId}`)).data;
export const setStoreActive = (storeId, active) => changingStores(api.patch(`/stores/${storeId}/status`, { active }));
export const deleteStore = (storeId) => changingStores(api.delete(`/stores/${storeId}`));

export const listPermissionCatalogue = async () => list(await api.get("/access-control/permissions"));

// Platform Owner with STORES.UPDATE only. The backend refuses organizations that still have
// active stores or memberships, or that a Platform Admin scope ever referenced.
export const deleteOrganization = async (id) => changingOrganizations(api.delete(`${ORGS}/${id}`));

/** Platform Owner only: one page of organizations with usage and Primary Admin per row. */
export const listOrganizationPage = async ({ page = 0, size = 25, search = "", status = "ALL" } = {}) =>
    (await api.get(`${ORGS}/page`, { params: { page, size, search: search || undefined, status } })).data;

/** Platform Owner only: platform-wide totals for Home. */
export const getPlatformSummary = async () => (await api.get("/access-control/platform/summary")).data;
