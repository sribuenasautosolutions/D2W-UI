import { BarChart3, Boxes, ChevronRight, Store, TriangleAlert, UsersRound } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { EmptyState } from "../../components/ui/StateViews";

// Every report needs REPORTS.VIEW; the two stock reports also need INVENTORY.VIEW (their routes require both).
const REPORTS = [
    { title: "Sales", note: "Bills, income and best sellers", path: "sales", icon: BarChart3, tone: "blue" },
    { title: "Stock", note: "Quantity, value and profit", path: "inventory", icon: Boxes, tone: "green", needsInventory: true },
    { title: "Low stock", note: "Parts to buy soon", path: "low-stock", icon: TriangleAlert, tone: "amber", needsInventory: true },
    { title: "Customers", note: "Who buys, and how much", path: "customers", icon: UsersRound, tone: "violet" },
    { title: "Stores", note: "Sales of each store", path: "store-wise", icon: Store, tone: "blue", ownerOnly: true },
];

/** The list of reports. `base` is where the reports live; store-wise exists only under /owner. */
export default function ReportMenu({ base }) {
    const { hasPermission } = useAuth();
    const visible = REPORTS.filter((r) => hasPermission("REPORTS.VIEW") && (!r.needsInventory || hasPermission("INVENTORY.VIEW")) && (!r.ownerOnly || base.startsWith("/owner")));

    return (
        <div className="ui-page simple rp">
            <header className="head"><div><h1>Reports</h1><p>Choose a report to open</p></div></header>
            {visible.length === 0 ? (
                <EmptyState title="No reports available" message="You do not have access to any report in this store." />
            ) : (
                <ul className="rp-cards">
                    {visible.map(({ title, note, path, icon: Icon, tone }) => (
                        <li key={path}>
                            <Link className="rp-card" to={`${base}/${path}`}>
                                <i className={`tint tint--${tone}`} aria-hidden="true"><Icon size={18} /></i>
                                <span><b>{title}</b><small>{note}</small></span>
                                <ChevronRight size={16} aria-hidden="true" />
                            </Link>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
