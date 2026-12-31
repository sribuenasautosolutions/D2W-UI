import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { ArrowLeft, Building2, Check, UserRound } from "lucide-react";
import Button from "../../components/ui/Button";
import { apiError, createOrganization } from "../../services/organizationService";
import { addOrganizationAdmin } from "../../services/peopleSetupService";
import { invalidateOwnerOrganizations } from "../../utils/ownerWorkspace";
import { extractFieldErrors } from "../../services/userManagementService";
import SimpleField from "../components/simple/SimpleField";
import { validateUserProfileForm } from "../components/users/userFormHelpers";
import "../components/organizations/organizations.css";

const EMPTY = {
    companyName: "",
    maxStores: "3",
    maxMembers: "10",
    ownerName: "",
    phone: "",
    email: "",
    password: "",
};

function Group({ icon: Icon, tone, title, subtitle, children }) {
    return (
        <section className="s-group">
            <h2>
                <span className={`tint tint--${tone}`}>
                    <Icon size={20} aria-hidden="true" />
                </span>
                <span>
                    {title}
                    {subtitle && <small style={{ display: "block", fontWeight: 400, fontSize: 12, color: "var(--c-text-muted)" }}>{subtitle}</small>}
                </span>
            </h2>
            <div className="sf-grid">{children}</div>
        </section>
    );
}

/**
 * Create a new organization. Stores are added afterward inside the organization.
 * The Organization Admin section is optional and can be skipped or filled in right here.
 */
export default function NewCompanyPage() {
    const navigate = useNavigate();
    const [values, setValues] = useState(EMPTY);
    const [errors, setErrors] = useState({});
    const [addAdmin, setAddAdmin] = useState(false);
    const [problem, setProblem] = useState("");
    const [busy, setBusy] = useState(false);

    const set = (key) => (event) => {
        const { value } = event.target;
        setValues((v) => ({ ...v, [key]: value }));
        setErrors((e) => ({ ...e, [key]: "" }));
    };

    const field = (key) => ({
        value: values[key],
        onChange: set(key),
        error: errors[key],
        disabled: busy,
    });

    const submit = async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const found = {};

        const length = values.companyName.trim().length;
        if (length < 2 || length > 100) found.companyName = "Enter 2 to 100 characters";
        for (const key of ["maxStores", "maxMembers"]) {
            if (!/^[1-9]\d*$/.test(values[key].trim())) found[key] = "Enter a number, 1 or more";
        }

        if (addAdmin) {
            const { name, ...personErrs } = validateUserProfileForm(
                { name: values.ownerName, email: values.email, phone: values.phone, password: values.password },
                { requirePassword: true }
            );
            Object.assign(found, personErrs);
            if (name) found.ownerName = name;
        }

        setErrors(found);
        setProblem("");
        if (Object.keys(found).length) {
            requestAnimationFrame(() => form.querySelector("[aria-invalid]")?.focus());
            return;
        }

        setBusy(true);
        try {
            const organization = await createOrganization({
                name: values.companyName.trim(),
                maxStores: Number(values.maxStores.trim()),
                maxMembers: Number(values.maxMembers.trim()),
            });
            invalidateOwnerOrganizations();

            if (addAdmin) {
                try {
                    await addOrganizationAdmin(organization.id, {
                        name: values.ownerName.trim(),
                        email: values.email.trim(),
                        phone: values.phone.trim(),
                        password: values.password,
                    });
                    toast.success("Organization and Admin created");
                } catch (adminErr) {
                    const refused = extractFieldErrors(adminErr);
                    const { name, ...rest } = refused;
                    setErrors(name ? { ...rest, ownerName: name } : rest);
                    toast.success("Organization created — you can add the Admin inside the organization");
                    navigate(`/owner/organizations/${organization.id}/members`);
                    return;
                }
            } else {
                toast.success("Organization created");
            }

            navigate(`/owner/organizations/${organization.id}/stores`);
        } catch (error) {
            setProblem(apiError(error, "Unable to create organization"));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="ui-page simple">
            <header className="s-band">
                <Link to="/owner/organizations" className="org-back">
                    <ArrowLeft size={16} aria-hidden="true" /> Organizations
                </Link>
                <h1>New organization</h1>
                <p>Create the organization first. Add its admin now (optional) or later, and add stores inside the organization.</p>
            </header>

            <form className="s-two" onSubmit={submit} noValidate>
                <div className="s-sheet s-form">
                    <Group icon={Building2} tone="blue" title="Organization">
                        <SimpleField wide label="Organization name" maxLength={100} {...field("companyName")} />
                    </Group>

                    <Group
                        icon={UserRound}
                        tone="violet"
                        title="Organization Admin"
                        subtitle="Optional — you can also add the admin later under People"
                    >
                        <label
                            style={{
                                gridColumn: "1 / -1",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 8,
                                fontSize: 14,
                                fontWeight: 500,
                                cursor: "pointer",
                            }}
                        >
                            <input
                                type="checkbox"
                                checked={addAdmin}
                                disabled={busy}
                                onChange={(e) => {
                                    setAddAdmin(e.target.checked);
                                    if (!e.target.checked) {
                                        setErrors((cur) => ({
                                            ...cur,
                                            ownerName: "",
                                            phone: "",
                                            email: "",
                                            password: "",
                                        }));
                                    }
                                }}
                            />
                            Add Organization Admin now (optional)
                        </label>

                        {addAdmin && (
                            <>
                                <SimpleField label="Full name" maxLength={80} {...field("ownerName")} />
                                <SimpleField label="Phone" inputMode="numeric" maxLength={10} hint="10 digits" {...field("phone")} />
                                <SimpleField label="Email" type="email" hint="Used to sign in" {...field("email")} />
                                <SimpleField
                                    label="Password"
                                    type="password"
                                    hint="8 or more, with A, a, 1 and a symbol"
                                    autoComplete="new-password"
                                    {...field("password")}
                                />
                            </>
                        )}
                    </Group>
                </div>

                <aside className="s-stack s-side">
                    <section className="sc sc--done">
                        <h2>Included</h2>
                        <ul>
                            <li>
                                <Check size={18} aria-hidden="true" />
                                Organization created
                            </li>
                            <li className={!addAdmin ? "is-waiting" : undefined}>
                                <Check size={18} aria-hidden="true" />
                                Organization Admin {addAdmin ? "(included)" : "(optional — add later)"}
                            </li>
                            <li className="is-waiting">
                                <Check size={18} aria-hidden="true" />
                                Stores (add inside the organization)
                            </li>
                        </ul>
                    </section>

                    <details className="s-more" open={Boolean(errors.maxStores || errors.maxMembers) || undefined}>
                        <summary>Limit: {values.maxStores || "0"} stores, {values.maxMembers || "0"} members</summary>
                        <div className="sf-grid">
                            <SimpleField label="Stores" inputMode="numeric" {...field("maxStores")} />
                            <SimpleField label="Members" inputMode="numeric" {...field("maxMembers")} />
                        </div>
                    </details>

                    {problem && (
                        <div className="s-problem" role="alert">
                            <p>{problem}</p>
                        </div>
                    )}

                    <Button type="submit" className="s-big" loading={busy} loadingText="Creating…">
                        {addAdmin ? "Create organization & admin" : "Create organization"}
                    </Button>
                </aside>
            </form>
        </div>
    );
}
