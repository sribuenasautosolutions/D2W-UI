import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Building2, Check, LoaderCircle, Store, UserRound } from "lucide-react";
import Button from "../../components/ui/Button";
import { apiError } from "../../services/organizationService";
import { NO_PERSON, setUpCompany, setupSteps } from "../../services/companySetupService";
import { extractFieldErrors } from "../../services/userManagementService";
import SimpleField from "../components/simple/SimpleField";
import StoreOwnerChoice from "../components/simple/StoreOwnerChoice";
import { placeHint, storeProblems } from "../components/simple/storeRules";
import usePincode from "../components/simple/usePincode";
import { validateUserProfileForm } from "../components/users/userFormHelpers";
import "../components/organizations/organizations.css";

const EMPTY = {
    companyName: "", ownerName: "", phone: "", email: "", password: "",
    gstno: "", pincode: "", address: "", storeName: "", maxStores: "3", maxMembers: "10",
};

const OWNERS = [
    { id: "admin", title: "Same as the Organization Admin", note: "One person does both" },
    { id: "new", title: "A different person", note: "Gets a sign-in for this store only" },
];

function Group({ icon: Icon, tone, title, children }) {
    return (
        <section className="s-group">
            <h2><span className={`tint tint--${tone}`}><Icon size={20} aria-hidden="true" /></span>{title}</h2>
            <div className="sf-grid">{children}</div>
        </section>
    );
}

