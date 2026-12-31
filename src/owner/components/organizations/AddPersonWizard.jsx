import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import { ShieldCheck } from "lucide-react";
import Button from "../../../components/ui/Button";
import Dialog from "../../../components/ui/Dialog";
import FormField from "../../../components/ui/FormField";
import { ErrorState, LoadingState } from "../../../components/ui/StateViews";
import api from "../../../services/api";
import { apiError, listOrganizationStores, listPermissionCatalogue } from "../../../services/organizationService";
import { listStoreRoles, setUpStore } from "../../../services/peopleSetupService";
import {
    addOrganizationMember,
    assignRole,
    createUser,
    extractFieldErrors,
    grantUserStoreAccess,
    listRoles,
} from "../../../services/userManagementService";
import SimpleField from "../simple/SimpleField";
import { buildUserCreatePayload, validateUserProfileForm } from "../users/userFormHelpers";
import PermissionGrid from "../roles/PermissionGrid";
import { words } from "../roles/roleLabels";
import useLoad from "./useLoad";
import "../roles/roles.css";
import "./organizations.css";

const CUSTOM_ROLE = "__custom__";

/**
 * Add person on one page:
 * - Organization person (no store needed): pick/create an ORGANIZATION role with exact Org & Store permissions.
 * - Store staff (when stores exist): existing flow with store job & stores checklist.
 */
