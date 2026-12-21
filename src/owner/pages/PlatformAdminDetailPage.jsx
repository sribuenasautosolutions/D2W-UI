import { useCallback, useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
    Building2,
    ChevronDown,
    ChevronRight,
    Clock,
    KeyRound,
    Plus,
    Shield,
    ShieldAlert,
    ShieldCheck,
    Store as StoreIcon,
} from "lucide-react";
import toast from "react-hot-toast";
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
import { count } from "../../utils/count";
import StatusBadge from "../components/platformAdmins/StatusBadge";
import ConfirmDialog from "../components/platformAdmins/ConfirmDialog";
import { formatDateTime } from "../components/platformAdmins/formatDateTime";
import { formatRoleName } from "../components/platformAdmins/formatRoleName";

/*
 * P1 §11.2–§11.6 — one Platform Admin authorization (Platform Owner only). Every action reloads the
 * detail from the backend; nothing is changed optimistically. The backend enforces every rule.
 */

const card = "bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_color-mix(in_srgb,_var(--c-text)_4%,_transparent)]";
const buttonBase = "inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap";
const selectBase = "w-full bg-white border border-slate-200 hover:border-slate-300 rounded-xl text-xs text-slate-800 px-3 py-2.5 focus:outline-none focus:border-indigo-500 disabled:bg-slate-50 disabled:text-slate-400";

const ROLES_FROZEN = "Roles are frozen while suspended — reactivate this authorization to change roles";
const SCOPES_FROZEN = "Reactivate this authorization to change its scopes";
const REVOKED_CLOSED = "Revoked authorizations are closed";

const TIMELINE_LABELS = {
    GRANTED: "Authorized",
    SUSPENDED: "Suspended",
    REACTIVATED: "Reactivated",
    REVOKED: "Revoked",
};

const TIMELINE_BADGE_STYLES = {
    GRANTED: "bg-emerald-50 text-emerald-700 border-emerald-200",
    SUSPENDED: "bg-amber-50 text-amber-800 border-amber-200",
    REACTIVATED: "bg-indigo-50 text-indigo-700 border-indigo-200",
    REVOKED: "bg-red-50 text-red-700 border-red-200",
};

function Section({ title, description, badge, children, action }) {
    return (
        <section className={`${card} p-5 sm:p-6 min-w-0`}>
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-4">
                <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-sm font-semibold text-slate-900 tracking-tight">{title}</h2>
                        {badge}
                    </div>
                    {description && <p className="text-xs text-slate-500 mt-1 leading-relaxed">{description}</p>}
                </div>
                {action && <div className="shrink-0">{action}</div>}
            </div>
            {children}
        </section>
    );
}

function CountPill({ count }) {
    return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200/80">
            {count}
        </span>
    );
}

function EmptyState({ icon: Icon, title, hint }) {
    return (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-6 text-center">
            {Icon && <Icon size={20} className="mx-auto text-slate-400 mb-2" />}
            <p className="text-xs font-medium text-slate-600">{title}</p>
            {hint && <p className="text-[11px] text-slate-500 mt-1">{hint}</p>}
        </div>
    );
}

function InactiveBadge() {
    return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-red-50 text-red-700 border-red-200">
            Inactive — no access while inactive
        </span>
    );
}

function ScopeRow({ scope, kind, canChange, busy, onRevoke }) {
    const inactive = !scope.organizationActive || (kind === "store" && scope.storeActive === false);
    return (
        <li className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3 text-xs">
            <div className="min-w-0">
                <div className="font-semibold text-slate-900 flex items-center gap-2 flex-wrap">
                    {kind === "store" ? (
                        <>
                            <StoreIcon size={14} className="text-indigo-500 shrink-0" />
                            <span className="truncate">{scope.storeName || "—"}</span>
                            <span className="text-slate-500 font-normal">({scope.storeCode || "no code"})</span>
                        </>
                    ) : (
                        <>
                            <Building2 size={14} className="text-indigo-500 shrink-0" />
                            <span className="truncate">{scope.organizationName || "—"}</span>
                        </>
                    )}
                    {inactive && <InactiveBadge />}
                </div>
                <div className="text-slate-500 mt-1">
                    Granted by {scope.grantedBy?.name || "—"} · {formatDateTime(scope.grantedAt)}
                </div>
            </div>
            {canChange && (
                <button
                    type="button"
                    disabled={busy}
                    onClick={() => onRevoke(scope)}
                    className={`${buttonBase} self-start sm:self-center border-red-200 text-red-700 hover:bg-red-50`}
                >
                    Revoke
                </button>
            )}
        </li>
    );
}

