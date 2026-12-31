import { useState } from "react";
import toast from "react-hot-toast";
import Button from "../../../components/ui/Button";
import FormField from "../../../components/ui/FormField";
import useConfirm from "../../../components/ui/useConfirm";
import {
    assignRole,
    deactivateAssignment,
    extractApiError,
    giveRoleError,
    grantUserStoreAccess,
    reactivateAssignment,
    revokeUserStoreAccess,
} from "../../../services/userManagementService";
import { formatDate } from "../../../utils/formatDate";
import { accessWithoutOldRoles, removeStoreAccessQuestion } from "../organizations/storeAccessQuestion";
import { formatRoleName } from "../platformAdmins/formatRoleName";
import { canGiveBack } from "./giveBack";

const same = (a, b) => a != null && b != null && String(a) === String(b);

/**
 * One person's stores and roles. A store comes first; its role list then holds only that store's
 * roles. Giving a role in a store the person cannot open yet also gives them access to that store.
 * The server still checks every change.
 */
export default function StoreRoleAccessPanel({
    person,
    stores,
    organizations,
    roles,
    canManageStoreAccess,
    canAssignRoles,
    canManageOrganization,
    organizationAdminOf,
    onChanged,
}) {
    const [confirm, confirmDialog] = useConfirm();
    const [storeId, setStoreId] = useState("");
    const [storeRoleId, setStoreRoleId] = useState("");
    const [organizationId, setOrganizationId] = useState("");
    const [organizationRoleId, setOrganizationRoleId] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const access = person.storeAccesses || [];
    const assignments = person.roleAssignments || [];
    const memberships = person.organizationMemberships || [];
    const roleOf = (a) => roles.find((r) => same(r.id, a.roleId));
    const roleName = (a) => formatRoleName(roleOf(a)?.name || a.roleName || `Role #${a.roleId}`);
    const storeOf = (id) => stores.find((s) => same(s.id, id));
    const storeName = (id) => storeOf(id)?.storeName || access.find((a) => same(a.storeId, id))?.storeName || `Store #${id}`;
    const organizationName = (id) =>
        organizations.find((o) => same(o.id, id))?.name ||
        memberships.find((m) => same(m.organizationId, id))?.organizationName ||
        `Organization #${id}`;
    // Without the right to manage store access the server sends no access records at all, so an empty
    // list says nothing. It still refuses a role in a store the person cannot open, and says why.
    const seesAccess = canManageStoreAccess;
    const accessTo = (id) => access.find((a) => same(a.storeId, id));
    const hasAccess = (id) => access.some((a) => a.active && same(a.storeId, id));
    const holds = (roleId) => assignments.some((a) => a.active && same(a.roleId, roleId));
    // The Platform Owner and an organization's admins reach its stores without a store access record.
    const needsNoAccess = (id) =>
        person.platformOwner === true || organizationAdminOf.some((org) => same(org, storeOf(id)?.organizationId));

    // Stores this person can use, plus any store where a role is still recorded.
    const shownStoreIds = [
        ...new Set([
            ...access.filter((a) => a.active).map((a) => String(a.storeId)),
            ...assignments.filter((a) => a.storeId != null && (a.active || hasAccess(a.storeId))).map((a) => String(a.storeId)),
        ]),
    ];
    const organizationAssignments = assignments.filter((a) => a.active && roleOf(a)?.scope === "ORGANIZATION");
    // Ended roles with no store block above to list them in, for example those of a former Organization Owner.
    const endedElsewhere = assignments.filter(
        (a) => !a.active && (a.storeId != null ? !shownStoreIds.includes(String(a.storeId)) : roleOf(a)?.scope === "ORGANIZATION" && !holds(a.roleId))
    );
    const platformAssignments = assignments.filter((a) => a.active && roleOf(a)?.scope === "SYSTEM");

    const storeChoices = stores.filter((s) => s.isActive !== false);
    const chosenStore = storeOf(storeId);
    const willGiveAccess = seesAccess && Boolean(storeId) && !hasAccess(storeId) && !needsNoAccess(storeId);
    const storeRoles = roles.filter((r) => r.scope === "STORE" && r.active && same(r.storeId, storeId) && !holds(r.id));
    // Only someone who sees this person's memberships in that organization can tell that one is missing.
    const missingMembership =
        chosenStore &&
        person.platformOwner !== true &&
        canManageOrganization(chosenStore.organizationId) &&
        !memberships.some((m) => same(m.organizationId, chosenStore.organizationId) && m.status === "ACTIVE");

    const organizationChoices = memberships.filter((m) => m.status === "ACTIVE" && !m.primaryAdmin && canManageOrganization(m.organizationId));
    const organizationRoles = roles.filter(
        (r) => r.scope === "ORGANIZATION" && r.active && same(r.organizationId, organizationId) && !holds(r.id)
    );

    const run = async (action, success, question) => {
        if (question && !(await confirm(question))) return;
        setBusy(true);
        setError("");
        let failure = "";
        try {
            await action();
            toast.success(success);
        } catch (requestError) {
            failure = requestError.step
                ? `${requestError.step} ${giveRoleError(requestError.cause)}`
                : requestError.givingRole
                    ? giveRoleError(requestError.cause)
                    : extractApiError(requestError, "That change was not saved");
        }
        // Reload even after a failure: store access may have been given before the role was refused.
        await onChanged();
        setError(failure);
        setBusy(false);
    };

    const give = () =>
        run(
            async () => {
                if (willGiveAccess) await grantUserStoreAccess(person.id, Number(storeId));
                if (storeRoleId) {
                    try {
                        await assignRole({ userId: person.id, roleId: storeRoleId, storeId });
                    } catch (cause) {
                        throw Object.assign(new Error("Role not given"), {
                            step: willGiveAccess ? `Access to ${storeName(storeId)} was given, but not the role.` : "",
                            givingRole: true,
                            cause,
                        });
                    }
                }
                setStoreRoleId("");
            },
            storeRoleId ? "Role given" : "Store access given"
        );

    const giveOrganizationRole = () =>
        run(async () => {
            await assignRole({ userId: person.id, roleId: organizationRoleId, storeId: null });
            setOrganizationRoleId("");
        }, "Role given");

    const takeRole = (a, where) =>
        run(() => deactivateAssignment(a.id), "Role removed", {
            title: `Remove ${roleName(a)} from ${person.name}?`,
            message: `They lose what this role allows in ${where}.`,
            confirmLabel: "Remove role",
            danger: true,
        });

    const takeAccess = (id) =>
        run(() => revokeUserStoreAccess(person.id, Number(id)), "Store access removed", removeStoreAccessQuestion(person.name, storeName(id)));

    const roleRow = (a, where, canTake) => (
        <li key={a.id}>
            <span className="ui-row__grow">{roleName(a)}</span>
            {canTake && <Button small variant="secondary" disabled={busy} onClick={() => takeRole(a, where)}>Remove</Button>}
        </li>
    );

    const endedOn = (a) => a.revokedAt && <span className="ui-table__sub">Ended {formatDate(a.revokedAt)}</span>;

    const giveLabel = !storeRoleId && willGiveAccess ? "Give access" : willGiveAccess ? "Give access and role" : "Give role";

    return (
        <div className="ui-stack">
            {error && <p className="ui-field__error" role="alert">{error}</p>}

            {(canManageStoreAccess || canAssignRoles) && (
                <section className="ui-block">
                    <h3 className="ui-block__title">Give a role in a store</h3>
                    <div className="ui-inline-form">
                        <FormField
                            label="Store"
                            as="select"
                            value={storeId}
                            disabled={busy}
                            onChange={(e) => {
                                setStoreId(e.target.value);
                                setStoreRoleId("");
                                setError("");
                            }}
                        >
                            <option value="">{storeChoices.length ? "Choose a store" : "No store available"}</option>
                            {storeChoices.map((s) => <option key={s.id} value={String(s.id)}>{s.storeName}</option>)}
                        </FormField>
                        {canAssignRoles && (
                            <FormField
                                label={chosenStore ? `Role in ${chosenStore.storeName}` : "Role"}
                                as="select"
                                value={storeRoleId}
                                disabled={busy || !storeId}
                                onChange={(e) => setStoreRoleId(e.target.value)}
                            >
                                <option value="">
                                    {!storeId ? "Choose a store first" : storeRoles.length ? "Choose a role" : "No other role in this store"}
                                </option>
                                {storeRoles.map((r) => <option key={r.id} value={String(r.id)}>{formatRoleName(r.name)}</option>)}
                            </FormField>
                        )}
                        <Button loading={busy} disabled={!storeId || missingMembership || (!storeRoleId && !willGiveAccess)} onClick={give}>
                            {giveLabel}
                        </Button>
                    </div>
                    {missingMembership ? (
                        <p className="ui-note ui-note--attention">
                            {person.name} is not an active member of {organizationName(chosenStore.organizationId)}. Add them on the Organizations tab first.
                        </p>
                    ) : (
                        willGiveAccess && (
                            <p className="ui-block__hint">
                                {accessTo(storeId)
                                    ? accessWithoutOldRoles(person.name)
                                    : `${person.name} cannot open ${storeName(storeId)} yet. This gives them access too.`}
                            </p>
                        )
                    )}
                </section>
            )}

            <section className="ui-stack" aria-label="Stores and roles">
                <h3 className="ui-block__title">Stores</h3>
                {!shownStoreIds.length && <p className="ui-block__hint">{person.name} has no {seesAccess ? "store access" : "role in your stores"} yet.</p>}
                {shownStoreIds.map((id) => {
                    const here = assignments.filter((a) => same(a.storeId, id));
                    const active = here.filter((a) => a.active);
                    // Taken away earlier and not given again since.
                    const earlier = here.filter((a) => !a.active && !holds(a.roleId) && roleOf(a)?.active !== false);
                    return (
                        <div key={id} className="ui-block">
                            <div className="ui-row">
                                <strong className="ui-row__grow">{storeName(id)}</strong>
                                {seesAccess && !hasAccess(id) && !needsNoAccess(id) && <span className="ui-badge ui-badge--warning">No store access</span>}
                                {canManageStoreAccess && hasAccess(id) && (
                                    <Button small variant="ghost" disabled={busy} onClick={() => takeAccess(id)}>Remove access</Button>
                                )}
                            </div>
                            {active.length ? (
                                <ul className="ui-rows">{active.map((a) => roleRow(a, storeName(id), canAssignRoles))}</ul>
                            ) : (
                                <p className="ui-block__hint">No role in this store</p>
                            )}
                            {canAssignRoles && earlier.length > 0 && (
                                <details>
                                    <summary className="ui-link">Removed earlier ({earlier.length})</summary>
                                    <ul className="ui-rows">
                                        {earlier.map((a) => (
                                            <li key={a.id}>
                                                <span className="ui-row__grow">{roleName(a)}{endedOn(a)}</span>
                                                {canGiveBack(a, accessTo(id), needsNoAccess(id)) && (
                                                    <Button small variant="secondary" disabled={busy} onClick={() => run(() => reactivateAssignment(a.id), "Role given back")}>
                                                        Give back
                                                    </Button>
                                                )}
                                            </li>
                                        ))}
                                    </ul>
                                </details>
                            )}
                        </div>
                    );
                })}
            </section>

            {(organizationAssignments.length > 0 || organizationChoices.length > 0) && (
                <section className="ui-block">
                    <h3 className="ui-block__title">Organization roles</h3>
                    <p className="ui-block__hint">These cover a whole organization, not one store.</p>
                    {organizationAssignments.length > 0 && (
                        <ul className="ui-rows">
                            {organizationAssignments.map((a) => (
                                <li key={a.id}>
                                    <span className="ui-row__grow">
                                        {roleName(a)}
                                        <span className="ui-table__sub">{organizationName(roleOf(a).organizationId)}</span>
                                    </span>
                                    {canManageOrganization(roleOf(a).organizationId) && (
                                        <Button small variant="secondary" disabled={busy} onClick={() => takeRole(a, organizationName(roleOf(a).organizationId))}>
                                            Remove
                                        </Button>
                                    )}
                                </li>
                            ))}
                        </ul>
                    )}
                    {organizationChoices.length > 0 && (
                        <div className="ui-inline-form">
                            <FormField
                                label="Organization"
                                as="select"
                                value={organizationId}
                                disabled={busy}
                                onChange={(e) => {
                                    setOrganizationId(e.target.value);
                                    setOrganizationRoleId("");
                                }}
                            >
                                <option value="">Choose an organization</option>
                                {organizationChoices.map((m) => (
                                    <option key={m.organizationId} value={String(m.organizationId)}>{organizationName(m.organizationId)}</option>
                                ))}
                            </FormField>
                            <FormField
                                label="Organization role"
                                as="select"
                                value={organizationRoleId}
                                disabled={busy || !organizationId}
                                onChange={(e) => setOrganizationRoleId(e.target.value)}
                            >
                                <option value="">
                                    {!organizationId ? "Choose an organization first" : organizationRoles.length ? "Choose a role" : "No other role here"}
                                </option>
                                {organizationRoles.map((r) => <option key={r.id} value={String(r.id)}>{formatRoleName(r.name)}</option>)}
                            </FormField>
                            <Button variant="secondary" disabled={busy || !organizationRoleId} onClick={giveOrganizationRole}>Give role</Button>
                        </div>
                    )}
                </section>
            )}

            {canAssignRoles && endedElsewhere.length > 0 && (
                <details>
                    <summary className="ui-link">Earlier roles ({endedElsewhere.length})</summary>
                    <p className="ui-block__hint">Kept as history. These give no access now.</p>
                    <ul className="ui-rows">
                        {endedElsewhere.map((a) => (
                            <li key={a.id}>
                                <span className="ui-row__grow">{roleName(a)}{endedOn(a)}</span>
                                <span className="ui-table__sub">{a.storeId != null ? storeName(a.storeId) : organizationName(roleOf(a).organizationId)}</span>
                            </li>
                        ))}
                    </ul>
                </details>
            )}

            {platformAssignments.length > 0 && (
                <p className="ui-block__hint">
                    Platform roles: {platformAssignments.map(roleName).join(", ")}. The Platform Owner changes these under Platform access.
                </p>
            )}
            {confirmDialog}
        </div>
    );
}
