import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import Button from "../../../components/ui/Button";
import Dialog from "../../../components/ui/Dialog";
import FormField from "../../../components/ui/FormField";
import { ErrorState, LoadingState } from "../../../components/ui/StateViews";
import { apiError, listOrganizationStores } from "../../../services/organizationService";
import { listStoreRoles, setUpStore } from "../../../services/peopleSetupService";
import { assignRole, createUser, extractFieldErrors, grantUserStoreAccess } from "../../../services/userManagementService";
import { buildUserCreatePayload, validateUserProfileForm } from "../users/userFormHelpers";
import useLoad from "./useLoad";

const STEPS = ["Details", "Organization", "Stores & roles", "Review"];
const EMPTY = { name: "", email: "", phone: "", password: "" };

function Steps({ current }) {
    return (
        <ol className="ui-steps" aria-label="Steps">
            {STEPS.map((label, index) => (
                <li key={label} aria-current={index === current ? "step" : undefined} className={index < current ? "is-done" : undefined}>
                    <span className="ui-steps__n">{index + 1}</span>
                    {label}
                </li>
            ))}
        </ol>
    );
}

/** Roles of one store, by name. The owner's first visit also creates the store's Manager and Employee roles. */
function StoreRolePicker({ organizationId, store, isPlatformOwner, value, onChange }) {
    const load = useCallback(
        () => (isPlatformOwner ? setUpStore(organizationId, store.id) : listStoreRoles(store.id)),
        [isPlatformOwner, organizationId, store.id]
    );
    const roles = useLoad(load, "Unable to load roles");

    useEffect(() => {
        // Employee is the safer default: Manager has to be chosen.
        if (!value && roles.data?.length) {
            const preset = roles.data.find((r) => r.name === "Employee") || roles.data[0];
            onChange(String(preset.id), preset.name);
        }
    }, [roles.data, value, onChange]);

    if (roles.loading) return <span className="org-muted">Loading roles…</span>;
    if (roles.error) return <span className="org-error">{roles.error}</span>;
    if (!roles.data?.length) return <span className="org-error">This store has no role yet.</span>;
    return (
        <FormField
            label={`Role in ${store.storeName}`}
            as="select"
            value={value}
            onChange={(e) => onChange(e.target.value, e.target.selectedOptions[0]?.text)}
        >
            {roles.data.map((r) => (
                <option key={r.id} value={String(r.id)}>
                    {r.name}
                </option>
            ))}
        </FormField>
    );
}

/**
 * The one "Add person" flow for customer staff: Details, Organization, Stores & roles, Review.
 * It only calls existing APIs: POST /users with the first store and role (the backend adds the
 * organization membership, store access and role), then store access and a role for each extra store.
 * The backend authorizes every call and checks the member limit.
 */