function GrantScopeForm({ authorizationId, disabled, lockMessage, onGranted }) {
    const [kind, setKind] = useState("organization");
    const [organizations, setOrganizations] = useState(null);
    const [organizationId, setOrganizationId] = useState("");
    const [stores, setStores] = useState(null);
    const [storeId, setStoreId] = useState("");
    const [loadError, setLoadError] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState("");

    useEffect(() => {
        if (lockMessage) return undefined;
        let cancelled = false;
        listOrganizationsForScopes()
            .then((list) => { if (!cancelled) setOrganizations((list || []).filter((o) => o.isActive)); })
            .catch((error) => { if (!cancelled) setLoadError(describePlatformAdminError(error).message); });
        return () => { cancelled = true; };
    }, [lockMessage]);

    useEffect(() => {
        setStores(null);
        setStoreId("");
        if (lockMessage || kind !== "store" || !organizationId) return undefined;
        let cancelled = false;
        listScopeStoreOptions(organizationId)
            .then((list) => { if (!cancelled) setStores(list || []); })
            .catch((error) => { if (!cancelled) setLoadError(describePlatformAdminError(error).message); });
        return () => { cancelled = true; };
    }, [kind, organizationId, lockMessage]);

    const canSubmit = !lockMessage && !disabled && !submitting && organizationId && (kind === "organization" || storeId);

    const submit = async (event) => {
        event.preventDefault();
        if (!canSubmit) return;
        setSubmitting(true);
        setSubmitError("");
        try {
            await grantPlatformAdminScope(authorizationId, Number(organizationId), kind === "store" ? Number(storeId) : null);
            toast.success(kind === "store" ? "Store scope granted." : "Organization scope granted.");
            setOrganizationId("");
            setStoreId("");
            onGranted();
        } catch (error) {
            setSubmitError(describePlatformAdminError(error).message);
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <Section
            title="Grant scope"
            description="Assign an entire active organization (including future stores) or a single active store."
        >
            {lockMessage ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900">
                    {lockMessage}
                </div>
            ) : (
                <form onSubmit={submit} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                        <label
                            className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                                kind === "organization"
                                    ? "border-indigo-300 bg-indigo-50/60 text-slate-900"
                                    : "border-slate-200 hover:border-slate-300 text-slate-700"
                            }`}
                        >
                            <input
                                type="radio"
                                name="scope-kind"
                                checked={kind === "organization"}
                                onChange={() => setKind("organization")}
                                disabled={disabled}
                                className="mt-0.5"
                            />
                            <span>
                                <span className="font-semibold block">Organization scope</span>
                                <span className="text-[11px] text-slate-500">Covers all current and future stores in the organization.</span>
                            </span>
                        </label>
                        <label
                            className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                                kind === "store"
                                    ? "border-indigo-300 bg-indigo-50/60 text-slate-900"
                                    : "border-slate-200 hover:border-slate-300 text-slate-700"
                            }`}
                        >
                            <input
                                type="radio"
                                name="scope-kind"
                                checked={kind === "store"}
                                onChange={() => setKind("store")}
                                disabled={disabled}
                                className="mt-0.5"
                            />
                            <span>
                                <span className="font-semibold block">Store scope</span>
                                <span className="text-[11px] text-slate-500">Covers only the selected store, never sibling stores.</span>
                            </span>
                        </label>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                        <div className="flex-1 min-w-0">
                            <select
                                aria-label="Organization"
                                value={organizationId}
                                onChange={(e) => setOrganizationId(e.target.value)}
                                disabled={disabled || !organizations}
                                className={selectBase}
                            >
                                <option value="">{organizations ? "Select an active organization" : "Loading organizations…"}</option>
                                {(organizations || []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                            </select>
                        </div>

                        {kind === "store" && (
                            <div className="flex-1 min-w-0">
                                <select
                                    aria-label="Store"
                                    value={storeId}
                                    onChange={(e) => setStoreId(e.target.value)}
                                    disabled={disabled || !organizationId || !stores}
                                    className={selectBase}
                                >
                                    <option value="">
                                        {!organizationId ? "Select an organization first" : !stores ? "Loading stores…" : stores.length ? "Select an active store" : "No active stores"}
                                    </option>
                                    {(stores || []).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.code || "no code"})</option>)}
                                </select>
                            </div>
                        )}

                        <button
                            type="submit"
                            disabled={!canSubmit}
                            className={`${buttonBase} border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700 sm:self-stretch`}
                        >
                            <Plus size={14} />
                            {submitting ? "Granting…" : "Grant scope"}
                        </button>
                    </div>

                    {loadError && <p className="text-xs text-red-600">{loadError}</p>}
                    {submitError && <p className="text-xs text-red-600" role="alert">{submitError}</p>}
                </form>
            )}
        </Section>
    );
}

