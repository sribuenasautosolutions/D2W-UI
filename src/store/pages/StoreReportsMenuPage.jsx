import { useNavigate } from "react-router-dom";
import { BarChart3, Boxes, TriangleAlert, UsersRound } from "lucide-react";
import { useAuth } from "../../auth/AuthContext";
import Button from "../../components/ui/Button";
import { EmptyState } from "../../components/ui/StateViews";
import "./StoreReportsMenuPage.css";

// The same rule as the owner reports page: every report needs REPORTS.VIEW, and the two stock
// reports also need INVENTORY.VIEW (their routes require both).
const REPORTS = [
    { title: "Sales Report", description: "Sales orders, revenue and order details.", path: "/store/reports/sales", icon: BarChart3 },
    { title: "Inventory Report", description: "Stock levels and inventory details.", path: "/store/reports/inventory", icon: Boxes, needsInventory: true },
    { title: "Low Stock Report", description: "Products that are low in stock.", path: "/store/reports/low-stock", icon: TriangleAlert, needsInventory: true },
    { title: "Customer Report", description: "Customer orders and purchase summary.", path: "/store/reports/customers", icon: UsersRound },
];

export default function StoreReportsMenuPage() {
    const navigate = useNavigate();
    const { hasPermission } = useAuth();

    const visible = REPORTS.filter(
        (report) => hasPermission("REPORTS.VIEW") && (!report.needsInventory || hasPermission("INVENTORY.VIEW"))
    );

    return (
        <div className="report-menu">
            <h1 className="report-menu__title">Reports</h1>

            {visible.length === 0 ? (
                <EmptyState title="No reports available" message="You do not have access to any report in this store." />
            ) : (
                <div className="report-menu__grid">
                    {visible.map(({ title, description, path, icon: Icon }) => (
                        <section key={path} className="report-menu__card">
                            <Icon size={22} aria-hidden="true" />
                            <h2>{title}</h2>
                            <p>{description}</p>
                            <Button onClick={() => navigate(path)} aria-label={`Open ${title}`}>
                                Open report
                            </Button>
                        </section>
                    ))}
                </div>
            )}
        </div>
    );
}
