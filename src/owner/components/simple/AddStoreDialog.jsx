import { useCallback, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { ShieldCheck } from "lucide-react";
import Button from "../../../components/ui/Button";
import Dialog from "../../../components/ui/Dialog";
import FormField from "../../../components/ui/FormField";
import { LoadingState } from "../../../components/ui/StateViews";
import api from "../../../services/api";
import { NO_PERSON, addStore, createStore } from "../../../services/companySetupService";
import { apiError, listMembers, listPermissionCatalogue } from "../../../services/organizationService";
import { assignRole, deactivateAssignment, extractFieldErrors, getUserAssignments, getUserDetail, grantUserStoreAccess, listRoles } from "../../../services/userManagementService";
import { isValidGstin } from "../../../utils/gstin";
import { storeNameTaken } from "../../../utils/storeGst";
import useLoad from "../organizations/useLoad";
import { validateUserProfileForm } from "../users/userFormHelpers";
import PermissionGrid from "../roles/PermissionGrid";
import { words } from "../roles/roleLabels";
import SimpleField from "./SimpleField";
import StoreOwnerChoice from "./StoreOwnerChoice";
import { placeHint, storeProblems } from "./storeRules";
import usePincode from "./usePincode";
import useStoreGst from "./useStoreGst";
import "../roles/roles.css";
import "../organizations/organizations.css";

const EMPTY = { storeName: "", gstno: "", pincode: "", address: "", ownerName: "", phone: "", email: "" };
const CUSTOM_ROLE = "__custom__";

/** Every new store starts with fresh empty details so old owner info is never copied over. */
async function knownDetails() {
    return {};
}

async function contactOf(userId) {
    const { name, phone, email } = await getUserDetail(userId);
    return { ownerName: name || "", phone: phone || "", email: email || "" };
}

const NAME_TAKEN = "Another store has this name. Add the area, for example: Hitech City";

const contactProblems = ({ ownerName, phone, email }) => ({
    ...(ownerName.trim().length < 2 && { ownerName: "Enter the owner's name" }),
    ...(!/^\d{10}$/.test(phone.trim()) && { phone: "Enter 10 digits" }),
    ...(!/^\S+@\S+\.\S+$/.test(email.trim()) && { email: "Enter a full email address" }),
});

/**
 * Only the Platform Owner may create a store's jobs, so only they are asked who the store owner is.
 * Others save the owner's contact details, as before.
 */
function StoreForm({ organization, stores, known, admin, people, canSetUpOwner, doneRef, onClose, onSaved }) {
    const { values, setValue, lookup, verifyGst, stopLookup } = useStoreGst(organization.id, () => {
        const filled = Object.fromEntries(Object.entries(known).map(([key, value]) => [key, value == null ? "" : String(value)]));
        return { ...EMPTY, ...filled };
    });
    const [kind, setKind] = useState(admin ? "admin" : people.length ? "existing" : "new");
    const [person, setPerson] = useState(NO_PERSON);
    const [userId, setUserId] = useState("");
    const [errors, setErrors] = useState({});
    const [personErrors, setPersonErrors] = useState({});
    const [problem, setProblem] = useState("");
    const [busy, setBusy] = useState(false);
    const [saved, setSaved] = useState({});
    const [storeOwnerRoleName, setStoreOwnerRoleName] = useState("Store Owner");
    const [storeRoleChoice, setStoreRoleChoice] = useState(CUSTOM_ROLE);
    const [existingStoreRoles, setExistingStoreRoles] = useState([]);
    const [storePerms, setStorePerms] = useState([]);
    const [selectedStoreCodes, setSelectedStoreCodes] = useState(() => new Set());
    const [storePermsLoaded, setStorePermsLoaded] = useState(false);
    const [storePermsLoading, setStorePermsLoading] = useState(false);
    const [storePermsError, setStorePermsError] = useState("");
    const place = usePincode(values.pincode);

    useEffect(() => {
        if (!canSetUpOwner || kind !== "new" || storePermsLoaded) return;
        let cancelled = false;
        setStorePermsLoading(true);
        setStorePermsError("");
        Promise.all([
            listPermissionCatalogue(),
            listRoles().catch(() => []),
        ])
            .then(([allPerms, allRoles]) => {
                if (cancelled) return;
                const active = (Array.isArray(allPerms) ? allPerms : []).filter(
                    (p) => p && (p.active ?? p.isActive) !== false && p.scope === "STORE"
                );
                setStorePerms(active);
                // Default to all store permissions except ROLES.CREATE / ROLES.UPDATE (matches Manager default).
                setSelectedStoreCodes(
                    new Set(active.filter((p) => p.code !== "ROLES.CREATE" && p.code !== "ROLES.UPDATE").map((p) => p.code))
                );

                const seen = new Set();
                const uniqueRoles = [];
                for (const r of Array.isArray(allRoles) ? allRoles : []) {
                    if (r.scope !== "STORE" || r.active === false) continue;
                    const key = `${String(r.name || "").trim().toLowerCase()}|${(r.permissions || []).slice().sort().join(",")}`;
                    if (seen.has(key)) continue;
                    seen.add(key);
                    uniqueRoles.push(r);
                }
                uniqueRoles.sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
                setExistingStoreRoles(uniqueRoles);
                setStorePermsLoaded(true);
            })
            .catch((err) => {
                if (cancelled) return;
                setStorePermsError(apiError(err, "Unable to load store permissions"));
            })
            .finally(() => {
                if (!cancelled) setStorePermsLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [canSetUpOwner, kind, storePermsLoaded]);

    const handleStoreRoleChoice = (value) => {
        setStoreRoleChoice(value);
        setPersonErrors((cur) => ({ ...cur, roleName: "" }));
        if (value === CUSTOM_ROLE) {
            setStoreOwnerRoleName("");
            return;
        }
        const source = existingStoreRoles.find((r) => String(r.id) === String(value));
        if (!source) return;
        const offered = new Set(storePerms.map((p) => p.code));
        setSelectedStoreCodes(new Set((source.permissions || []).filter((c) => offered.has(c))));
        setStoreOwnerRoleName(words(source.name));
    };

    const setStorePermissions = (codes, on) => {
        setSelectedStoreCodes((prev) => {
            const next = new Set(prev);
            for (const code of codes) {
                if (on) next.add(code);
                else next.delete(code);
            }
            return next;
        });
    };

    const field = (key) => ({
        value: values[key],
        error: errors[key],
        disabled: busy || saved.store,
        onChange: (event) => {
            const value = key === "gstno" ? event.target.value.toUpperCase().replace(/[^0-9A-Z]/g, "") : event.target.value;
            setValue(key, value);
            // Another GST number also removes the store name that the previous one filled.
            setErrors((e) => ({ ...e, [key]: "", ...(key === "gstno" && { storeName: "" }) }));
        },
    });

    const verify = async () => {
        setErrors((e) => ({ ...e, gstno: "" }));
        const filled = await verifyGst();
        if (filled) setErrors((e) => ({ ...e, storeName: storeNameTaken(filled.storeName, stores) ? NAME_TAKEN : "", address: "", pincode: "" }));
    };

    const save = async (event) => {
        event.preventDefault();
        const found = storeProblems(values, place);
        if (values.storeName.trim().length < 2) found.storeName = "Enter the store name";
        else if (!saved.store && storeNameTaken(values.storeName, stores)) found.storeName = NAME_TAKEN;
        if (!canSetUpOwner) Object.assign(found, contactProblems(values));
        const wrong = !canSetUpOwner ? {}
            : kind === "new" ? validateUserProfileForm(person, { requirePassword: true })
            : kind === "existing" && !userId ? { userId: "Choose a person" } : {};
        if (canSetUpOwner && kind === "new") {
            const trimmedRole = storeOwnerRoleName.trim();
            if (trimmedRole.length < 2 || trimmedRole.length > 80) {
                wrong.roleName = "Enter 2 to 80 characters";
            }
        }
        setErrors(found);
        setPersonErrors(wrong);
        setProblem("");
        if (Object.keys(found).length || Object.keys(wrong).length) return;
        const store = { ...values, district: place.district, state: place.state };
        const done = doneRef.current;
        // A GST answer that arrives now must not change what is being saved.
        stopLookup();
        setBusy(true);
        try {
            if (!canSetUpOwner) {
                done.store = await createStore(organization.id, store);
            } else if (kind === "new") {
                await addStore(organization.id, { ...store, person }, done);
                // Apply the exact selected store permissions as a custom Store role (when edited/named).
                const trimmedRole = storeOwnerRoleName.trim() || "Store Owner";
                const storeId = done.store?.id;
                const ownerUserId = done.storeOwner?.id;
                if (storeId && ownerUserId && storePerms.length > 0) {
                    const delegated = await api.get(`/access-control/stores/${storeId}/delegated-permissions`).catch(() => ({ data: [] }));
                    const allowedCodes = new Set((Array.isArray(delegated.data) ? delegated.data : []).map((p) => p.code));
                    const chosen = [...selectedStoreCodes].filter((c) => allowedCodes.has(c));
                    const existingRole = (done.jobs || []).find((r) => String(r.name || "").trim().toLowerCase() === trimmedRole.toLowerCase());
                    let roleId = existingRole?.id;
                    if (roleId) {
                        await api.put(`/access-control/roles/${roleId}`, {
                            name: trimmedRole,
                            scope: "STORE",
                            organizationId: null,
                            storeId: Number(storeId),
                            permissions: chosen,
                        });
                    } else {
                        const createdRole = await api.post("/access-control/roles", {
                            name: trimmedRole,
                            scope: "STORE",
                            organizationId: null,
                            storeId: Number(storeId),
                            permissions: chosen,
                        });
                        roleId = createdRole.data?.id;
                    }
                    if (roleId) {
                        await grantUserStoreAccess(ownerUserId, storeId);
                        const assignments = await getUserAssignments(ownerUserId);
                        if (!assignments.some((a) => a.active && String(a.roleId) === String(roleId) && String(a.storeId) === String(storeId))) {
                            await assignRole({ userId: ownerUserId, roleId, storeId });
                        }
                        // Remove auto-assigned Manager role so the new store owner only holds the exact role picked.
                        const duplicateManagers = assignments.filter(
                            (a) =>
                                a.active &&
                                String(a.storeId) === String(storeId) &&
                                String(a.roleId) !== String(roleId) &&
                                String(a.roleName || "").trim().toLowerCase() === "manager"
                        );
                        for (const dup of duplicateManagers) {
                            await deactivateAssignment(dup.id).catch(() => {});
                        }
                    }
                }
            } else {
                const ownerId = kind === "admin" ? admin.userId : Number(userId);
                const contact = await contactOf(ownerId);
                if (Object.keys(contactProblems(contact)).length) {
                    setProblem(`${contact.ownerName || "This person"} needs a 10 digit phone number and an email first. Add them under All people.`);
                    return;
                }
                // The admin already gets the Manager job in every store that is set up.
                await addStore(organization.id, { ...store, ...contact, userId: kind === "existing" ? ownerId : null }, done);
            }
            toast.success(`${done.store.storeName} added`);
            onSaved();
        } catch (error) {
            if (error.step === "person") setPersonErrors(extractFieldErrors(error));
            else setErrors(error.response?.data?.fieldErrors || {});
            const reason = error.setupMessage || apiError(error, "Unable to add the store");
            setProblem(done.store ? `The store is saved, but its owner is not ready yet: ${reason}` : reason);
        } finally {
            setSaved({ person: Boolean(done.storeOwner), store: Boolean(done.store) });
            setBusy(false);
        }
    };

    const options = [
        admin && { id: "admin", title: `${admin.userName} (Organization Owner)`, note: "Same as the Organization Owner" },
        { id: "new", title: "A new person", note: "Gets a sign-in for this store only" },
    ].filter(Boolean);
    const contactFields = (
        <div className="sf-grid">
            <SimpleField label="Store owner name" maxLength={80} {...field("ownerName")} />
            <SimpleField label="Phone" inputMode="numeric" maxLength={10} {...field("phone")} />
            <SimpleField wide label="Email" type="email" {...field("email")} />
        </div>
    );
    const ownerChoice = (
        <StoreOwnerChoice
            options={options}
            kind={kind}
            onKind={(id) => { setKind(id); setPersonErrors({}); }}
            person={person}
            onPerson={(key, value) => {
                setPerson((p) => ({ ...p, [key]: value }));
                setPersonErrors((e) => ({ ...e, [key]: "" }));
            }}
            errors={personErrors}
            people={people}
            userId={userId}
            onUserId={(id) => { setUserId(id); setPersonErrors({}); }}
            disabled={busy || saved.store}
            personSaved={saved.person}
        />
    );
    const started = saved.person || saved.store;
    const gstHint = lookup.message || (known.gstno && values.gstno === known.gstno ? "Copied from the first store" : "Fills the name, address and pincode");
    const verifyButton = (
        <Button variant="secondary" onClick={verify} loading={lookup.busy} loadingText="Verifying…" disabled={busy || saved.store || !isValidGstin(values.gstno)}>
            Verify GST
        </Button>
    );

    return (
        <form className="simple s-stack" onSubmit={save} noValidate>
            <div className="sf-grid">
                <SimpleField label="GST number" maxLength={15} hint={gstHint} action={verifyButton} {...field("gstno")} error={errors.gstno || (lookup.failed ? lookup.message : "")} />
                <SimpleField label="Store name" maxLength={100} {...field("storeName")} />
                <SimpleField wide label="Address" maxLength={250} {...field("address")} />
                <SimpleField label="Pincode" inputMode="numeric" maxLength={6} hint={placeHint(place)} {...field("pincode")} />
                {canSetUpOwner && ownerChoice}
            </div>
            {canSetUpOwner && kind === "new" && (
                <div className="ui-stack">
                    <div className="drawer-perms__head">
                        <ShieldCheck size={16} aria-hidden="true" />
                        <span>Store role &amp; permissions:</span>
                        <span className="drawer-role-badge">{storeOwnerRoleName.trim() || "Store Owner"}</span>
                    </div>
                    <div className="ui-inline-form">
                        <FormField
                            label="Select role"
                            as="select"
                            value={storeRoleChoice}
                            disabled={busy || saved.store}
                            onChange={(e) => handleStoreRoleChoice(e.target.value)}
                        >
                            {existingStoreRoles.map((r) => (
                                <option key={r.id} value={String(r.id)}>
                                    {words(r.name)} ({(r.permissions || []).length})
                                </option>
                            ))}
                            <option value={CUSTOM_ROLE}>+ Create custom role</option>
                        </FormField>
                        <FormField
                            label="Role name"
                            value={storeOwnerRoleName}
                            maxLength={80}
                            disabled={busy || saved.store}
                            error={personErrors.roleName}
                            onChange={(e) => {
                                setStoreOwnerRoleName(e.target.value);
                                setPersonErrors((cur) => ({ ...cur, roleName: "" }));
                            }}
                            placeholder="For example, Store Owner"
                        />
                    </div>
                    {storePermsLoading && <p className="ui-block__hint">Loading store permissions…</p>}
                    {storePermsError && <p className="ui-field__error" role="alert">{storePermsError}</p>}
                    {!storePermsLoading && !storePermsError && storePerms.length > 0 && (
                        <>
                            <div className="drawer-perms__bar">
                                <span className="role-muted">{selectedStoreCodes.size} / {storePerms.length} store permissions</span>
                                <div className="ui-row">
                                    <Button small variant="secondary" disabled={busy || saved.store} onClick={() => setStorePermissions(storePerms.map((p) => p.code), true)}>
                                        Select all
                                    </Button>
                                    <Button small variant="secondary" disabled={busy || saved.store} onClick={() => setSelectedStoreCodes(new Set())}>
                                        Clear all
                                    </Button>
                                </div>
                            </div>
                            <PermissionGrid
                                permissions={storePerms}
                                selected={[...selectedStoreCodes]}
                                onToggle={(code) => setStorePermissions([code], !selectedStoreCodes.has(code))}
                                onToggleModule={setStorePermissions}
                                showCodes={false}
                            />
                        </>
                    )}
                </div>
            )}
            {!canSetUpOwner && contactFields}
            {problem && <p className="org-error" role="alert">{problem}</p>}
            {problem && started && <p className="org-muted">The finished steps are saved. Correct this and press Continue.</p>}
            <div className="ui-dialog__footer">
                <Button variant="secondary" onClick={onClose} disabled={busy}>{started ? "Finish later" : "Cancel"}</Button>
                <Button type="submit" loading={busy} loadingText="Adding…">{started ? "Continue" : "Add store"}</Button>
            </div>
        </form>
    );
}

export default function AddStoreDialog({ organization, stores, isPlatformOwner, canSetUpOwner = isPlatformOwner, onClose, onSaved }) {
    // The first list is enough: the details are only a starting point for the form.
    const [first] = useState(stores);
    const done = useRef({});
    const load = useCallback(async () => {
        const members = (await listMembers(organization.id).catch(() => [])).filter((m) => m.status === "ACTIVE");
        const admin = members.find((m) => m.isPrimaryAdmin) || null;
        const details = await knownDetails().catch(() => ({}));
        return { details, admin, people: members.filter((m) => m !== admin) };
    }, [organization.id, first]);
    const known = useLoad(load);
    // After an unfinished save the lists behind this form are out of date.
    const close = () => (done.current.store || done.current.storeOwner ? onSaved() : onClose());
    return (
        <Dialog title={`Add store to ${organization.name}`} wide full onClose={close}>
            {known.loading ? <LoadingState message="Filling in what we know…" /> : (
                <StoreForm
                    organization={organization}
                    stores={first}
                    known={known.data?.details || {}}
                    admin={known.data?.admin || null}
                    people={known.data?.people || []}
                    canSetUpOwner={canSetUpOwner}
                    doneRef={done}
                    onClose={close}
                    onSaved={onSaved}
                />
            )}
        </Dialog>
    );
}
