import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import Button from "../../../components/ui/Button";
import FormField from "../../../components/ui/FormField";
import useConfirm from "../../../components/ui/useConfirm";
import { ErrorState, TableSkeleton } from "../../../components/ui/StateViews";
import {
    addPlatformAdminRole,
    authorizePlatformAdmin,
    describePlatformAdminError,
    getAssignableRoles,
    getPlatformAdmin,
    grantPlatformAdminScope,
    listOrganizationsForScopes,
    listScopeStoreOptions,
    reactivatePlatformAdmin,
    revokePlatformAdmin,
    revokePlatformAdminRole,
    revokePlatformAdminScope,
    setAppointmentDelegation,
    suspendPlatformAdmin,
} from "../../../services/platformAdminService";
import useLoad from "../organizations/useLoad";
import StatusBadge from "../platformAdmins/StatusBadge";
import { formatRoleName } from "../platformAdmins/formatRoleName";

function Block({ title, hint, children }) {
    return (
        <section className="ui-block">
            <h3 className="ui-block__title">{title}</h3>
            {hint && <p className="ui-block__hint">{hint}</p>}
            {children}
        </section>
    );
}

/** Organization first, then either all of it or one of its stores. */
function AddCoverage({ organizations, busy, onAdd }) {
    const [organizationId, setOrganizationId] = useState("");
    const [storeId, setStoreId] = useState("");
    const [options, setOptions] = useState({ organizationId: "", stores: [], error: "" });

    useEffect(() => {
        if (!organizationId) return undefined;
        let live = true;
        listScopeStoreOptions(organizationId).then(
            (stores) => live && setOptions({ organizationId, stores: stores || [], error: "" }),
            (error) => live && setOptions({ organizationId, stores: [], error: describePlatformAdminError(error).message })
        );
        return () => {
            live = false;
        };
    }, [organizationId]);

    const stores = options.organizationId === organizationId ? options.stores : [];

    const add = async () => {
        const done = await onAdd(Number(organizationId), storeId ? Number(storeId) : null);
        if (done) {
            setOrganizationId("");
            setStoreId("");
        }
    };

    return (
        <div className="ui-inline-form">
            <FormField
                label="Organization"
                as="select"
                value={organizationId}
                disabled={busy}
                onChange={(e) => {
                    setOrganizationId(e.target.value);
                    setStoreId("");
                }}
            >
                <option value="">Select</option>
                {organizations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </FormField>
            <FormField
                label="Covers"
                as="select"
                value={storeId}
                disabled={busy || !organizationId}
                error={options.organizationId === organizationId ? options.error : ""}
                onChange={(e) => setStoreId(e.target.value)}
            >
                <option value="">All its stores, including new ones</option>
                {stores.map((s) => <option key={s.id} value={s.id}>Only {s.name}</option>)}
            </FormField>
            <Button disabled={busy || !organizationId} onClick={add}>Add</Button>
        </div>
    );
}

/**
 * Platform Admin management for one user. Platform Owner only: the drawer renders it for nobody else
 * and the backend rejects everyone else. Every change is reloaded from the backend.
 */
export default function PlatformAccessPanel({ user, onChanged }) {
    const [confirm, confirmDialog] = useConfirm();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [canAppoint, setCanAppoint] = useState(false);
    const [roleId, setRoleId] = useState("");

    const current = user.platformAdmin && user.platformAdmin.status !== "REVOKED" ? user.platformAdmin : null;
    const id = current?.authorizationId ?? null;

    const load = useCallback(async () => {
        if (id == null) return null;
        const detail = await getPlatformAdmin(id);
        // Roles and scopes can only be changed while the authorization is active.
        const active = detail.summary.status === "ACTIVE";
        const [roles, organizations] = active
            ? await Promise.all([getAssignableRoles(id), listOrganizationsForScopes()])
            : [[], []];
        return { ...detail, assignableRoles: roles || [], organizations: (organizations || []).filter((o) => o.isActive) };
    }, [id]);
    const { data, loading, error: loadError, reload } = useLoad(load, "Unable to load platform access");

    const run = async (request, success, question) => {
        if (question && !(await confirm(question))) return false;
        setBusy(true);
        setError("");
        try {
            await request();
            toast.success(success);
            reload();
            await onChanged();
            return true;
        } catch (requestError) {
            setError(describePlatformAdminError(requestError).message);
            return false;
        } finally {
            setBusy(false);
        }
    };

    const errorLine = error && <p className="ui-field__error" role="alert">{error}</p>;

    if (!current) {
        if (user.platformOwner) return <p className="ui-block__hint">The Platform Owner already has full platform access</p>;
        return (
            <div className="ui-stack">
                <Block
                    title="No platform access"
                    hint="Platform access lets this person help run the platform. It is separate from store access."
                >
                    {!user.active && <p className="ui-block__hint">Activate the account first</p>}
                    <label className="ui-check">
                        <input type="checkbox" checked={canAppoint} onChange={(e) => setCanAppoint(e.target.checked)} />
                        Can appoint organization admins
                    </label>
                    <div>
                        <Button
                            loading={busy}
                            disabled={!user.active}
                            onClick={() =>
                                run(() => authorizePlatformAdmin(user.id, canAppoint), "Platform access given", {
                                    title: `Give ${user.name} platform access?`,
                                    message: "Add roles, then the organizations or stores they may work with.",
                                    confirmLabel: "Give access",
                                })
                            }
                        >
                            Give platform access
                        </Button>
                    </div>
                </Block>
                {errorLine}
                {confirmDialog}
            </div>
        );
    }

    if (loading) return <TableSkeleton rows={4} />;
    if (loadError) return <ErrorState message={loadError} onRetry={reload} />;

    const { summary, systemRoles = [], organizationScopes = [], storeScopes = [], assignableRoles, organizations } = data;
    const active = summary.status === "ACTIVE";
    const suspended = summary.status === "SUSPENDED";
    const appoints = summary.canAppointOrgAdmins === true;
    const email = summary.user?.email || user.email;
    const activeRoles = systemRoles.filter((r) => r.active);
    const assigned = new Set(activeRoles.map((r) => r.roleId));
    const rolesToOffer = assignableRoles.filter((r) => !assigned.has(r.id));
    const coverage = [
        ...organizationScopes.map((s) => ({
            ...s,
            label: s.organizationName,
            kind: "All stores",
            warning: `Removes access to ${s.organizationName} and all of its stores. The user is signed out.`,
        })),
        ...storeScopes.map((s) => ({
            ...s,
            label: s.storeName,
            kind: `Store in ${s.organizationName}`,
            warning: `Removes access to ${s.storeName}. The user is signed out.`,
        })),
    ];

    return (
        <div className="ui-stack">
            <Block title="Access" hint={suspended ? "Suspended: reactivate to change roles, coverage or appointments" : null}>
                <div className="ui-row">
                    <StatusBadge status={summary.status} />
                    <span className="ui-row__grow" />
                    {active && (
                        <Button
                            small
                            variant="secondary"
                            disabled={busy}
                            onClick={() =>
                                run(() => suspendPlatformAdmin(id), "Platform access suspended", {
                                    title: "Suspend platform access?",
                                    message: "Blocks all platform access now and signs the user out. Roles and coverage are kept.",
                                    confirmLabel: "Suspend",
                                })
                            }
                        >
                            Suspend
                        </Button>
                    )}
                    {suspended && (
                        <Button
                            small
                            variant="secondary"
                            disabled={busy}
                            onClick={() =>
                                run(() => reactivatePlatformAdmin(id), "Platform access reactivated", {
                                    title: "Reactivate platform access?",
                                    message: "Its roles and coverage take effect again.",
                                    confirmLabel: "Reactivate",
                                })
                            }
                        >
                            Reactivate
                        </Button>
                    )}
                    <Button
                        small
                        variant="danger"
                        disabled={busy || !email}
                        onClick={() =>
                            run(() => revokePlatformAdmin(id), "Platform access revoked", {
                                title: "Revoke platform access permanently?",
                                message: "Ends this access with its roles and coverage. It cannot be reactivated. History is kept.",
                                confirmLabel: "Revoke permanently",
                                danger: true,
                                requireText: email,
                            })
                        }
                    >
                        Revoke
                    </Button>
                </div>
                <label className="ui-check">
                    <input
                        type="checkbox"
                        checked={appoints}
                        disabled={busy || !active}
                        onChange={() =>
                            run(
                                () => setAppointmentDelegation(id, !appoints),
                                appoints ? "Appointments turned off" : "Appointments turned on",
                                {
                                    title: appoints ? "Stop allowing admin appointments?" : "Allow admin appointments?",
                                    message: appoints
                                        ? "They can no longer appoint organization admins, and are signed out."
                                        : "They may appoint organization admins in the organizations they cover.",
                                    confirmLabel: appoints ? "Turn off" : "Turn on",
                                }
                            )
                        }
                    />
                    Can appoint organization admins
                </label>
            </Block>

            <Block title="Platform roles" hint={activeRoles.length ? null : "No roles yet, so no platform permissions"}>
                <ul className="ui-rows">
                    {activeRoles.map((role) => (
                        <li key={role.assignmentId}>
                            <span className="ui-row__grow">{formatRoleName(role.roleName)}</span>
                            <Button
                                small
                                variant="secondary"
                                disabled={busy || !active}
                                onClick={() => run(() => revokePlatformAdminRole(id, role.assignmentId), "Role removed")}
                            >
                                Remove
                            </Button>
                        </li>
                    ))}
                </ul>
                {active && (
                    <div className="ui-inline-form">
                        <FormField label="Add a role" as="select" value={roleId} disabled={busy} onChange={(e) => setRoleId(e.target.value)}>
                            <option value="">{rolesToOffer.length ? "Select" : "No more roles to add"}</option>
                            {rolesToOffer.map((r) => <option key={r.id} value={r.id}>{formatRoleName(r.name)}</option>)}
                        </FormField>
                        <Button
                            disabled={busy || !roleId}
                            onClick={async () => {
                                if (await run(() => addPlatformAdminRole(id, Number(roleId)), "Role added")) setRoleId("");
                            }}
                        >
                            Add
                        </Button>
                    </div>
                )}
            </Block>

            <Block title="Organizations and stores covered" hint={coverage.length ? null : "Nothing covered yet"}>
                <ul className="ui-rows">
                    {coverage.map((scope) => (
                        <li key={scope.id}>
                            <span className="ui-row__grow">
                                {scope.label}
                                <span className="ui-table__sub">
                                    {scope.kind}
                                    {(scope.organizationActive === false || scope.storeActive === false) && ", inactive"}
                                </span>
                            </span>
                            <Button
                                small
                                variant="secondary"
                                disabled={busy || !active}
                                onClick={() =>
                                    run(() => revokePlatformAdminScope(id, scope.id), "Coverage removed", {
                                        title: `Remove ${scope.label}?`,
                                        message: scope.warning,
                                        confirmLabel: "Remove",
                                        danger: true,
                                    })
                                }
                            >
                                Remove
                            </Button>
                        </li>
                    ))}
                </ul>
                {active && (
                    <AddCoverage
                        organizations={organizations}
                        busy={busy}
                        onAdd={(organizationId, storeId) =>
                            run(() => grantPlatformAdminScope(id, organizationId, storeId), "Coverage added")
                        }
                    />
                )}
            </Block>

            {errorLine}
            {confirmDialog}
        </div>
    );
}
