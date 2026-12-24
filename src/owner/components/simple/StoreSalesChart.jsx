import { money } from "./money";

const SHOWN = 7;

/** Sales of each store, largest first. rows: { storeId, storeName, companyName, revenue, totalOrders, lowStockItems }. */
export default function StoreSalesChart({ rows, onOpen }) {
    const sorted = [...rows].sort((a, b) => Number(b.revenue || 0) - Number(a.revenue || 0)).slice(0, SHOWN);
    const most = Math.max(...sorted.map((s) => Number(s.revenue || 0)), 1);
    return (
        <ul className="bars">
            {sorted.map((s) => (
                <li key={s.storeId}>
                    <button type="button" onClick={() => onOpen(s)} aria-label={`Open ${s.storeName}. Sales ${money(s.revenue)}, ${s.totalOrders || 0} orders`}>
                        <span className="bars__name"><b>{s.storeName}</b><small>{s.companyName}</small></span>
                        <span className="bars__plot"><i style={{ width: `${(Number(s.revenue || 0) / most) * 100}%` }} /></span>
                        <span className="bars__value">{money(s.revenue)}</span>
                        <span className="bars__tip" aria-hidden="true">
                            <b>{s.storeName}</b>
                            <span>Bills <em>{s.totalOrders || 0}</em></span>
                            <span>Average bill <em>{money(s.totalOrders ? s.revenue / s.totalOrders : 0)}</em></span>
                            <span>Low stock items <em>{s.lowStockItems || 0}</em></span>
                        </span>
                    </button>
                </li>
            ))}
        </ul>
    );
}
