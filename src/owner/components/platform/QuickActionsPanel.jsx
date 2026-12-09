import { Link } from "react-router-dom";
import { ArrowUpRight, Boxes, Building2, History, KeyRound, Plus, Store, UserCog } from "lucide-react";

/**
 * Shortcuts into the existing management pages. Each tile is shown only when the signed-in Platform
 * Owner holds what that page's route guard (and its create button) already requires, so a tile never
 * leads to /unauthorized. The backend still authorizes every action on those pages.
 * "Create" tiles open the page that holds the create button; they do not open the form directly.
 */
export default function QuickActionsPanel({ hasPermission, hasAnyPermission }) {
    const actions = [
        {
            label: "Create organization",
            text: "Onboard a new tenant",
            to: "/owner/platform-admin",
            icon: Plus,
            accent: "indigo",
            primary: true,
            show: hasPermission("STORES.UPDATE") && hasPermission("STORES.VIEW"),
        },
        {
            label: "Manage organizations",
            text: "Status, quotas and admins",
            to: "/owner/platform-admin",
            icon: Building2,
            accent: "indigo",
            show: hasPermission("STORES.VIEW"),
        },
        {
            label: "Create store",
            text: "Add a store or warehouse",
            to: "/owner/stores",
            icon: Store,
            accent: "blue",
            show: hasPermission("STORES.VIEW") && hasPermission("STORES.CREATE"),
        },
        {
            label: "Platform Admins",
            text: "Authorize and scope admins",
            to: "/owner/platform-admins",
            icon: UserCog,
            accent: "violet",
            show: true, // route is PlatformOwnerRoute, the same guard as this dashboard
        },
        {
            label: "Access & roles",
            text: "Roles and permissions",
            to: "/owner/roles",
            icon: KeyRound,
            accent: "violet",
            show: hasAnyPermission(["ROLES.VIEW", "PERMISSIONS.VIEW"]),
        },
        {
            label: "Global catalogue",
            text: "Products, brands, categories",
            to: "/owner/products",
            icon: Boxes,
            accent: "teal",
            show: hasPermission("CATALOGUE.VIEW"),
        },
        {
            label: "Audit logs",
            text: "Needs an audit log API",
            icon: History,
            accent: "muted",
            show: true,
            unavailable: true,
        },
    ].filter((action) => action.show);

    return (
        <section className="pd-card" aria-labelledby="pd-actions-title">
            <div className="pd-card-head">
                <div>
                    <h2 className="pd-card-title" id="pd-actions-title">Quick actions</h2>
                    <div className="pd-card-caption">Shown for what your permissions allow</div>
                </div>
            </div>
            <nav className="pd-tiles" aria-label="Quick actions">
                {actions.map((action) => {
                    const Icon = action.icon;
                    const body = (
                        <>
                            <span className="pd-icon-tile pd-icon-tile--sm" aria-hidden="true">
                                <Icon size={17} strokeWidth={1.75} />
                            </span>
                            <span>
                                <span className="pd-tile-title">{action.label}</span>
                                <span className="pd-tile-text">{action.text}</span>
                            </span>
                        </>
                    );
                    if (action.unavailable) {
                        return (
                            <div
                                key={action.label}
                                className={`pd-tile pd-tile--disabled acc-${action.accent}`}
                                aria-disabled="true"
                                title="No audit log API is available to the dashboard yet"
                            >
                                {body}
                                <span className="pd-tile-tag">Not available</span>
                            </div>
                        );
                    }
                    return (
                        <Link
                            key={action.label}
                            to={action.to}
                            className={`pd-tile acc-${action.accent}${action.primary ? " pd-tile--primary" : ""}`}
                        >
                            {body}
                            <ArrowUpRight className="pd-tile-arrow" size={16} strokeWidth={1.75} />
                        </Link>
                    );
                })}
            </nav>
        </section>
    );
}
