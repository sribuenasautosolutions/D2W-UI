import { Link } from "react-router-dom";
import { PackageSearch, ReceiptText, Truck, UsersRound } from "lucide-react";
import { useAuth } from "../../../auth/AuthContext";

// Every link asks for the same permission as the page it opens.
const ACTIONS = [
    { code: "SALES.CREATE", tone: "green", icon: ReceiptText, title: "New sale", to: "/owner/sales/new" },
    { code: "INVENTORY.VIEW", tone: "blue", icon: PackageSearch, title: "Find a part", to: "/owner/inventory" },
    { code: "PURCHASE_ORDERS.VIEW", tone: "orange", icon: Truck, title: "Buy stock", to: "/owner/purchases" },
    { code: "CUSTOMERS.VIEW", tone: "purple", icon: UsersRound, title: "Customers", to: "/owner/customers" },
];

export default function StoreQuickActions() {
    const { hasPermission, activeStoreId } = useAuth();
    const shown = activeStoreId == null ? [] : ACTIONS.filter((a) => hasPermission(a.code));
    if (!shown.length) return null;
    return (
        <nav className="s-actions simple" aria-label="Daily work">
            {shown.map((a) => (
                <Link key={a.title} className={`sa sa--${a.tone}`} to={a.to}><a.icon size={24} aria-hidden="true" /><b>{a.title}</b></Link>
            ))}
        </nav>
    );
}
