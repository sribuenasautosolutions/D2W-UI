/*
 * "New organization" and "Add store" on one page each. It only calls the existing APIs in the right order; the backend
 * authorizes and validates every call. Finished steps are kept in `done`, so after a refusal the
 * same button carries on from the step that failed and creates nothing twice.
 */
import api from "./api";
import { appointPrimaryAdmin, createOrganization } from "./organizationService";
import { setUpStore } from "./peopleSetupService";
import { clearStoresCache } from "./storeService";
import { addOrganizationMember, assignRole, createUser, getUserAssignments, grantUserStoreAccess } from "./userManagementService";
import { buildUserCreatePayload } from "../owner/components/users/userFormHelpers";

export const NO_PERSON = { name: "", phone: "", email: "", password: "" };

const ALL_STEPS = [
    { id: "company", label: "Organization" },
    { id: "account", label: "Organization Admin's sign-in" },
    { id: "owner", label: "Admin runs the organization" },
    { id: "person", label: "Store owner's sign-in" },
    { id: "store", label: "First store" },
    { id: "jobs", label: "Manager and Employee jobs" },
    { id: "access", label: "Store owner runs the store" },
];

/** The two store owner steps are needed only when that is not the Organization Admin. */
export const setupSteps = (otherOwner) => ALL_STEPS.filter((s) => otherOwner || (s.id !== "person" && s.id !== "access"));

export const getPincode = async (pincode) => (await api.get(`/api/pincode/${pincode}`)).data;

/** POST /stores with the fields of com.DTO.StoreRequestDTO. */
export async function createStore(organizationId, values) {
    const { data } = await api.post("/stores", {
        organizationId: Number(organizationId),
        storeName: values.storeName.trim(),
        ownerName: values.ownerName.trim(),
        phone: values.phone.trim(),
        email: values.email.trim(),
        address: values.address.trim(),
        district: values.district,
        state: values.state,
        country: "India",
        pincode: values.pincode.trim(),
        storeType: "MAIN_STORE",
        gstno: values.gstno.trim().toUpperCase(),
    });
    clearStoresCache();
    return data;
}

const STEPS = {
    company: async (v, done) => {
        done.organization = await createOrganization({
            name: v.companyName.trim(),
            maxStores: Number(v.maxStores),
            maxMembers: Number(v.maxMembers),
        });
    },
    account: async (v, done) => {
        done.user = await createUser(
            buildUserCreatePayload({ name: v.ownerName, email: v.email, phone: v.phone, password: v.password })
        );
    },
    owner: async (v, done) => {
        done.member ??= await addOrganizationMember(done.organization.id, done.user.id);
        await appointPrimaryAdmin(done.organization.id, done.member.id);
    },
    // Before the store, so that an email already in use stops everything early.
    // Pass organizationId so the backend adds the new user to this organization atomically.
    person: async (v, done) => {
        done.storeOwner ??= await createUser(buildUserCreatePayload(v.person, { organizationId: done.organization.id }));
        if (!done.storeOwnerMember) {
            try {
                done.storeOwnerMember = await addOrganizationMember(done.organization.id, done.storeOwner.id);
            } catch (err) {
                // Already added atomically during createUser.
                if (err?.response?.status !== 409) throw err;
                done.storeOwnerMember = { alreadyMember: true };
            }
        }
    },
    store: async (v, done) => {
        const owner = v.person ? { ownerName: v.person.name, phone: v.person.phone, email: v.person.email } : {};
        done.store = await createStore(done.organization.id, { ...v, ...owner });
    },
    jobs: async (v, done) => {
        done.jobs = await setUpStore(done.organization.id, done.store.id);
    },
    // Grants store access only; the exact chosen role is assigned by the dialog.
    access: async (v, done) => {
        const userId = v.person ? done.storeOwner.id : v.userId;
        await grantUserStoreAccess(userId, done.store.id);
    },
};

async function run(ids, values, done, onStep) {
    for (const id of ids) {
        if (done[`${id}Ready`]) continue;
        onStep?.(id);
        try {
            await STEPS[id](values, done);
        } catch (error) {
            error.step = id;
            throw error;
        }
        done[`${id}Ready`] = true;
    }
}

/** values.person: a store owner who is not the Organization Admin. */
export const setUpCompany = (values, done, onStep) => run(setupSteps(Boolean(values.person)).map((s) => s.id), values, done, onStep);

/** Platform Owner only. The store owner is values.person (new), values.userId (a member) or the Organization Admin. */
export const addStore = (organizationId, values, done) => {
    done.organization = { id: organizationId };
    return run([values.person && "person", "store", "jobs", (values.person || values.userId) && "access"].filter(Boolean), values, done);
};