export default function AddPersonWizard({
    organization,
    presetStoreId = null,
    initialMode = presetStoreId != null ? "STORE" : "ORGANIZATION",
    isPlatformOwner,
    canManageCompanyRoles = isPlatformOwner,
    onClose,
    onDone,
}) {
    const [values, setValues] = useState({ name: "", email: "", phone: "", password: "" });
    const [errors, setErrors] = useState({});
    const [personKind, setPersonKind] = useState(initialMode);
    const [picked, setPicked] = useState(() => new Set(presetStoreId != null ? [String(presetStoreId)] : []));
    const [job, setJob] = useState("");
    const [storeNewRoleName, setStoreNewRoleName] = useState("");
    const [storeNewRolePerms, setStoreNewRolePerms] = useState(() => new Set());
    const [storePermCatalogue, setStorePermCatalogue] = useState([]);
    const [storePermLoaded, setStorePermLoaded] = useState(false);
    const [rolesOf, setRolesOf] = useState({}); // store id → its roles, or { problem }
    const asked = useRef(new Set());
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState("");

    // Organization person role & permissions state
    const [orgCatalogue, setOrgCatalogue] = useState([]);
    const [orgRoles, setOrgRoles] = useState([]);
    const [roleChoice, setRoleChoice] = useState(CUSTOM_ROLE);
    const [roleName, setRoleName] = useState("Organization Member");
    const [activeScopeTab, setActiveScopeTab] = useState("ORGANIZATION");
    const [selectedCodes, setSelectedCodes] = useState(() => new Set());
    const [orgPermsLoaded, setOrgPermsLoaded] = useState(false);
    const [orgPermsLoading, setOrgPermsLoading] = useState(false);
    const [orgPermsError, setOrgPermsError] = useState("");

    const loadStores = useCallback(() => listOrganizationStores(organization.id), [organization.id]);
    const stores = useLoad(loadStores, "Unable to load stores");
    const storeList = stores.data || [];

    // If not allowed to manage company roles and stores exist, default to Store staff.
    useEffect(() => {
        if (!stores.loading && storeList.length > 0 && !canManageCompanyRoles && personKind === "ORGANIZATION") {
            setPersonKind("STORE");
        }
        if (!stores.loading && storeList.length === 0 && canManageCompanyRoles && personKind !== "ORGANIZATION") {
            setPersonKind("ORGANIZATION");
        }
    }, [stores.loading, storeList.length, canManageCompanyRoles, personKind]);

    // Load ORG + STORE permissions and existing org roles when adding a Company user.
    useEffect(() => {
        if (!canManageCompanyRoles || personKind !== "ORGANIZATION" || orgPermsLoaded) return;
        let cancelled = false;
        setOrgPermsLoading(true);
        setOrgPermsError("");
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
                setOrgCatalogue(active);

                const existing = (Array.isArray(allRoles) ? allRoles : []).filter(
                    (r) =>
                        r.scope === "ORGANIZATION" &&
                        r.active !== false &&
                        String(r.organizationId) === String(organization.id)
                );
                setOrgRoles(existing);
                if (existing.length > 0) {
                    const first = existing[0];
                    setRoleChoice(String(first.id));
                    setRoleName(words(first.name));
                    const offered = new Set(active.map((p) => p.code));
                    setSelectedCodes(new Set((first.permissions || []).filter((c) => offered.has(c))));
                } else {
                    setSelectedCodes(new Set(active.filter((p) => p.scope === "ORGANIZATION").map((p) => p.code)));
                }
                setOrgPermsLoaded(true);
            })
            .catch((err) => {
                if (cancelled) return;
                setOrgPermsError(apiError(err, "Unable to load permissions"));
            })
            .finally(() => {
                if (!cancelled) setOrgPermsLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [canManageCompanyRoles, personKind, orgPermsLoaded, organization.id]);

    // A company with one store needs no choice.
    const onlyStore = stores.data?.length === 1 ? String(stores.data[0].id) : null;
    useEffect(() => {
        if (onlyStore) setPicked(new Set([onlyStore]));
    }, [onlyStore]);

    // The owner's first use of a store also creates its Manager and Employee jobs.
    useEffect(() => {
        if (personKind !== "STORE") return;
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
    }, [picked, isPlatformOwner, organization.id, personKind]);

    const orgPerms = useMemo(() => orgCatalogue.filter((p) => p.scope === "ORGANIZATION"), [orgCatalogue]);
    const storePerms = useMemo(() => orgCatalogue.filter((p) => p.scope === "STORE"), [orgCatalogue]);
    const activeTabPerms = activeScopeTab === "ORGANIZATION" ? orgPerms : storePerms;
    const orgSelectedCount = orgPerms.filter((p) => selectedCodes.has(p.code)).length;
    const storeSelectedCount = storePerms.filter((p) => selectedCodes.has(p.code)).length;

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
        setRoleChoice(value);
        setErrors((e) => ({ ...e, roleName: "" }));
        if (value === CUSTOM_ROLE) {
            setRoleName("");
            return;
        }
        const source = orgRoles.find((r) => String(r.id) === String(value));
        if (!source) return;
        const offered = new Set(orgCatalogue.map((p) => p.code));
        setSelectedCodes(new Set((source.permissions || []).filter((c) => offered.has(c))));
        setRoleName(words(source.name));
    };

    // Load active STORE permissions once when creating a custom store role.
    useEffect(() => {
        if (personKind !== "STORE" || storePermLoaded) return;
        let cancelled = false;
        listPermissionCatalogue()
            .then((all) => {
                if (cancelled) return;
                setStorePermCatalogue(
                    (Array.isArray(all) ? all : []).filter(
                        (p) => p && (p.active ?? p.isActive) !== false && p.scope === "STORE"
                    )
                );
                setStorePermLoaded(true);
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, [personKind, storePermLoaded]);

    const chosen = storeList.filter((s) => picked.has(String(s.id)));
    const loaded = chosen.map((s) => rolesOf[String(s.id)]);
    const jobsLoading = loaded.some((roles) => !roles);
    const jobProblem = loaded.find((roles) => roles?.problem)?.problem;
    const lists = loaded.filter(Array.isArray);
    // Only real roles that exist in every chosen store. No hardcoded Manager/Employee fallback.
    const jobs = lists.length
        ? lists[0].map((r) => r.name).filter((name) => lists.every((roles) => roles.some((r) => r.name === name)))
        : [];
    const roleIn = (store) => rolesOf[String(store.id)]?.find?.((r) => r.name === job);
    const creatingNewStoreRole = job === CUSTOM_ROLE;
    const setNewStorePerms = (codes, on) => {
        setStoreNewRolePerms((prev) => {
            const next = new Set(prev);
            for (const c of codes) {
                if (on) next.add(c);
                else next.delete(c);
            }
            return next;
        });
    };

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

    const submitOrgPerson = async () => {
        const found = validateUserProfileForm(values, { requirePassword: true });
        if (roleName.trim().length < 2 || roleName.trim().length > 80) {
            found.roleName = "Enter 2 to 80 characters";
        }
        setErrors(found);
        if (Object.keys(found).length) return setProblem("");

        setBusy(true);
        setProblem("");
        try {
            const user = await createUser(buildUserCreatePayload(values, { roleId: null, storeId: null, organizationId: organization.id }));
            try {
                await addOrganizationMember(organization.id, user.id);
            } catch (err) {
                if (err?.response?.status !== 409) throw err;
            }

            const trimmedRole = roleName.trim();
            const existing = orgRoles.find((r) => String(r.name || "").trim().toLowerCase() === trimmedRole.toLowerCase());
            let roleId = existing?.id;
            const perms = [...selectedCodes];
            if (roleId) {
                await api.put(`/access-control/roles/${roleId}`, {
                    name: trimmedRole,
                    scope: "ORGANIZATION",
                    organizationId: Number(organization.id),
                    storeId: null,
                    permissions: perms,
                });
            } else {
                const created = await api.post("/access-control/roles", {
                    name: trimmedRole,
                    scope: "ORGANIZATION",
                    organizationId: Number(organization.id),
                    storeId: null,
                    permissions: perms,
                });
                roleId = created.data?.id;
            }
            if (roleId) {
                await assignRole({ userId: user.id, roleId, storeId: null });
            }
            toast.success(`${values.name.trim()} added with ${trimmedRole}`);
            onDone?.(user);
        } catch (error) {
            setErrors(extractFieldErrors(error));
            setProblem(apiError(error, "Unable to add this person"));
            setBusy(false);
        }
        return undefined;
    };

    const submit = async (event) => {
        event.preventDefault();
        if (personKind === "ORGANIZATION" && canManageCompanyRoles) {
            return submitOrgPerson();
        }
        const found = validateUserProfileForm(values, { requirePassword: true });
        setErrors(found);
        if (Object.keys(found).length) return setProblem("");
        if (!chosen.length) return setProblem("Choose at least one store.");
        if (jobProblem) return setProblem(jobProblem);
        if (creatingNewStoreRole) {
            const trimmedRole = storeNewRoleName.trim();
            if (trimmedRole.length < 2 || trimmedRole.length > 80) {
                setErrors((cur) => ({ ...cur, storeNewRoleName: "Enter 2 to 80 characters" }));
                return setProblem("");
            }
            setBusy(true);
            setProblem("");
            try {
                const user = await createUser(buildUserCreatePayload(values, { roleId: null, storeId: null, organizationId: organization.id }));
                const failed = [];
                for (const store of chosen) {
                    try {
                        await grantUserStoreAccess(user.id, store.id);
                        const existingRole = (rolesOf[String(store.id)] || []).find(
                            (r) => String(r.name || "").trim().toLowerCase() === trimmedRole.toLowerCase()
                        );
                        let roleId = existingRole?.id;
                        if (roleId) {
                            await api.put(`/access-control/roles/${roleId}`, {
                                name: trimmedRole,
                                scope: "STORE",
                                organizationId: null,
                                storeId: Number(store.id),
                                permissions: [...storeNewRolePerms],
                            });
                        } else {
                            const createdRole = await api.post("/access-control/roles", {
                                name: trimmedRole,
                                scope: "STORE",
                                organizationId: null,
                                storeId: Number(store.id),
                                permissions: [...storeNewRolePerms],
                            });
                            roleId = createdRole.data?.id;
                        }
                        if (roleId) {
                            await assignRole({ userId: user.id, roleId: Number(roleId), storeId: Number(store.id) });
                        }
                    } catch {
                        failed.push(store.storeName);
                    }
                }
                toast.success(`${values.name.trim()} added with ${trimmedRole}`);
                if (failed.length) toast.error(`Added, but not yet set up in: ${failed.join(", ")}.`);
                onDone?.(user);
            } catch (error) {
                setErrors(extractFieldErrors(error));
                setProblem(apiError(error, "Unable to add this person"));
                setBusy(false);
            }
            return undefined;
        }
        if (jobsLoading || !job || chosen.some((s) => !roleIn(s))) return setProblem("Choose a role.");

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

    const showNoStoresNotice = !stores.loading && !stores.error && !storeList.length && !canManageCompanyRoles;
    const canSubmit = !showNoStoresNotice;
    const dialogTitle = personKind === "ORGANIZATION" && canManageCompanyRoles ? "Add company user" : "Add store staff";

    return (
        <Dialog
            title={dialogTitle}
            wide
            full
            onClose={busy ? undefined : onClose}
            footer={
                <>
                    {personKind === "ORGANIZATION" && canManageCompanyRoles && (
                        <span className="ui-row__grow role-muted">{selectedCodes.size} / {orgCatalogue.length} permissions</span>
                    )}
                    <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
                    <Button type="submit" form="add-person" loading={busy} loadingText="Adding…" disabled={!canSubmit}>
                        {personKind === "ORGANIZATION" && canManageCompanyRoles ? "Add company user" : "Add store staff"}
                    </Button>
                </>
            }
        >
            {stores.loading ? <LoadingState message="Loading…" /> : stores.error ? <ErrorState message={stores.error} onRetry={stores.reload} /> : showNoStoresNotice ? (
                <p className="ui-note">{organization.name} has no store yet. Add a store first, then add the people who work there.</p>
            ) : (
                <form id="add-person" className="simple s-stack" onSubmit={submit} noValidate>
                    {canManageCompanyRoles && storeList.length > 0 && (
                        <div className="drawer-perms__tabs" role="tablist" aria-label="Person type">
                            <button
                                type="button"
                                role="tab"
                                aria-selected={personKind === "ORGANIZATION"}
                                className={`drawer-perms__tab${personKind === "ORGANIZATION" ? " is-active" : ""}`}
                                onClick={() => setPersonKind("ORGANIZATION")}
                            >
                                Company user
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={personKind === "STORE"}
                                className={`drawer-perms__tab${personKind === "STORE" ? " is-active" : ""}`}
                                onClick={() => setPersonKind("STORE")}
                            >
                                Store staff
                            </button>
                        </div>
                    )}

                    <div className="sf-grid">
                        <SimpleField label="Full name" value={values.name} onChange={set("name")} error={errors.name} />
                        <SimpleField label="Phone" inputMode="numeric" maxLength={10} hint="10 digits" value={values.phone} onChange={set("phone")} error={errors.phone} />
                        <SimpleField label="Email" type="email" hint="Used to sign in" value={values.email} onChange={set("email")} error={errors.email} />
                        <SimpleField label="Password" type="password" hint="8 or more, with A, a, 1 and a symbol" value={values.password} onChange={set("password")} error={errors.password} autoComplete="new-password" />
                    </div>

                    {personKind === "ORGANIZATION" && canManageCompanyRoles ? (
                        <div className="ui-stack">
                            <div className="drawer-perms__head">
                                <ShieldCheck size={16} aria-hidden="true" />
                                <span>Role &amp; permissions:</span>
                                <span className="drawer-role-badge">{roleName.trim() || "Custom Role"}</span>
                            </div>

                            <div className="ui-inline-form">
                                <FormField
                                    label="Select role"
                                    as="select"
                                    value={roleChoice}
                                    disabled={busy}
                                    onChange={(e) => handleRoleChoice(e.target.value)}
                                >
                                    {orgRoles.map((r) => (
                                        <option key={r.id} value={String(r.id)}>
                                            {words(r.name)} ({(r.permissions || []).length})
                                        </option>
                                    ))}
                                    <option value={CUSTOM_ROLE}>+ Create custom role</option>
                                </FormField>
                                <FormField
                                    label="Role name"
                                    value={roleName}
                                    maxLength={80}
                                    disabled={busy}
                                    error={errors.roleName}
                                    onChange={(e) => {
                                        setRoleName(e.target.value);
                                        setErrors((cur) => ({ ...cur, roleName: "" }));
                                    }}
                                    placeholder="For example, Org Manager"
                                />
                            </div>

                            {orgPermsLoading && <p className="ui-block__hint">Loading permissions…</p>}
                            {orgPermsError && <p className="ui-field__error" role="alert">{orgPermsError}</p>}

                            {!orgPermsLoading && !orgPermsError && (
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
                                            <Button small variant="secondary" disabled={busy} onClick={() => setPermissions(activeTabPerms.map((p) => p.code), true)}>
                                                Select all
                                            </Button>
                                            <Button small variant="secondary" disabled={busy} onClick={() => setPermissions(activeTabPerms.map((p) => p.code), false)}>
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
                        </div>
                    ) : (
                        <div className="ui-stack">
                            <div className="ui-inline-form">
                                <FormField
                                    label="Select store"
                                    as="select"
                                    value={chosen[0] ? String(chosen[0].id) : ""}
                                    disabled={busy}
                                    onChange={(e) => {
                                        const id = e.target.value;
                                        setPicked(id ? new Set([id]) : new Set());
                                        setJob("");
                                        setErrors((cur) => ({ ...cur, storeNewRoleName: "" }));
                                    }}
                                >
                                    <option value="">Choose a store</option>
                                    {storeList.map((store) => (
                                        <option key={store.id} value={String(store.id)}>
                                            {store.storeName}
                                        </option>
                                    ))}
                                </FormField>

                                <FormField
                                    label="Select role"
                                    as="select"
                                    value={job}
                                    disabled={busy || !chosen.length || jobsLoading}
                                    onChange={(e) => {
                                        setJob(e.target.value);
                                        if (e.target.value === CUSTOM_ROLE) {
                                            setStoreNewRolePerms(new Set());
                                        }
                                        setErrors((cur) => ({ ...cur, storeNewRoleName: "" }));
                                    }}
                                >
                                    <option value="">
                                        {!chosen.length ? "Select a store first" : jobsLoading ? "Loading roles…" : "Choose a role"}
                                    </option>
                                    {jobs.map((name) => (
                                        <option key={name} value={name}>{name}</option>
                                    ))}
                                    <option value={CUSTOM_ROLE}>+ Create new role</option>
                                </FormField>
                            </div>

                            {creatingNewStoreRole && (
                                <div className="ui-stack">
                                    <FormField
                                        label="New role name"
                                        value={storeNewRoleName}
                                        maxLength={80}
                                        disabled={busy}
                                        error={errors.storeNewRoleName}
                                        placeholder="For example, Cashier or Store Owner"
                                        onChange={(e) => {
                                            setStoreNewRoleName(e.target.value);
                                            setErrors((cur) => ({ ...cur, storeNewRoleName: "" }));
                                        }}
                                    />
                                    {storePermCatalogue.length > 0 && (
                                        <>
                                            <div className="drawer-perms__bar">
                                                <span className="role-muted">{storeNewRolePerms.size} / {storePermCatalogue.length} store permissions</span>
                                                <div className="ui-row">
                                                    <Button small variant="secondary" disabled={busy} onClick={() => setNewStorePerms(storePermCatalogue.map((p) => p.code), true)}>
                                                        Select all
                                                    </Button>
                                                    <Button small variant="secondary" disabled={busy} onClick={() => setStoreNewRolePerms(new Set())}>
                                                        Clear all
                                                    </Button>
                                                </div>
                                            </div>
                                            <PermissionGrid
                                                permissions={storePermCatalogue}
                                                selected={[...storeNewRolePerms]}
                                                onToggle={(code) => setNewStorePerms([code], !storeNewRolePerms.has(code))}
                                                onToggleModule={setNewStorePerms}
                                                showCodes={false}
                                            />
                                        </>
                                    )}
                                </div>
                            )}

                            {!creatingNewStoreRole && chosen[0] && job && (() => {
                                const selectedRoleObj = roleIn(chosen[0]);
                                if (!selectedRoleObj || !storePermCatalogue.length) return null;
                                return (
                                    <div className="ui-stack">
                                        <span className="role-muted">
                                            Permissions included in {selectedRoleObj.name} ({(selectedRoleObj.permissions || []).length} / {storePermCatalogue.length})
                                        </span>
                                        <PermissionGrid
                                            permissions={storePermCatalogue}
                                            selected={selectedRoleObj.permissions || []}
                                            showCodes={false}
                                        />
                                    </div>
                                );
                            })()}
                        </div>
                    )}
                    {(problem || (personKind === "STORE" && jobProblem)) && (
                        <p className="org-error" role="alert">{problem || jobProblem}</p>
                    )}
                </form>
            )}
        </Dialog>
    );
}
