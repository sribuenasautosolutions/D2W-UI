import { useCallback } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import PageHeader from "../../components/ui/PageHeader";
import { EmptyState, ErrorState, PageSkeleton, TableSkeleton } from "../../components/ui/StateViews";
import { getOrganization, getQuota, listMembers } from "../../services/organizationService";
import MembersTab from "../components/organizations/MembersTab";
import OrganizationActivity from "../components/organizations/OrganizationActivity";
import OverviewTab from "../components/organizations/OverviewTab";
import RolesTab from "../components/organizations/RolesTab";
import StoresTab from "../components/organizations/StoresTab";
import StatusBadge from "../components/platformAdmins/StatusBadge";
import useLoad from "../components/organizations/useLoad";
import useOrganizationDirectory from "../components/organizations/useOrganizationDirectory";
import { count } from "../../utils/count";
import "../components/organizations/organizations.css";

const usage = (used, max, thing) => (max == null ? `${count(used, thing)}, no limit set` : `${used} of ${count(max, thing)}`);

function BlockedNote({ title, children }) {
    return (
        <div className="ui-panel">
            <p className="ui-panel__title">{title}</p>
            <p className="ui-panel__hint">{children}</p>
        </div>
    );
}

function initialsOf(name) {
    const parts = String(name || "?").trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return String(name || "?").slice(0, 2).toUpperCase();
}

/**
 * One organization on one page with tabs. The id must be in the caller's organization directory
 * (the same list the Organizations page shows); any other id shows "not found" and loads nothing.
 */
export default function OrganizationWorkspacePage() {
    const { organizationId, tab } = useParams();
    const navigate = useNavigate();
    const { list, organizations, accessFor, flags, hasPermission } = useOrganizationDirectory();
    const summary = organizations.find((o) => String(o.id) === String(organizationId)) || null;

    if (list.loading) return <PageSkeleton />;
    if (list.error) return <ErrorState message={list.error} onRetry={list.reload} />;
    if (!summary) {
        return (
            <div className="ui-page">
                <Link to="/owner/organizations" className="org-back">
                    <ArrowLeft size={16} aria-hidden="true" /> Organizations
                </Link>
                <EmptyState title="Organization not found" message="It does not exist or you do not have access to it." />
            </div>
        );
    }

    return (
        <Workspace
            key={summary.id}
            summary={summary}
            access={accessFor(summary.id)}
            tab={tab}
            isPlatformOwner={flags.isPlatformOwner}
            hasPermission={hasPermission}
            onTab={(next) => navigate(`/owner/organizations/${summary.id}/${next}`, { replace: true })}
            onListChanged={list.reload}
            onDeleted={() => {
                list.reload();
                navigate("/owner/organizations", { replace: true });
            }}
        />
    );
}