/** Company, its owner and its first store on one page. See companySetupService for the calls. */
export default function NewCompanyPage() {
    const navigate = useNavigate();
    const [values, setValues] = useState(EMPTY);
    const [errors, setErrors] = useState({});
    const [ownerKind, setOwnerKind] = useState("admin");
    const [person, setPerson] = useState(NO_PERSON);
    const [personErrors, setPersonErrors] = useState({});
    const otherOwner = ownerKind === "new";
    const steps = setupSteps(otherOwner);
    const [problem, setProblem] = useState("");
    const [step, setStep] = useState("");
    const [finished, setFinished] = useState(false);
    const done = useRef({});
    const [ready, setReady] = useState({});
    const place = usePincode(values.pincode);

    const set = (key) => (event) => {
        const { value } = event.target;
        setValues((v) => ({ ...v, [key]: value }));
        setErrors((e) => ({ ...e, [key]: "" }));
    };
    const busy = Boolean(step);
    // What is already saved cannot be changed here any more.
    const field = (key, savedWith) => ({ value: values[key], onChange: set(key), error: errors[key], disabled: busy || ready[savedWith] === true });

    const check = () => {
        const { name, ...person } = validateUserProfileForm(
            { name: values.ownerName, email: values.email, phone: values.phone, password: values.password },
            { requirePassword: true }
        );
        const found = { ...person, ...storeProblems(values, place) };
        if (name) found.ownerName = name;
        const length = values.companyName.trim().length;
        if (length < 2 || length > 100) found.companyName = "Enter 2 to 100 characters";
        const storeLength = values.storeName.trim().length;
        if (storeLength < 2 || storeLength > 100) found.storeName = "Enter 2 to 100 characters";
        for (const key of ["maxStores", "maxMembers"]) {
            if (!/^[1-9]\d*$/.test(values[key].trim())) found[key] = "Enter a number, 1 or more";
        }
        if (otherOwner && values.maxMembers.trim() === "1") found.maxMembers = "Enter 2 or more: the admin and the store owner";
        return found;
    };

    const checkPerson = () => {
        if (!otherOwner) return {};
        const found = validateUserProfileForm(person, { requirePassword: true });
        if (!found.email && person.email.trim().toLowerCase() === values.email.trim().toLowerCase()) found.email = "The Organization Admin uses this email";
        if (!found.phone && person.phone.trim() === values.phone.trim()) found.phone = "The Organization Admin uses this phone";
        return found;
    };

    const submit = async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const found = check();
        const wrong = checkPerson();
        setErrors(found);
        setPersonErrors(wrong);
        setProblem("");
        if (Object.keys(found).length || Object.keys(wrong).length) {
            requestAnimationFrame(() => form.querySelector("[aria-invalid]")?.focus());
            return;
        }
        try {
            await setUpCompany({ ...values, district: place.district, state: place.state, person: otherOwner ? person : null }, done.current, (id) => {
                setStep(id);
                setReady(readySteps(done.current));
            });
            setFinished(true);
        } catch (error) {
            if (error.step === "person") setPersonErrors(extractFieldErrors(error));
            const refused = error.step === "account" ? extractFieldErrors(error) : {};
            const { name, ...rest } = refused;
            setErrors(name ? { ...rest, ownerName: name } : rest);
            const label = steps.find((s) => s.id === error.step)?.label || "Setup";
            setProblem(`${label}: ${error.setupMessage || apiError(error, "This step did not finish")}`);
        } finally {
            setReady(readySteps(done.current));
            setStep("");
        }
    };

    if (finished) return <Finished done={done.current} email={values.email.trim()} />;

    const started = Object.keys(ready).length > 0;
    return (
        <div className="ui-page simple">
            <header className="s-band">
                <Link to="/owner/organizations" className="org-back"><ArrowLeft size={16} aria-hidden="true" /> Organizations</Link>
                <h1>New organization</h1>
                <p>Fill this one page. Everything else is set up for you.</p>
            </header>

            <form className="s-two" onSubmit={submit} noValidate>
                <div className="s-sheet s-form">
                    <Group icon={Building2} tone="blue" title="Organization">
                        <SimpleField wide label="Organization name" maxLength={100} {...field("companyName", "company")} />
                    </Group>
                    <Group icon={UserRound} tone="violet" title="Organization Admin">
                        <SimpleField label="Full name" maxLength={80} {...field("ownerName", "account")} />
                        <SimpleField label="Phone" inputMode="numeric" maxLength={10} hint="10 digits" {...field("phone", "account")} />
                        <SimpleField label="Email" type="email" hint="Used to sign in" {...field("email", "account")} />
                        <SimpleField label="Temporary password" type="password" hint="8 or more, with A, a, 1 and a symbol" {...field("password", "account")} autoComplete="new-password" />
                    </Group>
                    <Group icon={Store} tone="green" title="First store">
                        <SimpleField wide label="Store name" maxLength={100} hint="For example: Hitech City branch" {...field("storeName", "store")} />
                        <SimpleField label="GST number" maxLength={15} hint="15 letters and numbers" {...field("gstno", "store")} />
                        <SimpleField label="Pincode" inputMode="numeric" maxLength={6} hint={placeHint(place)} {...field("pincode", "store")} />
                        <SimpleField wide label="Address" maxLength={250} {...field("address", "store")} />
                        <StoreOwnerChoice
                            options={OWNERS}
                            kind={ownerKind}
                            onKind={(id) => { setOwnerKind(id); setPersonErrors({}); }}
                            person={person}
                            onPerson={(key, value) => {
                                setPerson((p) => ({ ...p, [key]: value }));
                                setPersonErrors((e) => ({ ...e, [key]: "" }));
                            }}
                            errors={personErrors}
                            disabled={busy || ready.store === true}
                            personSaved={Boolean(ready.person)}
                        />
                    </Group>
                </div>

                <aside className="s-stack s-side">
                    <section className="sc sc--done" aria-live="polite">
                        <h2>{busy || started ? "Setting up" : "Done for you"}</h2>
                        <ul>
                            {steps.map((s) => (
                                <li key={s.id} className={(busy || started) && !ready[s.id] ? "is-waiting" : undefined}>
                                    {step === s.id ? <LoaderCircle size={18} className="s-spin" aria-hidden="true" /> : <Check size={18} aria-hidden="true" />}
                                    {s.label}
                                </li>
                            ))}
                        </ul>
                    </section>
                    <details className="s-more" open={errors.maxStores || errors.maxMembers ? true : undefined}>
                        <summary>Limit: {values.maxStores || "0"} stores, {values.maxMembers || "0"} people</summary>
                        <div className="sf-grid">
                            <SimpleField label="Stores" inputMode="numeric" {...field("maxStores", "company")} />
                            <SimpleField label="People" inputMode="numeric" {...field("maxMembers", "company")} />
                        </div>
                    </details>
                    {problem && (
                        <div className="s-problem" role="alert">
                            <p>{problem}</p>
                            {started && <p>The finished steps are saved. Correct this and press Continue.</p>}
                        </div>
                    )}
                    <Button type="submit" className="s-big" loading={busy} loadingText="Setting up…">{started ? "Continue" : "Create organization"}</Button>
                    {started && !busy && (
                        <Button variant="secondary" onClick={() => navigate(`/owner/organizations/${done.current.organization.id}/stores`)}>Finish later</Button>
                    )}
                </aside>
            </form>
        </div>
    );
}

const readySteps = (done) => ({
    ...Object.fromEntries(setupSteps(true).filter((s) => done[`${s.id}Ready`]).map((s) => [s.id, true])),
    // The account exists even when a later part of its step failed.
    ...(done.storeOwner && { person: Boolean(done.storeOwner) }),
});

function Finished({ done, email }) {
    const base = `/owner/organizations/${done.organization.id}`;
    return (
        <div className="ui-page simple s-finish">
            <header className="s-band s-band--green">
                <i className="tint tint--green"><Check size={22} aria-hidden="true" /></i>
                <h1>{done.organization.name} is ready</h1>
                <p>{done.user.name} can sign in with {email}</p>
                {done.storeOwner && <p>{done.storeOwner.name} runs {done.store.storeName} and can sign in with {done.storeOwner.email}</p>}
            </header>
            <h2>What next?</h2>
            <div className="s-actions">
                <Link className="sa sa--purple" to={`${base}/members?add=1`}><UserRound size={28} aria-hidden="true" /><b>Add staff</b></Link>
                <Link className="sa sa--green" to={`${base}/stores?add=1`}><Store size={28} aria-hidden="true" /><b>Another store</b></Link>
                <Link className="sa sa--blue" to={`${base}/stores`}><Building2 size={28} aria-hidden="true" /><b>Open it</b></Link>
            </div>
        </div>
    );
}
