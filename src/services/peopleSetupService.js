/*
 * The simple "organization → admin → store → staff" flow. It only calls the existing APIs in the
 * right order; the backend authorizes every call.
 */
import api from "./api";
import { appointPrimaryAdmin, listMembers } from "./organizationService";
import {
    addOrganizationMember,
    assignRole,
    createUser,
    getUserAssignments,
    listAccessControlStores,
    listRoles,
} from "./userManagementService";
import { buildUserCreatePayload } from "../owner/components/users/userFormHelpers";

const EMPLOYEE_CODES = [
    "DASHBOARD.VIEW",
    "SALES.VIEW",
    "SALES.CREATE",
    "SALES.PAYMENT",
    "CUSTOMERS.VIEW",
    "CUSTOMERS.CREATE",
    "INVENTORY.VIEW",
];

// The two jobs every store starts with. What each may do can be changed in Roles & Permissions.
const STORE_JOBS = [
    { name: "Manager", allows: (code) => code !== "ROLES.CREATE" && code !== "ROLES.UPDATE" },
    { name: "Employee", allows: (code) => EMPLOYEE_CODES.includes(code) },
];

const named = (name) => (role) => role.name.toLowerCase() === name.toLowerCase();

export async function listStoreRoles(storeId) {
    const roles = await listRoles();
    return roles.filter((r) => r.active && r.scope === "STORE" && String(r.storeId) === String(storeId));
}

async function createMissingJobs(storeId) {
    const all = await listRoles();
    const roles = all.filter((r) => r.scope === "STORE" && String(r.storeId) === String(storeId));
    const missing = STORE_JOBS.filter((job) => !roles.some(named(job.name)));
    if (missing.length) {
        const response = await api.get(`/access-control/stores/${storeId}/delegated-permissions`);
        const codes = (Array.isArray(response.data) ? response.data : []).map((p) => p.code);
        if (!codes.length) {
            const error = new Error("This store has no permissions switched on yet.");
            error.setupMessage = `${error.message} Switch them on first (V46 script), then open Staff again.`;
            throw error;
        }
        for (const job of missing) {
            await api.post("/access-control/roles", {
                name: job.name,
                scope: "STORE",
                organizationId: null,
                storeId: Number(storeId),
                permissions: codes.filter(job.allows),
            });
        }
    }
    return listStoreRoles(storeId);
}

// The backend lets the organization's admin add staff in a store only with a job in that store.
async function giveAdminTheManagerJob(organizationId, storeId, manager) {
    const admin = (await listMembers(organizationId)).find((m) => m.isPrimaryAdmin && m.status === "ACTIVE");
    if (!admin) return;
    const assignments = await getUserAssignments(admin.userId);
    // An assignment someone deactivated on purpose stays deactivated.
    if (assignments.some((a) => String(a.roleId) === String(manager.id))) return;
    await assignRole({ userId: admin.userId, roleId: manager.id, storeId });
}

const running = new Map();

/** Platform Owner only. Safe to repeat. Returns the store's active jobs. */
export function setUpStore(organizationId, storeId) {
    const key = String(storeId);
    if (!running.has(key)) {
        const work = (async () => {
            const roles = await createMissingJobs(storeId);
            const manager = roles.find(named("Manager"));
            if (manager) await giveAdminTheManagerJob(organizationId, storeId, manager);
            return roles;
        })().finally(() => running.delete(key));
        running.set(key, work);
    }
    return running.get(key);
}

/**
 * Platform Owner only: new account → member of the organization → its Primary Admin → Manager in
 * each of its stores. Returns the names of stores that could not be set up.
 */
export async function addOrganizationAdmin(organizationId, values) {
    const user = await createUser(buildUserCreatePayload(values, { roleId: null, storeId: null }));
    try {
        const member = await addOrganizationMember(organizationId, user.id);
        await appointPrimaryAdmin(organizationId, member.id);
    } catch (error) {
        const reason = error.response?.data?.message || "the request failed";
        error.setupMessage = `The account was created but is not the admin yet: ${reason}. Finish under Members & users.`;
        throw error;
    }

    const failedStores = [];
    const stores = await listAccessControlStores().catch(() => []);
    for (const store of stores.filter((s) => String(s.organizationId) === String(organizationId))) {
        await setUpStore(organizationId, store.id).catch(() => failedStores.push(store.storeName));
    }
    return { failedStores };
}
