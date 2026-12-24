import { useCallback, useRef, useState } from "react";
import toast from "react-hot-toast";
import Button from "../../../components/ui/Button";
import Dialog from "../../../components/ui/Dialog";
import { LoadingState } from "../../../components/ui/StateViews";
import { NO_PERSON, addStore, createStore } from "../../../services/companySetupService";
import { apiError, getStore, listMembers } from "../../../services/organizationService";
import { extractFieldErrors, getUserDetail } from "../../../services/userManagementService";
import useLoad from "../organizations/useLoad";
import { validateUserProfileForm } from "../users/userFormHelpers";
import SimpleField from "./SimpleField";
import StoreOwnerChoice from "./StoreOwnerChoice";
import { placeHint, storeProblems } from "./storeRules";
import usePincode from "./usePincode";

const EMPTY = { storeName: "", gstno: "", pincode: "", address: "", ownerName: "", phone: "", email: "" };

/** Owner details and GST number of the organization's first store, or its admin's own details. */
async function knownDetails(stores, admin) {
    if (stores.length) {
        const { ownerName, phone, email, gstno } = await getStore(stores[0].id);
        return { ownerName, phone, email, gstno };
    }
    return admin ? contactOf(admin.userId) : {};
}

async function contactOf(userId) {
    const { name, phone, email } = await getUserDetail(userId);
    return { ownerName: name || "", phone: phone || "", email: email || "" };
}

const contactProblems = ({ ownerName, phone, email }) => ({
    ...(ownerName.trim().length < 2 && { ownerName: "Enter the owner's name" }),
    ...(!/^\d{10}$/.test(phone.trim()) && { phone: "Enter 10 digits" }),
    ...(!/^\S+@\S+\.\S+$/.test(email.trim()) && { email: "Enter a full email address" }),
});

/**
 * Only the Platform Owner may create a store's jobs, so only they are asked who the store owner is.
 * Others save the owner's contact details, as before.
 */
function StoreForm({ organization, known, admin, people, isPlatformOwner, doneRef, onClose, onSaved }) {
    const [values, setValues] = useState(() => {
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
    const place = usePincode(values.pincode);
    const ownerKnown = Boolean(known.ownerName && known.phone && known.email);

    const field = (key) => ({
        value: values[key],
        error: errors[key],
        disabled: busy || saved.store,
        onChange: (event) => {
            const { value } = event.target;
            setValues((v) => ({ ...v, [key]: value }));
            setErrors((e) => ({ ...e, [key]: "" }));
        },
    });

    const save = async (event) => {
        event.preventDefault();
        const found = storeProblems(values, place);
        if (values.storeName.trim().length < 2) found.storeName = "Enter the store name";
        if (!isPlatformOwner) Object.assign(found, contactProblems(values));
        const wrong = !isPlatformOwner ? {}
            : kind === "new" ? validateUserProfileForm(person, { requirePassword: true })
            : kind === "existing" && !userId ? { userId: "Choose a person" } : {};
        setErrors(found);
        setPersonErrors(wrong);
        setProblem("");
        if (Object.keys(found).length || Object.keys(wrong).length) return;
        const store = { ...values, district: place.district, state: place.state };
        const done = doneRef.current;
        setBusy(true);
        try {
            if (!isPlatformOwner) {
                done.store = await createStore(organization.id, store);
            } else if (kind === "new") {
                await addStore(organization.id, { ...store, person }, done);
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
        admin && { id: "admin", title: "Same as the Organization Admin", note: admin.userName },
        { id: "new", title: "A new person", note: "Gets a sign-in for this store only" },
        people.length > 0 && { id: "existing", title: "Someone already added", note: `Choose from ${organization.name}` },
    ].filter(Boolean);
    const contactFields = (
        <div className="sf-grid">
            <SimpleField label="Store owner name" maxLength={80} {...field("ownerName")} />
            <SimpleField label="Phone" inputMode="numeric" maxLength={10} {...field("phone")} />
            <SimpleField wide label="Email" type="email" {...field("email")} />
        </div>
    );
    const started = saved.person || saved.store;

    return (
        <form className="simple s-stack" onSubmit={save} noValidate>
            <div className="sf-grid">
                <SimpleField wide label="Store name" maxLength={100} {...field("storeName")} />
                <SimpleField label="GST number" maxLength={15} hint={known.gstno ? "Copied from the first store" : "15 letters and numbers"} {...field("gstno")} />
                <SimpleField label="Pincode" inputMode="numeric" maxLength={6} hint={placeHint(place)} {...field("pincode")} />
                <SimpleField wide label="Address" maxLength={250} {...field("address")} />
            </div>
            {isPlatformOwner ? (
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
            ) : ownerKnown ? (
                <details className="s-more" open={errors.ownerName || errors.phone || errors.email ? true : undefined}>
                    <summary>Store owner: {values.ownerName}</summary>
                    {contactFields}
                </details>
            ) : contactFields}
            {problem && <p className="org-error" role="alert">{problem}</p>}
            {problem && started && <p className="org-muted">The finished steps are saved. Correct this and press Continue.</p>}
            <div className="ui-dialog__footer">
                <Button variant="secondary" onClick={onClose} disabled={busy}>{started ? "Finish later" : "Cancel"}</Button>
                <Button type="submit" loading={busy} loadingText="Adding…">{started ? "Continue" : "Add store"}</Button>
            </div>
        </form>
    );
}

export default function AddStoreDialog({ organization, stores, isPlatformOwner, onClose, onSaved }) {
    // The first list is enough: the details are only a starting point for the form.
    const [first] = useState(stores);
    const done = useRef({});
    const load = useCallback(async () => {
        const members = (await listMembers(organization.id).catch(() => [])).filter((m) => m.status === "ACTIVE");
        const admin = members.find((m) => m.isPrimaryAdmin) || null;
        const details = await knownDetails(first, admin).catch(() => ({}));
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
                    known={known.data?.details || {}}
                    admin={known.data?.admin || null}
                    people={known.data?.people || []}
                    isPlatformOwner={isPlatformOwner}
                    doneRef={done}
                    onClose={close}
                    onSaved={onSaved}
                />
            )}
        </Dialog>
    );
}
