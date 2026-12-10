import { useCallback, useState } from "react";
import SlideOverDrawer from "../../../components/ui/SlideOverDrawer";
import { ErrorState, TableSkeleton } from "../../../components/ui/StateViews";
import { getOrganization, getQuota } from "../../../services/organizationService";
import StatusBadge from "../platformAdmins/StatusBadge";
import MembersTab from "./MembersTab";
import OverviewTab from "./OverviewTab";
import RolesTab from "./RolesTab";
import StoresTab from "./StoresTab";
import useLoad from "./useLoad";

const summaryText = (quota) =>
    quota
        ? `${quota.usedStores} of ${quota.maxStores ?? "not set"} stores · ${quota.usedMembers} of ${quota.maxMembers ?? "not set"} members`
        : undefined;

/** Everything about one organization. A tab loads when first opened and then stays mounted. */
export default function OrganizationDrawer({
    summary,
    access,
    tab,
    onTabChange,
    onClose,
    onOrganizationChanged,
    hasPermission,
    isPlatformOwner,
}) {
    const id = summary.id;
    const appointmentOnly = access.appointmentOnly === true;
    const canViewRoles = isPlatformOwner || hasPermission("ROLES.VIEW") || hasPermission("PERMISSIONS.VIEW");

    // The appointment-only caller reads nothing about the organization beyond the appointment view.
    const loadOrganization = useCallback(
        () => (appointmentOnly ? Promise.resolve(null) : getOrganization(id)),
        [id, appointmentOnly]
    );
    const loadQuota = useCallback(
        () => (appointmentOnly ? Promise.resolve(null) : getQuota(id)),
        [id, appointmentOnly]
    );
    const organizationState = useLoad(loadOrganization, "Unable to load the organization");
    const quota = useLoad(loadQuota, "Unable to load limits");

    const tabs = [
        !appointmentOnly && { id: "overview", label: "Overview" },
        !appointmentOnly && { id: "stores", label: "Stores" },
        (access.canReadMembers || access.canAppointAsPlatformAdmin) && { id: "members", label: "Members & users" },
        !appointmentOnly && canViewRoles && { id: "roles", label: "Roles & permissions" },
    ].filter(Boolean);

    const active = tabs.find((t) => t.id === tab)?.id || tabs[0]?.id;
    const [visited, setVisited] = useState(() => new Set([active]));

    const openTab = (key) => {
        setVisited((current) => new Set(current).add(key));
        onTabChange(key);
    };

    const organization = organizationState.data || summary;

    const organizationChanged = () => {
        organizationState.reload();
        quota.reload();
        onOrganizationChanged();
    };

    const panels = {
        overview: <OverviewTab organization={organization} quota={quota} access={access} onChanged={organizationChanged} />,
        stores: <StoresTab organization={organization} quota={quota} access={access} onChanged={quota.reload} isPlatformOwner={isPlatformOwner} canAddStaff={isPlatformOwner || access.isPrimaryAdmin || hasPermission("EMPLOYEES.CREATE")} />,
        members: <MembersTab organization={organization} access={access} onChanged={quota.reload} hasPermission={hasPermission} />,
        roles: <RolesTab organization={organization} isPlatformOwner={isPlatformOwner} hasPermission={hasPermission} />,
    };

    return (
        <SlideOverDrawer
            wide
            title={organization.name}
            badge={
                !appointmentOnly &&
                !organizationState.loading && <StatusBadge status={organization.isActive === false ? "INACTIVE" : "ACTIVE"} />
            }
            subtitle={summaryText(quota.data)}
            tabs={tabs}
            activeTab={active}
            onTabChange={openTab}
            onClose={onClose}
        >
            {organizationState.loading ? (
                <TableSkeleton rows={4} />
            ) : organizationState.error ? (
                <ErrorState message={organizationState.error} onRetry={organizationState.reload} />
            ) : (
                tabs.map(
                    (t) =>
                        (visited.has(t.id) || t.id === active) && (
                            <div key={t.id} role="tabpanel" hidden={t.id !== active}>
                                {panels[t.id]}
                            </div>
                        )
                )
            )}
        </SlideOverDrawer>
    );
}
