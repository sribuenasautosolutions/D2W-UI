import { useCallback, useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Building2, Check, Circle, Plus, ShieldCheck, Store } from "lucide-react";
import toast from "react-hot-toast";
import Button from "../../components/ui/Button";
import { EmptyState as PageMessage, ErrorState, PageSkeleton } from "../../components/ui/StateViews";
import {
    addPlatformAdminRole,
    describePlatformAdminError,
    getAssignableRoles,
    getEffectivePermissions,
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
} from "../../services/platformAdminService";
import StatusBadge from "../components/platformAdmins/StatusBadge";
import ConfirmDialog from "../components/platformAdmins/ConfirmDialog";
import { formatDateTime } from "../components/platformAdmins/formatDateTime";
import { formatRoleName } from "../components/platformAdmins/formatRoleName";
import { initials } from "../components/simple/initials";
import "../components/organizations/organizations.css";

/*
 * One person on the platform team (Platform Owner only). Every action reloads the detail from the
 * backend; nothing is changed optimistically. The backend enforces every rule.
 */

const EVENTS = { GRANTED: "Added to the team", SUSPENDED: "Paused", REACTIVATED: "Switched on again", REVOKED: "Removed" };

/** "STORES.UPDATE" reads as "Stores: update". */
const plain = (code) => {
    const [module, action = ""] = String(code).toLowerCase().replace(/_/g, " ").split(".");
    return module.charAt(0).toUpperCase() + module.slice(1) + (action ? `: ${action}` : "");
};

const BackLink = () => (
    <Link className="org-back" to="/owner/platform-team"><ArrowLeft size={16} aria-hidden="true" /> My team</Link>
);

