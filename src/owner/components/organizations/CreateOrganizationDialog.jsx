import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { Building2, ShieldCheck, UserRound } from "lucide-react";
import Button from "../../../components/ui/Button";
import FormField from "../../../components/ui/FormField";
import SlideOverDrawer from "../../../components/ui/SlideOverDrawer";
import api from "../../../services/api";
import {
    apiError,
    appointPrimaryAdmin,
    createOrganization,
    listPermissionCatalogue,
} from "../../../services/organizationService";
import { invalidateOwnerOrganizations } from "../../../utils/ownerWorkspace";
import {
    addOrganizationMember,
    assignRole,
    createUser,
    extractFieldErrors,
    listRoles,
} from "../../../services/userManagementService";
import SimpleField from "../simple/SimpleField";
import { buildUserCreatePayload, validateUserProfileForm } from "../users/userFormHelpers";
import PermissionGrid from "../roles/PermissionGrid";
import { words } from "../roles/roleLabels";
import "../roles/roles.css";
import "./organizations.css";

const CUSTOM_ROLE = "__custom__";

const EMPTY = {
    name: "",
    maxStores: "3",
    maxMembers: "10",
    ownerName: "",
    phone: "",
    email: "",
    password: "",
    roleName: "Organization Owner",
};

/**
 * Right-side slide-over drawer for creating a new organization directly on /owner/organizations.
 * Reuses the existing PermissionGrid UI with a single Role selector and clean Organization / Store tabs.
 */