/** "Platform team / Person", so this is never mistaken for the list. */
function Crumbs({ children }) {
    return (
        <nav className="topbar__crumbs" aria-label="Platform admin">
            <Link to="/owner/platform-team">Platform team</Link>
            <span aria-hidden="true">/</span>
            <strong>{children}</strong>
        </nav>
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
    const [historyOpen, setHistoryOpen] = useState(false);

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
                <Crumbs>{missing ? "Not found" : "Platform admin"}</Crumbs>
                {missing ? (
                    <PageMessage
                        title="Platform admin not found"
                        message="This address does not belong to a platform admin. Open the person from the Platform team list."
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
    const scopeLockText = isSuspended ? SCOPES_FROZEN : isRevoked ? REVOKED_CLOSED : "";
    const email = summary.user?.email || "";

    return (
        <div className="w-full max-w-[1280px] mx-auto px-4 sm:px-6 py-6 font-sans text-slate-800 antialiased space-y-5 min-w-0">
            <Crumbs>{summary.user?.name || "Platform admin"}</Crumbs>

            {/* Page Header */}
            <header className={`${card} p-5 sm:p-6`}>
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                    <div className="min-w-0 space-y-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                            Platform Admin Authorization
                        </span>
                        <div className="flex items-center gap-2.5 flex-wrap">
                            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 break-words">
                                {summary.user?.name || "—"}
                            </h1>
                            <StatusBadge status={status} />
                        </div>
                        <p className="text-xs text-slate-500 break-all">{email || "—"}</p>
                        <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-slate-600">
                            <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/80">
                                Granted: <strong className="ml-1 font-semibold text-slate-800">{formatDateTime(summary.grantedAt)}</strong>
                            </span>
                            <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/80">
                                Appoints Org Admins: <strong className="ml-1 font-semibold text-slate-800">{canAppointOrgAdmins ? "Yes" : "No"}</strong>
                            </span>
                            <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/80">
                                Scopes: <strong className="ml-1 font-semibold text-slate-800">{count(organizationScopes.length, "organization")} · {count(storeScopes.length, "store")}</strong>
                            </span>
                        </div>
                    </div>

                    {!isRevoked && (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {isActive && (
                                <button
                                    type="button"
                                    disabled={busy}
                                    className={`${buttonBase} border-amber-300 text-amber-800 bg-amber-50/40 hover:bg-amber-50`}
                                    onClick={() => openDialog({
                                        title: "Suspend Platform Admin",
                                        message: "Blocks all Platform Admin access now and signs the user out. Roles and scopes are kept.",
                                        confirmLabel: "Suspend",
                                        action: () => suspendPlatformAdmin(id),
                                        success: "Authorization suspended.",
                                    })}
                                >
                                    Suspend
                                </button>
                            )}
                            {isSuspended && (
                                <button
                                    type="button"
                                    disabled={busy}
                                    className={`${buttonBase} border-emerald-300 text-emerald-700 bg-emerald-50/40 hover:bg-emerald-50`}
                                    onClick={() => openDialog({
                                        title: "Reactivate Platform Admin",
                                        message: "Restores this authorization. Its roles and scopes become effective again.",
                                        confirmLabel: "Reactivate",
                                        action: () => reactivatePlatformAdmin(id),
                                        success: "Authorization reactivated.",
                                    })}
                                >
                                    Reactivate
                                </button>
                            )}
                            <button
                                type="button"
                                disabled={busy || !email}
                                className={`${buttonBase} border-red-300 text-red-700 bg-red-50/40 hover:bg-red-50`}
                                onClick={() => openDialog({
                                    title: "Revoke permanently",
                                    message: "Permanently ends this authorization, its roles, scopes and delegation. It cannot be reactivated; a new authorization would be required. History is kept.",
                                    confirmLabel: "Revoke permanently",
                                    destructive: true,
                                    requireText: email,
                                    action: () => revokePlatformAdmin(id),
                                    success: "Authorization revoked.",
                                })}
                            >
                                Revoke permanently
                            </button>
                        </div>
                    )}
                </div>
            </header>

            {setupMode && !isRevoked && (
                <div className={`${card} p-4 sm:p-5 text-xs text-slate-700 bg-indigo-50/50 border-indigo-200/80`}>
                    <p className="font-semibold text-slate-900 mb-1.5">Setup checklist</p>
                    <ul className="space-y-1">
                        <li>✓ Authorization saved ({status}).</li>
                        <li>{activeRoles.length ? "✓" : "○"} SYSTEM roles: {activeRoles.length ? activeRoles.map((r) => formatRoleName(r.roleName)).join(", ") : "none assigned yet"}.</li>
                        <li>{organizationScopes.length + storeScopes.length ? "✓" : "○"} Scopes: {count(organizationScopes.length, "organization")}, {count(storeScopes.length, "store")}.</li>
                    </ul>
                    <p className="mt-2 text-slate-500">Everything shown here is already saved. Continue below in any order.</p>
                </div>
            )}

            {/* 1. Authorization and lifecycle */}
            <Section
                title="Authorization and lifecycle"
                description="Lifecycle history and Organization Admin appointment delegation."
            >
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 min-w-0">
                        <h3 className="text-xs font-semibold text-slate-800 uppercase tracking-wider flex items-center gap-1.5 mb-3">
                            <Clock size={13} className="text-slate-500" />
                            Status timeline
                        </h3>
                        {timeline.length === 0 ? (
                            <p className="text-xs text-slate-500">No lifecycle events recorded.</p>
                        ) : (
                            <ol className="space-y-2.5 text-xs">
                                {timeline.map((entry, index) => (
                                    <li key={`${entry.event}-${index}`} className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 pb-2 border-b border-slate-200/60 last:border-b-0 last:pb-0">
                                        <span className={`inline-flex self-start items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${TIMELINE_BADGE_STYLES[entry.event] || "bg-slate-100 text-slate-700 border-slate-200"}`}>
                                            {TIMELINE_LABELS[entry.event] || entry.event}
                                        </span>
                                        <span className="text-slate-500 sm:text-right">
                                            {entry.actor?.name || "—"} · {formatDateTime(entry.at)}
                                        </span>
                                    </li>
                                ))}
                            </ol>
                        )}
                    </div>

                    <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 min-w-0 flex flex-col justify-between gap-3">
                        <div>
                            <h3 className="text-xs font-semibold text-slate-800 uppercase tracking-wider flex items-center gap-1.5 mb-1.5">
                                <ShieldCheck size={13} className="text-slate-500" />
                                Organization Admin appointment
                            </h3>
                            <p className="text-xs text-slate-500 leading-relaxed">
                                When enabled, this Platform Admin may appoint Organization Admins only within organizations they are scoped to.
                            </p>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/60 text-xs">
                            <span className="flex items-center gap-2">
                                <span className="text-slate-600">Delegated:</span>
                                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                                    canAppointOrgAdmins
                                        ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                        : "bg-slate-100 text-slate-600 border-slate-200"
                                }`}>
                                    {canAppointOrgAdmins ? "Yes" : "No"}
                                </span>
                            </span>

                            {isActive && (
                                <button
                                    type="button"
                                    disabled={busy}
                                    className={`${buttonBase} border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}
                                    onClick={() => {
                                        if (canAppointOrgAdmins) {
                                            openDialog({
                                                title: "Turn off appointment delegation",
                                                message: "This Platform Admin will no longer be able to appoint Organization Admins. Their sessions are signed out.",
                                                confirmLabel: "Turn off",
                                                action: () => setAppointmentDelegation(id, false),
                                                success: "Appointment delegation turned off.",
                                            });
                                        } else {
                                            openDialog({
                                                title: "Turn on appointment delegation",
                                                message: "This Platform Admin will be allowed to appoint Organization Admins within organizations they are scoped to.",
                                                confirmLabel: "Turn on",
                                                action: () => setAppointmentDelegation(id, true),
                                                success: "Appointment delegation turned on.",
                                            });
                                        }
                                    }}
                                >
                                    {canAppointOrgAdmins ? "Turn off" : "Turn on"}
                                </button>
                            )}
                        </div>

                        {!isActive && !isRevoked && (
                            <p className="text-xs text-amber-800">Reactivate this authorization to change delegation.</p>
                        )}
                        {actionError.delegation && (
                            <p className="text-xs text-red-600" role="alert">{actionError.delegation}</p>
                        )}
                    </div>
                </div>
            </Section>

            {/* 2. SYSTEM roles */}
            <Section
                title="SYSTEM roles"
                description="SYSTEM roles of a Platform Admin are managed only here."
                badge={<CountPill count={activeRoles.length} />}
            >
                {activeRoles.length === 0 ? (
                    <EmptyState
                        icon={Shield}
                        title="No active SYSTEM roles"
                        hint={isActive ? "Assign a SYSTEM role below to grant platform-level permissions." : undefined}
                    />
                ) : (
                    <ul className="divide-y divide-slate-100">
                        {activeRoles.map((role) => (
                            <li key={role.assignmentId} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3 text-xs">
                                <div className="min-w-0">
                                    <div className="font-semibold text-slate-900 text-[13px]">{formatRoleName(role.roleName)}</div>
                                    <div className="text-slate-500 mt-0.5">
                                        Assigned by {role.assignedBy?.name || "—"} · {formatDateTime(role.assignedAt)}
                                    </div>
                                </div>
                                {!isRevoked && (
                                    <button
                                        type="button"
                                        disabled={busy || !isActive}
                                        title={isSuspended ? ROLES_FROZEN : undefined}
                                        className={`${buttonBase} self-start sm:self-center border-red-200 text-red-700 hover:bg-red-50`}
                                        onClick={() => runAction("roles", () => revokePlatformAdminRole(id, role.assignmentId), "SYSTEM role revoked.")}
                                    >
                                        Revoke
                                    </button>
                                )}
                            </li>
                        ))}
                    </ul>
                )}

                {isActive && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 mt-4 pt-4 border-t border-slate-100">
                        <div className="flex-1 min-w-0">
                            <select
                                aria-label="SYSTEM role to add"
                                value={roleToAdd}
                                onChange={(e) => setRoleToAdd(e.target.value)}
                                disabled={busy || rolesToOffer.length === 0}
                                className={selectBase}
                            >
                                <option value="">{rolesToOffer.length ? "Select a SYSTEM role" : "No further SYSTEM roles available"}</option>
                                {rolesToOffer.map((r) => <option key={r.id} value={r.id}>{formatRoleName(r.name)}</option>)}
                            </select>
                        </div>
                        <button
                            type="button"
                            disabled={busy || !roleToAdd}
                            className={`${buttonBase} border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700`}
                            onClick={async () => {
                                const ok = await runAction("roles", () => addPlatformAdminRole(id, Number(roleToAdd)), "SYSTEM role added.");
                                if (ok) setRoleToAdd("");
                            }}
                        >
                            <Plus size={14} />
                            Add role
                        </button>
                    </div>
                )}

                {isSuspended && <p className="text-xs text-amber-800 mt-3">{ROLES_FROZEN}</p>}
                {actionError.roles && <p className="text-xs text-red-600 mt-2" role="alert">{actionError.roles}</p>}

                {roleHistory.length > 0 && (
                    <details className="mt-4 pt-3 border-t border-slate-100 text-xs">
                        <summary className="cursor-pointer font-medium text-slate-600 hover:text-slate-900">
                            Role history ({roleHistory.length})
                        </summary>
                        <ul className="mt-2.5 space-y-1.5 text-slate-600">
                            {roleHistory.map((role) => (
                                <li key={role.assignmentId}>
                                    <span className="font-medium text-slate-800">{formatRoleName(role.roleName)}</span>
                                    {" — "}revoked by {role.revokedBy?.name || "—"} · {formatDateTime(role.revokedAt)}
                                </li>
                            ))}
                        </ul>
                    </details>
                )}
            </Section>

            {/* 3. Effective permissions */}
            <Section
                title="Effective permissions"
                description="Union of the active SYSTEM roles, as reported by the backend."
                badge={effective?.permissions ? <CountPill count={effective.permissions.length} /> : null}
            >
                {!effective ? (
                    <EmptyState icon={KeyRound} title="Effective permissions could not be loaded." />
                ) : (
                    <>
                        {!effective.effective && (
                            <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 mb-3">
                                None of these permissions are currently effective{isSuspended ? " while this authorization is suspended" : ""}.
                            </div>
                        )}
                        {effective.permissions?.length ? (
                            <div className="flex flex-wrap gap-1.5">
                                {effective.permissions.map((p) => (
                                    <span key={p} className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-[11px] font-mono text-slate-700 break-all">
                                        {p}
                                    </span>
                                ))}
                            </div>
                        ) : (
                            <EmptyState icon={KeyRound} title="No permissions" hint="Assign an active SYSTEM role to grant permissions." />
                        )}
                    </>
                )}
            </Section>

            {organizationScopes.length === 0 && storeScopes.length === 0 && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 flex items-center gap-2">
                    <ShieldAlert size={15} className="shrink-0 text-amber-700" />
                    <span>No scopes assigned — this Platform Admin currently has no access to any organization or store.</span>
                </div>
            )}

            {/* 4. Organization scopes & 5. Store scopes */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <Section
                    title="Organization scopes"
                    description="Covers this organization and all of its stores, including stores added later."
                    badge={<CountPill count={organizationScopes.length} />}
                >
                    {organizationScopes.length === 0 ? (
                        <EmptyState icon={Building2} title="No organization scopes" hint="Grant an organization scope below if needed." />
                    ) : (
                        <ul className="divide-y divide-slate-100">
                            {organizationScopes.map((scope) => (
                                <ScopeRow
                                    key={scope.id}
                                    scope={scope}
                                    kind="organization"
                                    canChange={isActive}
                                    busy={busy}
                                    onRevoke={(s) => openDialog({
                                        title: "Revoke organization scope",
                                        message: `Removes access to ${s.organizationName} and all of its stores. The user's sessions are signed out.`,
                                        confirmLabel: "Revoke scope",
                                        destructive: true,
                                        action: () => revokePlatformAdminScope(id, s.id),
                                        success: "Scope revoked.",
                                    })}
                                />
                            ))}
                        </ul>
                    )}
                </Section>

                <Section
                    title="Store scopes"
                    description="Covers only the selected store."
                    badge={<CountPill count={storeScopes.length} />}
                >
                    {storeScopes.length === 0 ? (
                        <EmptyState icon={StoreIcon} title="No store scopes" hint="Grant a store scope below if needed." />
                    ) : (
                        <ul className="divide-y divide-slate-100">
                            {storeScopes.map((scope) => (
                                <ScopeRow
                                    key={scope.id}
                                    scope={scope}
                                    kind="store"
                                    canChange={isActive}
                                    busy={busy}
                                    onRevoke={(s) => openDialog({
                                        title: "Revoke store scope",
                                        message: `Removes access to ${s.storeName}. The user's sessions are signed out.`,
                                        confirmLabel: "Revoke scope",
                                        destructive: true,
                                        action: () => revokePlatformAdminScope(id, s.id),
                                        success: "Scope revoked.",
                                    })}
                                />
                            ))}
                        </ul>
                    )}
                </Section>
            </div>

            {/* 6. Grant scope */}
            <GrantScopeForm
                authorizationId={id}
                disabled={busy}
                lockMessage={isActive ? "" : scopeLockText}
                onGranted={load}
            />

            {scopeHistory.length > 0 && (
                <section className={`${card} p-5 sm:p-6`}>
                    <button
                        type="button"
                        onClick={() => setHistoryOpen((v) => !v)}
                        className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 hover:text-indigo-600 transition-colors"
                    >
                        {historyOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                        Scope history ({scopeHistory.length})
                    </button>
                    {historyOpen && (
                        <ul className="mt-3 space-y-2 text-xs text-slate-600">
                            {scopeHistory.map((scope) => (
                                <li key={scope.id} className="pb-2 border-b border-slate-100 last:border-b-0 last:pb-0">
                                    <span className="font-medium text-slate-800">
                                        {scope.storeId
                                            ? `Store ${scope.storeName || "—"} (${scope.storeCode || "no code"})`
                                            : `Organization ${scope.organizationName || "—"}`}
                                    </span>
                                    {" — "}granted {formatDateTime(scope.grantedAt)}, revoked by {scope.revokedBy?.name || "—"} · {formatDateTime(scope.revokedAt)}
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            )}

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