export default function AddPersonWizard({ organization, presetStoreId = null, isPlatformOwner, onClose, onDone }) {
    const [step, setStep] = useState(0);
    const [values, setValues] = useState(EMPTY);
    const [errors, setErrors] = useState({});
    const [picked, setPicked] = useState(() => (presetStoreId != null ? { [String(presetStoreId)]: "" } : {}));
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState("");
    const [roleNames, setRoleNames] = useState({});

    const loadStores = useCallback(() => listOrganizationStores(organization.id), [organization.id]);
    const stores = useLoad(loadStores, "Unable to load stores");
    const storeList = stores.data || [];
    const chosen = storeList.filter((s) => picked[String(s.id)] !== undefined);

    const set = (key) => (event) => setValues((v) => ({ ...v, [key]: event.target.value }));
    const toggleStore = (store) =>
        setPicked((current) => {
            const next = { ...current };
            if (next[String(store.id)] !== undefined) delete next[String(store.id)];
            else next[String(store.id)] = "";
            return next;
        });
    const setRole = useCallback((storeId, roleId, name) => {
        setPicked((current) => ({ ...current, [String(storeId)]: roleId }));
        setRoleNames((current) => ({ ...current, [String(storeId)]: name }));
    }, []);

    const next = () => {
        setProblem("");
        if (step === 0) {
            const found = validateUserProfileForm(values, { requirePassword: true });
            setErrors(found);
            if (Object.keys(found).length) return;
        }
        if (step === 2) {
            if (!chosen.length) return setProblem("Choose at least one store.");
            if (chosen.some((s) => !picked[String(s.id)])) return setProblem("Choose a role for every store.");
        }
        setStep((s) => s + 1);
    };

    const submit = async () => {
        setBusy(true);
        setProblem("");
        const [first, ...rest] = chosen;
        let user;
        try {
            user = await createUser(buildUserCreatePayload(values, { roleId: picked[String(first.id)], storeId: first.id }));
        } catch (error) {
            const fieldErrors = extractFieldErrors(error);
            setErrors(fieldErrors);
            setProblem(apiError(error, "Unable to add this person"));
            if (Object.keys(fieldErrors).length) setStep(0);
            setBusy(false);
            return;
        }
        const failed = [];
        for (const store of rest) {
            try {
                await grantUserStoreAccess(user.id, store.id);
                await assignRole({ userId: user.id, roleId: picked[String(store.id)], storeId: store.id });
            } catch {
                failed.push(store.storeName);
            }
        }
        toast.success(`${values.name.trim()} added`);
        if (failed.length) toast.error(`Added, but not yet set up in: ${failed.join(", ")}. Finish from that store's staff list.`);
        onDone?.(user);
    };

    const footer = (
        <>
            {step > 0 ? (
                <Button variant="secondary" onClick={() => setStep((s) => s - 1)} disabled={busy}>
                    Back
                </Button>
            ) : (
                <Button variant="secondary" onClick={onClose}>
                    Cancel
                </Button>
            )}
            {step < STEPS.length - 1 ? (
                <Button onClick={next} disabled={step === 2 && stores.loading}>
                    Next
                </Button>
            ) : (
                <Button onClick={submit} loading={busy} loadingText="Adding…">
                    Add person
                </Button>
            )}
        </>
    );

    return (
        <Dialog title="Add person" wide full onClose={busy ? undefined : onClose} footer={footer}>
            <Steps current={step} />

            {step === 0 && (
                <div className="org-form org-form--two">
                    <FormField label="Full name" value={values.name} onChange={set("name")} error={errors.name} autoComplete="off" />
                    <FormField label="Email" type="email" value={values.email} onChange={set("email")} error={errors.email} autoComplete="off" />
                    <FormField label="Phone (10 digits)" inputMode="numeric" value={values.phone} onChange={set("phone")} error={errors.phone} />
                    <FormField
                        label="Temporary password"
                        type="password"
                        value={values.password}
                        onChange={set("password")}
                        error={errors.password}
                        autoComplete="new-password"
                    />
                </div>
            )}

            {step === 1 && (
                <div className="org-stack">
                    <dl className="ui-dl">
                        <dt>Organization</dt>
                        <dd>{organization.name}</dd>
                    </dl>
                    <p className="org-muted">
                        The person joins this organization as a member. Membership counts toward the organization's member limit.
                    </p>
                </div>
            )}

            {step === 2 &&
                (stores.loading ? (
                    <LoadingState message="Loading stores…" />
                ) : stores.error ? (
                    <ErrorState message={stores.error} onRetry={stores.reload} />
                ) : !storeList.length ? (
                    <p className="ui-note">This organization has no active store yet. Add a store first.</p>
                ) : (
                    <div className="org-stack">
                        <p className="org-muted">Choose where this person works and their role in each store.</p>
                        <ul className="org-list">
                            {storeList.map((store) => {
                                const isPicked = picked[String(store.id)] !== undefined;
                                return (
                                    <li key={store.id} className="org-wizard-store">
                                        <label className="ui-check">
                                            <input type="checkbox" checked={isPicked} onChange={() => toggleStore(store)} />
                                            {store.storeName}
                                            <span className="org-muted">{store.storeCode}</span>
                                        </label>
                                        {isPicked && (
                                            <span>
                                                <StoreRolePicker
                                                    organizationId={organization.id}
                                                    store={store}
                                                    isPlatformOwner={isPlatformOwner}
                                                    value={picked[String(store.id)]}
                                                    onChange={(roleId, name) => setRole(store.id, roleId, name)}
                                                />
                                            </span>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                ))}

            {step === 3 && (
                <dl className="ui-dl">
                    <dt>Name</dt>
                    <dd>{values.name.trim()}</dd>
                    <dt>Email</dt>
                    <dd>{values.email.trim()}</dd>
                    <dt>Phone</dt>
                    <dd>{values.phone.trim()}</dd>
                    <dt>Organization</dt>
                    <dd>{organization.name}</dd>
                    <dt>Stores and roles</dt>
                    <dd>
                        {chosen.map((s) => (
                            <span key={s.id} className="ui-table__sub">
                                {s.storeName}
                                {roleNames[String(s.id)] ? ` · ${roleNames[String(s.id)]}` : ""}
                            </span>
                        ))}
                    </dd>
                </dl>
            )}

            {problem && (
                <p className="org-error" role="alert">
                    {problem}
                </p>
            )}
        </Dialog>
    );
}
