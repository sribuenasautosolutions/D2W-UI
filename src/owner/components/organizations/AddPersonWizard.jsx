import { useCallback, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import Button from "../../../components/ui/Button";
import Dialog from "../../../components/ui/Dialog";
import { ErrorState, LoadingState } from "../../../components/ui/StateViews";
import { apiError, listOrganizationStores } from "../../../services/organizationService";
import { listStoreRoles, setUpStore } from "../../../services/peopleSetupService";
import { assignRole, createUser, extractFieldErrors, grantUserStoreAccess } from "../../../services/userManagementService";
import SimpleField from "../simple/SimpleField";
import { buildUserCreatePayload, validateUserProfileForm } from "../users/userFormHelpers";
import useLoad from "./useLoad";

const ABOUT = {
    Manager: "Runs the store: sales, stock, buying, reports and staff",
    Employee: "Sells, takes payment and checks stock",
};

/**
 * Add person on one page: details, job, stores. The calls are the same as before:
 * POST /users with the first store and role (the backend adds the membership, store access and
 * role), then store access and a role for each extra store. The backend checks the member limit.
 */
export default function AddPersonWizard({ organization, presetStoreId = null, isPlatformOwner, onClose, onDone }) {
    const [values, setValues] = useState({ name: "", email: "", phone: "", password: "" });
    const [errors, setErrors] = useState({});
    const [picked, setPicked] = useState(() => new Set(presetStoreId != null ? [String(presetStoreId)] : []));
    const [job, setJob] = useState("Employee");
    const [rolesOf, setRolesOf] = useState({}); // store id → its roles, or { problem }
    const asked = useRef(new Set());
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState("");

    const loadStores = useCallback(() => listOrganizationStores(organization.id), [organization.id]);
    const stores = useLoad(loadStores, "Unable to load stores");
    const storeList = stores.data || [];

    // A company with one store needs no choice.
    const onlyStore = stores.data?.length === 1 ? String(stores.data[0].id) : null;
    useEffect(() => {
        if (onlyStore) setPicked(new Set([onlyStore]));
    }, [onlyStore]);

    // The owner's first use of a store also creates its Manager and Employee jobs.
    useEffect(() => {
        for (const id of picked) {
            if (asked.current.has(id)) continue;
            asked.current.add(id);
            (isPlatformOwner ? setUpStore(organization.id, id) : listStoreRoles(id)).then(
                (roles) => setRolesOf((all) => ({ ...all, [id]: roles })),
                (error) => {
                    asked.current.delete(id);
                    setRolesOf((all) => ({ ...all, [id]: { problem: error.setupMessage || apiError(error, "Unable to load the jobs") } }));
                }
            );
        }
    }, [picked, isPlatformOwner, organization.id]);

    const chosen = storeList.filter((s) => picked.has(String(s.id)));
    const loaded = chosen.map((s) => rolesOf[String(s.id)]);
    const jobsLoading = loaded.some((roles) => !roles);
    const jobProblem = loaded.find((roles) => roles?.problem)?.problem;
    const lists = loaded.filter(Array.isArray);
    // Only jobs that exist in every chosen store can be given in one go.
    const jobs = lists.length
        ? lists[0].map((r) => r.name).filter((name) => lists.every((roles) => roles.some((r) => r.name === name)))
        : ["Manager", "Employee"];
    const roleIn = (store) => rolesOf[String(store.id)]?.find?.((r) => r.name === job);

    const set = (key) => (event) => {
        const { value } = event.target;
        setValues((v) => ({ ...v, [key]: value }));
        setErrors((e) => ({ ...e, [key]: "" }));
    };
    const toggle = (id) =>
        setPicked((current) => {
            const next = new Set(current);
            if (!next.delete(id)) next.add(id);
            return next;
        });

    const submit = async (event) => {
        event.preventDefault();
        const found = validateUserProfileForm(values, { requirePassword: true });
        setErrors(found);
        if (Object.keys(found).length) return setProblem("");
        if (!chosen.length) return setProblem("Choose at least one store.");
        if (jobProblem) return setProblem(jobProblem);
        if (jobsLoading || chosen.some((s) => !roleIn(s))) return setProblem("Choose a job.");

        setBusy(true);
        setProblem("");
        const [first, ...rest] = chosen;
        let user;
        try {
            user = await createUser(buildUserCreatePayload(values, { roleId: roleIn(first).id, storeId: first.id }));
        } catch (error) {
            setErrors(extractFieldErrors(error));
            setProblem(apiError(error, "Unable to add this person"));
            setBusy(false);
            return undefined;
        }
        const failed = [];
        for (const store of rest) {
            try {
                await grantUserStoreAccess(user.id, store.id);
                await assignRole({ userId: user.id, roleId: roleIn(store).id, storeId: store.id });
            } catch {
                failed.push(store.storeName);
            }
        }
        toast.success(`${values.name.trim()} added`);
        if (failed.length) toast.error(`Added, but not yet set up in: ${failed.join(", ")}. Finish from that store's staff list.`);
        onDone?.(user);
        return undefined;
    };

    return (
        <Dialog
            title="Add person"
            wide
            full
            onClose={busy ? undefined : onClose}
            footer={
                <>
                    <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
                    <Button type="submit" form="add-person" loading={busy} loadingText="Adding…" disabled={!storeList.length}>Add person</Button>
                </>
            }
        >
            {stores.loading ? <LoadingState message="Loading stores…" /> : stores.error ? <ErrorState message={stores.error} onRetry={stores.reload} /> : !storeList.length ? (
                <p className="ui-note">{organization.name} has no store yet. Add a store first, then add the people who work there.</p>
            ) : (
                <form id="add-person" className="simple s-stack" onSubmit={submit} noValidate>
                    <p className="org-muted">{organization.name}</p>
                    <div className="sf-grid">
                        <SimpleField label="Full name" value={values.name} onChange={set("name")} error={errors.name} />
                        <SimpleField label="Phone" inputMode="numeric" maxLength={10} hint="10 digits" value={values.phone} onChange={set("phone")} error={errors.phone} />
                        <SimpleField label="Email" type="email" hint="Used to sign in" value={values.email} onChange={set("email")} error={errors.email} />
                        <SimpleField label="Temporary password" type="password" hint="8 or more, with A, a, 1 and a symbol" value={values.password} onChange={set("password")} error={errors.password} autoComplete="new-password" />
                    </div>
                    <fieldset className="s-set">
                        <legend>Job</legend>
                        <div className="s-jobs">
                            {jobs.map((name) => (
                                <label key={name} className={job === name ? "is-on" : undefined}>
                                    <input type="radio" name="job" value={name} checked={job === name} onChange={() => setJob(name)} />
                                    <b>{name}</b>
                                    <span>{ABOUT[name] || "A job made for this store"}</span>
                                </label>
                            ))}
                        </div>
                    </fieldset>
                    <fieldset className="s-set">
                        <legend>Works at</legend>
                        {storeList.map((store) => (
                            <label key={store.id} className="s-check">
                                <input type="checkbox" checked={picked.has(String(store.id))} onChange={() => toggle(String(store.id))} />
                                {store.storeName}
                            </label>
                        ))}
                    </fieldset>
                    {(problem || jobProblem) && <p className="org-error" role="alert">{problem || jobProblem}</p>}
                </form>
            )}
        </Dialog>
    );
}