function Workspace({ summary, access, tab, isPlatformOwner, hasPermission, onTab, onListChanged, onDeleted }) {
    const id = summary.id;
    const appointmentOnly = access.appointmentOnly === true;
    const showRoles = access.canViewOrganizationRoles || access.canViewDelegations;

    // The appointment-only caller reads nothing about the organization beyond the appointment view.
    const loadOrganization = useCallback(() => (appointmentOnly ? Promise.resolve(null) : getOrganization(id)), [id, appointmentOnly]);
    const loadQuota = useCallback(() => (appointmentOnly ? Promise.resolve(null) : getQuota(id)), [id, appointmentOnly]);
    const loadPrimary = useCallback(
        async () => (access.canReadMembers ? (await listMembers(id)).find((m) => m.isPrimaryAdmin)?.userName || "" : undefined),
        [id, access.canReadMembers]
    );
    const organizationState = useLoad(loadOrganization, "Unable to load the organization");
    const quota = useLoad(loadQuota, "Unable to load limits");
    const primary = useLoad(loadPrimary, "Unable to load the Primary Admin");

    const tabs = [
        !appointmentOnly && { id: "overview", label: "Overview" },
        !appointmentOnly && { id: "stores", label: "Stores" },
        (access.canReadMembers || access.canAppointAsPlatformAdmin) && { id: "members", label: "Members" },
        !appointmentOnly && showRoles && { id: "roles", label: "Organization roles" },
        !appointmentOnly && { id: "limits", label: "Limits" },
        !appointmentOnly && access.canViewActivity && { id: "activity", label: "Activity" },
    ].filter(Boolean);

    const active = tabs.find((t) => t.id === tab)?.id || tabs[0]?.id;
    // Only the open tab is mounted, so every visit reloads it (counts on Roles, people on Members, ...)
    // and a change made in one tab is never shown stale in another.
    const openTab = (key) => onTab(key);

    if (tab && tab !== active) return <Navigate to={`/owner/organizations/${id}/${active}`} replace />;

    const organization = organizationState.data || summary;
    const changed = () => {
        organizationState.reload();
        quota.reload();
        primary.reload();
        onListChanged();
    };

    const panels = {
        overview: (
            <OverviewTab
                organization={organization}
                quota={quota}
                access={access}
                primaryAdmin={primary.loading ? undefined : primary.data}
                onChanged={changed}
                onDeleted={onDeleted}
            />
        ),
        stores: (
            <StoresTab
                organization={organization}
                quota={quota}
                access={access}
                onChanged={quota.reload}
                isPlatformOwner={isPlatformOwner}
                canAddStaff={isPlatformOwner || access.isPrimaryAdmin || hasPermission("EMPLOYEES.CREATE")}
            />
        ),
        members: (
            <MembersTab
                organization={organization}
                access={access}
                onChanged={() => {
                    quota.reload();
                    primary.reload();
                }}
                hasPermission={hasPermission}
                isPlatformOwner={isPlatformOwner}
            />
        ),
        roles: <RolesTab organization={organization} isPlatformOwner={isPlatformOwner} access={access} />,
        limits: <OverviewTab mode="limits" organization={organization} quota={quota} access={access} onChanged={changed} />,
        catalogues: (
            <BlockedNote title="Organization catalogues are not available yet">
                The server has no way to link a catalogue to one organization, so every organization uses the global catalogue.{" "}
                {isPlatformOwner && <Link to="/owner/catalogue">Open the global catalogue</Link>}
            </BlockedNote>
        ),
        activity: <OrganizationActivity organizationId={id} organizationName={organization.name} />,
    };

    const quotaText = quota.data
        ? [usage(quota.data.usedStores, quota.data.maxStores, "store"), usage(quota.data.usedMembers, quota.data.maxMembers, "member")].join(" · ")
        : undefined;

    return (
        <div className="ui-page">
            <Link to="/owner/organizations" className="org-back">
                <ArrowLeft size={15} aria-hidden="true" /> Back to organizations
            </Link>
            <div className="org-header-card">
                <span className="org-header-card__avatar" aria-hidden="true">
                    {initialsOf(organization.name)}
                </span>
                <div className="org-header-card__body">
                    <PageHeader
                        title={organization.name}
                        context={!appointmentOnly && !organizationState.loading && <StatusBadge status={organization.isActive === false ? "INACTIVE" : "ACTIVE"} />}
                        subtitle={
                            [
                                quotaText,
                                !primary.loading && primary.data ? `Primary Admin: ${primary.data}` : null,
                            ]
                                .filter(Boolean)
                                .join(" · ") || undefined
                        }
                    />
                </div>
            </div>
            <div className="ui-tabs ui-tabs--page" role="tablist" aria-label="Organization sections">
                {tabs.map((t) => (
                    <button key={t.id} type="button" role="tab" aria-selected={active === t.id} onClick={() => openTab(t.id)}>
                        {t.label}
                    </button>
                ))}
            </div>
            {organizationState.loading ? (
                <TableSkeleton rows={4} />
            ) : organizationState.error ? (
                <ErrorState message={organizationState.error} onRetry={organizationState.reload} />
            ) : (
                <div key={active} role="tabpanel">
                    {panels[active]}
                </div>
            )}
        </div>
    );
}