export default function CreateOrganizationDialog({ onClose, onCreated }) {
    const [values, setValues] = useState(EMPTY);
    const [errors, setErrors] = useState({});
    const [addAdmin, setAddAdmin] = useState(false);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [createdOrg, setCreatedOrg] = useState(null);

    const [catalogue, setCatalogue] = useState([]);
    const [existingRoles, setExistingRoles] = useState([]);
    const [selectedRoleChoice, setSelectedRoleChoice] = useState(CUSTOM_ROLE);
    const [activeScopeTab, setActiveScopeTab] = useState("ORGANIZATION");
    const [permsLoading, setPermsLoading] = useState(false);
    const [permsError, setPermsError] = useState("");
    const [selectedCodes, setSelectedCodes] = useState(() => new Set());
    const [permsInitialized, setPermsInitialized] = useState(false);

    useEffect(() => {
        if (!addAdmin || permsInitialized) return;
        let cancelled = false;
        setPermsLoading(true);
        setPermsError("");
        Promise.all([
            listPermissionCatalogue(),
            listRoles().catch(() => []),
        ])
            .then(([allPerms, allRoles]) => {
                if (cancelled) return;
                const active = (Array.isArray(allPerms) ? allPerms : []).filter(
                    (p) =>
                        p &&
                        (p.active ?? p.isActive) !== false &&
                        ((p.scope === "ORGANIZATION" && !p.sensitive) || p.scope === "STORE")
                );
                setCatalogue(active);
                setSelectedCodes(new Set(active.map((p) => p.code)));

                // Collect unique active ORGANIZATION roles to select directly.
                const seen = new Set();
                const orgRoleChoices = [];
                for (const r of Array.isArray(allRoles) ? allRoles : []) {
                    if (r.scope !== "ORGANIZATION" || r.active === false) continue;
                    const key = `${String(r.name || "").trim().toLowerCase()}|${(r.permissions || []).slice().sort().join(",")}`;
                    if (seen.has(key)) continue;
                    seen.add(key);
                    orgRoleChoices.push(r);
                }
                orgRoleChoices.sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
                setExistingRoles(orgRoleChoices);
                setPermsInitialized(true);
            })
            .catch((err) => {
                if (cancelled) return;
                setPermsError(apiError(err, "Unable to load permissions list"));
            })
            .finally(() => {
                if (!cancelled) setPermsLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [addAdmin, permsInitialized]);

    const orgPerms = useMemo(
        () => catalogue.filter((p) => p.scope === "ORGANIZATION"),
        [catalogue]
    );
    const storePerms = useMemo(
        () => catalogue.filter((p) => p.scope === "STORE"),
        [catalogue]
    );
    const activeTabPerms = activeScopeTab === "ORGANIZATION" ? orgPerms : storePerms;

    const setPermissions = (codes, on) => {
        setSelectedCodes((prev) => {
            const next = new Set(prev);
            for (const code of codes) {
                if (on) next.add(code);
                else next.delete(code);
            }
            return next;
        });
    };

    const handleRoleChoice = (value) => {
        setSelectedRoleChoice(value);
        setErrors((cur) => ({ ...cur, roleName: "" }));
        if (value === CUSTOM_ROLE) {
            setValues((cur) => ({ ...cur, roleName: "" }));
            return;
        }
        const source = existingRoles.find((r) => String(r.id) === String(value));
        if (!source) return;
        const offered = new Set(catalogue.map((p) => p.code));
        const usable = (source.permissions || []).filter((code) => offered.has(code));
        setSelectedCodes(new Set(usable));
        setValues((cur) => ({ ...cur, roleName: words(source.name) }));
    };

    const orgSelectedCount = orgPerms.filter((p) => selectedCodes.has(p.code)).length;
    const storeSelectedCount = storePerms.filter((p) => selectedCodes.has(p.code)).length;

    const set = (key) => (event) => {
        const { value } = event.target;
        setValues((current) => ({ ...current, [key]: value }));
        setErrors((current) => ({ ...current, [key]: "" }));
    };

    const field = (key) => ({
        value: values[key],
        onChange: set(key),
        error: errors[key],
        disabled: busy,
    });

    const assignCustomOrgRole = async (organizationId, userId, roleName, permissionCodes) => {
        const trimmedRole = roleName.trim() || "Organization Owner";
        const allRoles = await listRoles().catch(() => []);
        const existing = (Array.isArray(allRoles) ? allRoles : []).find(
            (r) =>
                r.scope === "ORGANIZATION" &&
                String(r.organizationId) === String(organizationId) &&
                String(r.name || "").trim().toLowerCase() === trimmedRole.toLowerCase()
        );

        let roleId = existing?.id;
        if (roleId) {
            await api.put(`/access-control/roles/${roleId}`, {
                name: trimmedRole,
                scope: "ORGANIZATION",
                organizationId: Number(organizationId),
                storeId: null,
                permissions: permissionCodes,
            });
        } else {
            const createdRole = await api.post("/access-control/roles", {
                name: trimmedRole,
                scope: "ORGANIZATION",
                organizationId: Number(organizationId),
                storeId: null,
                permissions: permissionCodes,
            });
            roleId = createdRole.data?.id;
        }

        if (roleId) {
            await assignRole({ userId, roleId, storeId: null });
        }
    };

    const save = async (event) => {
        event.preventDefault();
        const found = {};

        const trimmedName = values.name.trim();
        if (trimmedName.length < 2 || trimmedName.length > 100) found.name = "Enter 2 to 100 characters";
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
            const trimmedRole = values.roleName.trim();
            if (trimmedRole.length < 2 || trimmedRole.length > 80) {
                found.roleName = "Enter 2 to 80 characters";
            }
        }

        setErrors(found);
        setError("");
        if (Object.keys(found).length) return;

        setBusy(true);
        let organization = createdOrg;
        try {
            if (!organization) {
                organization = await createOrganization({
                    name: trimmedName,
                    maxStores: Number(values.maxStores.trim()),
                    maxMembers: Number(values.maxMembers.trim()),
                });
                setCreatedOrg(organization);
                invalidateOwnerOrganizations();
            }

            if (addAdmin) {
                let stage = "creating the user account";
                try {
                    const user = await createUser(
                        buildUserCreatePayload(
                            {
                                name: values.ownerName.trim(),
                                email: values.email.trim(),
                                phone: values.phone.trim(),
                                password: values.password,
                            },
                            { roleId: null, storeId: null }
                        )
                    );
                    stage = "adding the user to the organization";
                    const member = await addOrganizationMember(organization.id, user.id);
                    stage = "appointing Organization Owner";
                    await appointPrimaryAdmin(organization.id, member.id);
                    stage = "saving role & permissions";
                    const chosen = Array.from(selectedCodes);
                    await assignCustomOrgRole(organization.id, user.id, values.roleName, chosen);
                    toast.success("Organization, Owner, and selected permissions saved");
                } catch (adminErr) {
                    const refused = extractFieldErrors(adminErr);
                    const { name, ...rest } = refused;
                    setErrors(name ? { ...rest, ownerName: name } : rest);
                    const msg = apiError(adminErr, `Failed while ${stage}`);
                    setError(`Organization "${organization.name}" was created, but ${stage} failed: ${msg}`);
                    toast.error(msg);
                    setBusy(false);
                    return;
                }
            } else {
                toast.success("Organization created");
            }

            onCreated(organization);
        } catch (requestError) {
            setError(apiError(requestError, "Unable to create organization"));
            setBusy(false);
        }
    };

    return (
        <SlideOverDrawer
            title="New organization"
            subtitle="Create the organization first. Stores are added inside it afterward."
            onClose={busy ? undefined : onClose}
            footer={
                <>
                    <span className="ui-row__grow role-muted">
                        {addAdmin ? `${selectedCodes.size} / ${catalogue.length} permissions` : ""}
                    </span>
                    <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
                    <Button type="submit" form="org-create-drawer-form" loading={busy} loadingText="Creating…">
                        {addAdmin ? "Create organization & owner" : "Create organization"}
                    </Button>
                </>
            }
        >
            <form id="org-create-drawer-form" className="drawer-stack" onSubmit={save} noValidate>
                {error && <p className="ui-field__error" role="alert">{error}</p>}

                {/* Section 1: Organization Details */}
                <section className="drawer-card">
                    <div className="drawer-card__head">
                        <span className="drawer-icon drawer-icon--blue" aria-hidden="true">
                            <Building2 size={18} />
                        </span>
                        <div>
                            <h3>Organization details</h3>
                            <p>Name and maximum limits for this customer</p>
                        </div>
                    </div>
                    <div className="sf-grid">
                        <SimpleField wide label="Organization name" maxLength={100} {...field("name")} />
                        <SimpleField label="Stores limit" inputMode="numeric" {...field("maxStores")} />
                        <SimpleField label="Members limit" inputMode="numeric" {...field("maxMembers")} />
                    </div>
                </section>

                {/* Section 2: Optional Organization Owner */}
                <section className="drawer-card">
                    <div className="drawer-card__head">
                        <span className="drawer-icon drawer-icon--indigo" aria-hidden="true">
                            <UserRound size={18} />
                        </span>
                        <div style={{ flex: 1 }}>
                            <h3>Organization Owner</h3>
                            <p>Optional — you can also assign an owner later under Members</p>
                        </div>
                    </div>

                    <label className="drawer-check">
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
                                        roleName: "",
                                    }));
                                }
                            }}
                        />
                        <span>Add Organization Owner now (optional)</span>
                    </label>

                    {addAdmin && (
                        <>
                            <div className="sf-grid">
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
                            </div>

                            {/* Section 3: Existing Role Selector & Organization/Store Tabs */}
                            <div className="ui-stack">
                                <div className="drawer-perms__head">
                                    <ShieldCheck size={16} aria-hidden="true" />
                                    <span>Role &amp; permissions:</span>
                                    <span className="drawer-role-badge">{values.roleName.trim() || "Custom Role"}</span>
                                </div>

                                <div className="ui-inline-form">
                                    <FormField
                                        label="Select role"
                                        as="select"
                                        value={selectedRoleChoice}
                                        disabled={busy}
                                        onChange={(e) => handleRoleChoice(e.target.value)}
                                    >
                                        {existingRoles.map((r) => (
                                            <option key={r.id} value={String(r.id)}>
                                                {words(r.name)} ({(r.permissions || []).length})
                                            </option>
                                        ))}
                                        <option value={CUSTOM_ROLE}>+ Create custom role</option>
                                    </FormField>
                                    <FormField
                                        label="Role name"
                                        value={values.roleName}
                                        maxLength={80}
                                        disabled={busy}
                                        error={errors.roleName}
                                        onChange={set("roleName")}
                                        placeholder="For example, Organization Owner"
                                    />
                                </div>

                                {permsLoading && <p className="ui-block__hint">Loading permissions…</p>}
                                {permsError && <p className="ui-field__error" role="alert">{permsError}</p>}

                                {!permsLoading && !permsError && (
                                    <div className="ui-stack">
                                        <div className="drawer-perms__bar">
                                            <div className="drawer-perms__tabs" role="tablist" aria-label="Permission scope">
                                                <button
                                                    type="button"
                                                    role="tab"
                                                    aria-selected={activeScopeTab === "ORGANIZATION"}
                                                    className={`drawer-perms__tab${activeScopeTab === "ORGANIZATION" ? " is-active" : ""}`}
                                                    onClick={() => setActiveScopeTab("ORGANIZATION")}
                                                >
                                                    Organization
                                                    <span className="drawer-perms__count">{orgSelectedCount}/{orgPerms.length}</span>
                                                </button>
                                                <button
                                                    type="button"
                                                    role="tab"
                                                    aria-selected={activeScopeTab === "STORE"}
                                                    className={`drawer-perms__tab${activeScopeTab === "STORE" ? " is-active" : ""}`}
                                                    onClick={() => setActiveScopeTab("STORE")}
                                                >
                                                    Store
                                                    <span className="drawer-perms__count">{storeSelectedCount}/{storePerms.length}</span>
                                                </button>
                                            </div>

                                            <div className="ui-row">
                                                <Button
                                                    small
                                                    variant="secondary"
                                                    disabled={busy}
                                                    onClick={() => setPermissions(activeTabPerms.map((p) => p.code), true)}
                                                >
                                                    Select all
                                                </Button>
                                                <Button
                                                    small
                                                    variant="secondary"
                                                    disabled={busy}
                                                    onClick={() => setPermissions(activeTabPerms.map((p) => p.code), false)}
                                                >
                                                    Clear all
                                                </Button>
                                            </div>
                                        </div>

                                        <PermissionGrid
                                            permissions={activeTabPerms}
                                            selected={[...selectedCodes]}
                                            onToggle={(code) => setPermissions([code], !selectedCodes.has(code))}
                                            onToggleModule={setPermissions}
                                            showCodes={false}
                                        />
                                    </div>
                                )}

                                <p className="drawer-perms__note">
                                    Only highlighted permissions are granted. Store permissions still respect any permission disabled by the Platform Owner per store.
                                </p>
                            </div>
                        </>
                    )}
                </section>
            </form>
        </SlideOverDrawer>
    );
}
