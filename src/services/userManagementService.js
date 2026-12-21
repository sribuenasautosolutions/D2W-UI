import api, { isNetworkError, isTimeoutError } from "./api";

/*
 * Unified User Management API client (D2W-SmartStore-Backend).
 * Wraps /users/directory, /users/{userId}, /users CRUD, and /access-control assignment endpoints.
 * Backend remains the sole authorization authority.
 */

export function extractApiError(error, fallback = "Request failed") {
    if (isTimeoutError(error) || isNetworkError(error)) {
        return "Network problem — check your connection and retry.";
    }
    const data = error?.response?.data;
    if (typeof data === "string" && data.trim()) return data;
    if (data?.message) return data.message;
    if (data?.error) return data.error;
    return fallback;
}

/** The server answers 403 without a reason when a role holds more than the giver may hand out. */
export function giveRoleError(error, fallback = "The role was not given") {
    return error?.response?.status === 403
        ? "You cannot give this role. It may include sensitive permissions you do not hold yourself. Choose another role, or ask the Platform Owner to give it."
        : extractApiError(error, fallback);
}

export function extractFieldErrors(error) {
    const errors = error?.response?.data?.errors;
    return errors && typeof errors === "object" ? errors : {};
}

// ---------------------------------------------------------------------------
// Global User Directory & Scoped User Detail
// ---------------------------------------------------------------------------

export async function getUserDirectory({
    search = "",
    active = null,
    context = "ALL",
    organizationId = null,
    storeId = null,
    page = 0,
    size = 20,
} = {}) {
    const params = { page, size };
    if (search && search.trim()) params.search = search.trim();
    if (active !== null && active !== undefined && active !== "") params.active = active;
    if (context && context !== "ALL") params.context = context;
    if (organizationId !== null && organizationId !== undefined && organizationId !== "") {
        params.organizationId = Number(organizationId);
    }
    if (storeId !== null && storeId !== undefined && storeId !== "") {
        params.storeId = Number(storeId);
    }
    const response = await api.get("/users/directory", { params });
    return response.data;
}

export async function getUserDetail(userId) {
    const response = await api.get(`/users/${userId}`);
    return response.data;
}

/**
 * Payload matches com.DTO.UserRequestDTO:
 * { name, email, phone, password, roleId, storeId }
 */
export async function createUser(payload) {
    const response = await api.post("/users", payload);
    return response.data;
}

/**
 * Payload matches com.DTO.UserProfileUpdateRequestDTO:
 * { name, email, phone }
 */
export async function updateUserProfile(userId, payload) {
    const response = await api.patch(`/users/${userId}/profile`, payload);
    return response.data;
}

export async function updateUserStatus(userId, active) {
    const response = await api.patch(`/users/${userId}/status`, { active: Boolean(active) });
    return response.data;
}

/** Sets a new password for another user and signs them out everywhere. */
export const resetUserPassword = (userId, newPassword) => api.patch(`/users/${userId}/password`, { newPassword });

// ---------------------------------------------------------------------------
// Store Access (/access-control/users/{userId}/stores)
// ---------------------------------------------------------------------------

export async function getUserStoreAccess(userId) {
    const response = await api.get(`/access-control/users/${userId}/stores`);
    return Array.isArray(response.data) ? response.data : [];
}

export async function grantUserStoreAccess(userId, storeId) {
    const response = await api.put(`/access-control/users/${userId}/stores/${storeId}`);
    return response.data;
}

export async function revokeUserStoreAccess(userId, storeId) {
    const response = await api.delete(`/access-control/users/${userId}/stores/${storeId}`);
    return response.data;
}

// ---------------------------------------------------------------------------
// Scope-Specific Role Assignments (/access-control/assignments)
// ---------------------------------------------------------------------------

export async function getUserAssignments(userId) {
    const response = await api.get(`/access-control/users/${userId}/assignments`);
    return Array.isArray(response.data) ? response.data : [];
}

/**
 * Payload matches com.DTO.RoleAssignmentRequestDTO:
 * { userId, roleId, storeId }
 */
export async function assignRole({ userId, roleId, storeId = null }) {
    const response = await api.post("/access-control/assignments", {
        userId: Number(userId),
        roleId: Number(roleId),
        storeId: storeId != null && storeId !== "" ? Number(storeId) : null,
    });
    return response.data;
}

export async function deactivateAssignment(assignmentId) {
    const response = await api.put(`/access-control/assignments/${assignmentId}/deactivate`);
    return response.data;
}

export async function reactivateAssignment(assignmentId) {
    const response = await api.put(`/access-control/assignments/${assignmentId}/reactivate`);
    return response.data;
}

// ---------------------------------------------------------------------------
// Roles, Organizations & Stores Pickers
// ---------------------------------------------------------------------------

export async function listRoles() {
    const response = await api.get("/access-control/roles");
    return Array.isArray(response.data) ? response.data : [];
}

export async function listOrganizations() {
    const response = await api.get("/access-control/organizations");
    return Array.isArray(response.data) ? response.data : [];
}

export async function listMyMemberships() {
    const response = await api.get("/access-control/organizations/my-memberships");
    return Array.isArray(response.data) ? response.data : [];
}

export async function listAccessControlStores() {
    const response = await api.get("/access-control/stores");
    return Array.isArray(response.data) ? response.data : [];
}

// ---------------------------------------------------------------------------
// Organization Membership Operations
// ---------------------------------------------------------------------------

export async function addOrganizationMember(organizationId, userId) {
    const response = await api.post(`/access-control/organizations/${organizationId}/members`, {
        userId: Number(userId),
    });
    return response.data;
}

export async function updateMembershipStatus(organizationId, membershipId, status) {
    const response = await api.put(
        `/access-control/organizations/${organizationId}/members/${membershipId}/status`,
        { status }
    );
    return response.data;
}