/** Choose an organization, then the whole company or one of its stores. */
function AddPlace({ authorizationId, disabled, onAdded }) {
    const [companies, setCompanies] = useState(null);
    const [companyId, setCompanyId] = useState("");
    const [stores, setStores] = useState(null);
    const [storeId, setStoreId] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        let live = true;
        listOrganizationsForScopes()
            .then((list) => live && setCompanies((list || []).filter((o) => o.isActive)))
            .catch((e) => live && setError(describePlatformAdminError(e).message));
        return () => { live = false; };
    }, []);

    useEffect(() => {
        setStores(null);
        setStoreId("");
        if (!companyId) return undefined;
        let live = true;
        listScopeStoreOptions(companyId)
            .then((list) => live && setStores(list || []))
            .catch((e) => live && setError(describePlatformAdminError(e).message));
        return () => { live = false; };
    }, [companyId]);

    const submit = async (event) => {
        event.preventDefault();
        setSaving(true);
        setError("");
        try {
            await grantPlatformAdminScope(authorizationId, Number(companyId), storeId ? Number(storeId) : null);
            toast.success("Added.");
            setCompanyId("");
            onAdded();
        } catch (e) {
            setError(describePlatformAdminError(e).message);
        } finally {
            setSaving(false);
        }
    };

    return (
        <form className="tm-add" onSubmit={submit}>
            <select className="ui-input" aria-label="Organization" value={companyId} disabled={disabled || !companies} onChange={(e) => setCompanyId(e.target.value)}>
                <option value="">{companies ? "Choose an organization" : "Loading organizations…"}</option>
                {(companies || []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
            {companyId && (
                <select className="ui-input" aria-label="Stores" value={storeId} disabled={disabled || !stores} onChange={(e) => setStoreId(e.target.value)}>
                    <option value="">All stores, also new ones</option>
                    {(stores || []).map((s) => <option key={s.id} value={s.id}>Only {s.name}</option>)}
                </select>
            )}
            <Button type="submit" variant="secondary" loading={saving} disabled={disabled || !companyId || !stores}><Plus size={16} aria-hidden="true" /> Add</Button>
            {error && <p className="sf__error" role="alert">{error}</p>}
        </form>
    );
}

function Row({ icon: Icon, tone, title, note, off, onRemove, busy }) {
    return (
        <li>
            <i className={`tint tint--${tone}`} aria-hidden="true"><Icon size={18} /></i>
            <span><b>{title}</b><small>{note}{off && " · Switched off, no access now"}</small></span>
            {onRemove && <Button variant="ghost" className="is-danger" disabled={busy} onClick={onRemove}>Remove</Button>}
        </li>
    );
}

function PlatformAdminDetailPage() {
    const { id } = useParams();
    const [searchParams] = useSearchParams();
    const setupMode = searchParams.get("setup") === "1";

    const [detail, setDetail] = useState(null);
    const [effective, setEffective] = useState(null);
    const [assignableRoles, setAssignableRoles] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const [actionError, setActionError] = useState({});
    const [dialog, setDialog] = useState(null);
    const [dialogError, setDialogError] = useState("");
    const [roleToAdd, setRoleToAdd] = useState("");

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const loaded = await getPlatformAdmin(id);
            setDetail(loaded);
            const [perms, roles] = await Promise.all([
                getEffectivePermissions(id).catch(() => null),
                loaded.summary.status === "ACTIVE" ? getAssignableRoles(id).catch(() => []) : Promise.resolve([]),
            ]);
            setEffective(perms);
            setAssignableRoles(roles || []);
        } catch (err) {
            const described = describePlatformAdminError(err);
            setError(described);
            if (described.kind === "network" || described.kind === "server") toast.error(described.message);
        } finally {
            setLoading(false);
        }
    }, [id]);

    useEffect(() => { load(); }, [load]);

    const runAction = async (key, fn, successMessage) => {
        setBusy(true);
        setActionError((prev) => ({ ...prev, [key]: "" }));
        try {
            await fn();
            if (successMessage) toast.success(successMessage);
            await load();
            return true;
        } catch (err) {
            setActionError((prev) => ({ ...prev, [key]: describePlatformAdminError(err).message }));
            return false;
        } finally {
            setBusy(false);
        }
    };

    const confirmDialog = async () => {
        if (!dialog) return;
        setBusy(true);
        setDialogError("");
        try {
            await dialog.action();
            toast.success(dialog.success);
            setDialog(null);
            await load();
        } catch (err) {
            setDialogError(describePlatformAdminError(err).message);
        } finally {
            setBusy(false);
        }
    };

    const openDialog = (config) => { setDialogError(""); setDialog(config); };

    if (loading && !detail) {
        return <PageSkeleton />;
    }

    if (error) {
        const missing = error.kind === "notFound";
        return (
            <div className="ui-page">
                <BackLink />
                {missing ? (
                    <PageMessage
                        title="Person not found"
                        message="Open the person from the My team list."
                    />
                ) : (
                    <ErrorState message={error.message} onRetry={error.kind === "forbidden" ? undefined : load} />
                )}
            </div>
        );
    }

    if (!detail) return null;

    const { summary, timeline = [], systemRoles = [], organizationScopes = [], storeScopes = [], scopeHistory = [] } = detail;
    const status = summary.status;
    const isActive = status === "ACTIVE";
    const isSuspended = status === "SUSPENDED";
    const isRevoked = status === "REVOKED";
    const canAppointOrgAdmins = summary.canAppointOrgAdmins === true;
    const activeRoles = systemRoles.filter((r) => r.active);
    const roleHistory = systemRoles.filter((r) => !r.active);
    const assignedRoleIds = new Set(activeRoles.map((r) => r.roleId));
    const rolesToOffer = assignableRoles.filter((r) => !assignedRoleIds.has(r.id));
    const name = summary.user?.name || "This person";
    const email = summary.user?.email || "";

    const places = [
        ...organizationScopes.map((s) => ({ ...s, title: s.organizationName || "Organization", note: "All stores, also new ones", icon: Building2, tone: "blue", off: s.organizationActive === false })),
        ...storeScopes.map((s) => ({ ...s, title: s.storeName || "Store", note: `Only this store${s.organizationName ? `, ${s.organizationName}` : ""}`, icon: Store, tone: "green", off: s.organizationActive === false || s.storeActive === false })),
    ];
    const history = [
        ...timeline.map((e, i) => ({ id: `t${i}`, text: EVENTS[e.event] || e.event, by: e.actor?.name, at: e.at })),
        ...roleHistory.map((r) => ({ id: `r${r.assignmentId}`, text: `Role taken away: ${formatRoleName(r.roleName)}`, by: r.revokedBy?.name, at: r.revokedAt })),
        ...scopeHistory.map((s) => ({ id: `s${s.id}`, text: `No longer looks after ${s.storeName || s.organizationName || "an organization"}`, by: s.revokedBy?.name, at: s.revokedAt })),
    ].sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const steps = [["Added to the team", true], ["Choose what they look after", places.length > 0], ["Give a role", activeRoles.length > 0]];

    return (
        <div className="ui-page simple">
            <BackLink />
            <header className="head">
                <div className="tm-id">
                    <i className="mono mono--big tint--blue" aria-hidden="true">{initials(name)}</i>
                    <div><h1>{name} <StatusBadge status={status} label={isSuspended ? "Paused" : isRevoked ? "Removed" : ""} /></h1><p>{email || "No email"}</p></div>
                </div>
                {!isRevoked && (
                    <div className="head__acts">
                        {isActive && (
                            <Button
                                variant="secondary"
                                disabled={busy}
                                onClick={() => openDialog({
                                    title: `Pause ${name}?`,
                                    message: "They are signed out and cannot use the platform until you switch them on again. Their organizations and roles are kept.",
                                    confirmLabel: "Pause",
                                    action: () => suspendPlatformAdmin(id),
                                    success: "Paused.",
                                })}
                            >
                                Pause access
                            </Button>
                        )}
                        {isSuspended && (
                            <Button
                                disabled={busy}
                                onClick={() => openDialog({
                                    title: `Switch ${name} on again?`,
                                    message: "They get back the same organizations and roles.",
                                    confirmLabel: "Switch on",
                                    action: () => reactivatePlatformAdmin(id),
                                    success: "Switched on.",
                                })}
                            >
                                Switch on
                            </Button>
                        )}
                        <Button
                            variant="secondary"
                            className="is-danger"
                            disabled={busy || !email}
                            onClick={() => openDialog({
                                title: `Remove ${name} for good?`,
                                message: "This ends their access, organizations and roles. It cannot be undone; you would have to add them again. The history is kept.",
                                confirmLabel: "Remove for good",
                                destructive: true,
                                requireText: email,
                                action: () => revokePlatformAdmin(id),
                                success: "Removed from the team.",
                            })}
                        >
                            Remove person
                        </Button>
                    </div>
                )}
            </header>

            {isSuspended && <p className="tm-note">Paused. Switch this person on again to change their organizations or roles.</p>}
            {isRevoked && <p className="tm-note">Removed from the team. Add them again from My team if you need them back.</p>}
            {setupMode && isActive && (
                <ul className="tm-steps" aria-label="Setup steps">
                    {steps.map(([text, done]) => <li key={text} className={done ? "is-done" : ""}>{done ? <Check size={16} aria-hidden="true" /> : <Circle size={16} aria-hidden="true" />} {text}</li>)}
                </ul>
            )}

            <div className="split">
                <div className="s-stack">
                    <section className="panel">
                        <header><h2>Looks after</h2><span>Organizations and stores this person can open</span></header>
                        {places.length ? (
                            <ul className="todo">
                                {places.map((p) => (
                                    <Row
                                        key={p.id}
                                        {...p}
                                        busy={busy}
                                        onRemove={isActive ? () => openDialog({
                                            title: `Remove ${p.title}?`,
                                            message: `${name} can no longer open ${p.title}. They are signed out.`,
                                            confirmLabel: "Remove",
                                            destructive: true,
                                            action: () => revokePlatformAdminScope(id, p.id),
                                            success: "Removed.",
                                        }) : undefined}
                                    />
                                ))}
                            </ul>
                        ) : <p className="panel__empty">Nothing yet, so they cannot see any customer.{isActive && " Add an organization below."}</p>}
                        {isActive && <AddPlace authorizationId={id} disabled={busy} onAdded={load} />}
                    </section>

                    <section className="panel">
                        <header><h2>Roles</h2><span>What this person is allowed to do</span></header>
                        {activeRoles.length ? (
                            <ul className="todo">
                                {activeRoles.map((role) => (
                                    <Row
                                        key={role.assignmentId}
                                        icon={ShieldCheck}
                                        tone="amber"
                                        title={formatRoleName(role.roleName)}
                                        note={`Given by ${role.assignedBy?.name || "the Platform Owner"}`}
                                        busy={busy}
                                        onRemove={isActive ? () => runAction("roles", () => revokePlatformAdminRole(id, role.assignmentId), "Role taken away.") : undefined}
                                    />
                                ))}
                            </ul>
                        ) : <p className="panel__empty">No role yet, so they cannot do anything.{isActive && " Choose one below."}</p>}
                        {isActive && (
                            <form
                                className="tm-add"
                                onSubmit={async (event) => {
                                    event.preventDefault();
                                    if (await runAction("roles", () => addPlatformAdminRole(id, Number(roleToAdd)), "Role given.")) setRoleToAdd("");
                                }}
                            >
                                <select className="ui-input" aria-label="Role to give" value={roleToAdd} disabled={busy || !rolesToOffer.length} onChange={(e) => setRoleToAdd(e.target.value)}>
                                    <option value="">{rolesToOffer.length ? "Choose a role" : "No more roles to give"}</option>
                                    {rolesToOffer.map((r) => <option key={r.id} value={r.id}>{formatRoleName(r.name)}</option>)}
                                </select>
                                <Button type="submit" variant="secondary" disabled={busy || !roleToAdd}><Plus size={16} aria-hidden="true" /> Add</Button>
                            </form>
                        )}
                        {actionError.roles && <p className="sf__error tm-error" role="alert">{actionError.roles}</p>}
                        <details className="tm-more">
                            <summary>{effective ? `See everything they can do (${effective.permissions?.length || 0})` : "What they can do could not be loaded"}</summary>
                            {effective && !effective.effective && <p>None of this works right now.</p>}
                            <ul>{(effective?.permissions || []).map((p) => <li key={p} title={p}>{plain(p)}</li>)}</ul>
                        </details>
                    </section>
                </div>

                <div className="s-stack">
                    <section className="panel tm-switch">
                        <header><h2>Add Organization Admins</h2><span className={`pill pill--${canAppointOrgAdmins ? "green" : "grey"}`}>{canAppointOrgAdmins ? "Allowed" : "Not allowed"}</span></header>
                        <p>{canAppointOrgAdmins ? "Can choose admins for the organizations they look after." : "Only you can choose admins for these organizations."}</p>
                        {isActive && (
                            <Button
                                variant="secondary"
                                disabled={busy}
                                onClick={() => openDialog(canAppointOrgAdmins ? {
                                    title: "Stop allowing this?",
                                    message: `${name} can no longer choose Organization Admins. They are signed out.`,
                                    confirmLabel: "Stop allowing",
                                    action: () => setAppointmentDelegation(id, false),
                                    success: "Saved.",
                                } : {
                                    title: "Allow this?",
                                    message: `${name} can choose admins, but only for the organizations they look after.`,
                                    confirmLabel: "Allow",
                                    action: () => setAppointmentDelegation(id, true),
                                    success: "Saved.",
                                })}
                            >
                                {canAppointOrgAdmins ? "Stop allowing" : "Allow"}
                            </Button>
                        )}
                    </section>
                    <section className="panel">
                        <header><h2>History</h2></header>
                        {history.length ? (
                            <ul className="feed">
                                {history.map((h) => <li key={h.id}><b>{h.text}</b><span>{formatDateTime(h.at)}{h.by && ` by ${h.by}`}</span></li>)}
                            </ul>
                        ) : <p className="panel__empty">Nothing recorded yet.</p>}
                    </section>
                </div>
            </div>

            {dialog && (
                <ConfirmDialog
                    title={dialog.title}
                    message={dialog.message}
                    confirmLabel={dialog.confirmLabel}
                    destructive={dialog.destructive}
                    requireText={dialog.requireText}
                    busy={busy}
                    error={dialogError}
                    onConfirm={confirmDialog}
                    onCancel={() => { if (!busy) setDialog(null); }}
                />
            )}
        </div>
    );
}

export default PlatformAdminDetailPage;
