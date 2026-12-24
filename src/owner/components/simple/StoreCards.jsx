import { useEffect, useRef } from "react";
import { MapPin, MoreHorizontal, Phone, Store, TriangleAlert } from "lucide-react";
import Button from "../../../components/ui/Button";
import { isValidGstin } from "../../../utils/gstin";
import { money } from "./money";

/** Everything done rarely to a store sits in here, so a card shows only the two everyday buttons. */
function MoreMenu({ label, items }) {
    const ref = useRef(null);
    useEffect(() => {
        const close = (event) => {
            if (event.type === "keydown" ? event.key === "Escape" : !ref.current?.contains(event.target)) ref.current?.removeAttribute("open");
        };
        document.addEventListener("mousedown", close);
        document.addEventListener("keydown", close);
        return () => {
            document.removeEventListener("mousedown", close);
            document.removeEventListener("keydown", close);
        };
    }, []);
    if (!items.length) return null;
    return (
        <details className="s-menu" ref={ref}>
            <summary aria-label={label}><MoreHorizontal size={20} aria-hidden="true" /></summary>
            <div>
                {items.map(([text, run, danger]) => (
                    <button key={text} type="button" className={danger ? "is-danger" : undefined} onClick={() => { ref.current?.removeAttribute("open"); run(); }}>{text}</button>
                ))}
            </div>
        </details>
    );
}

/** stores: rows. salesOf: store id → sales figures. main / more: (store) => [[text, run, danger?]]. */
export default function StoreCards({ stores, salesOf = {}, main, more }) {
    return (
        <ul className="s-sheet">
            {stores.map((store) => {
                const place = [store.address, store.district].filter(Boolean).join(", ");
                const sales = salesOf[String(store.id)];
                return (
                    <li key={store.id} className="s-store">
                        <span className="tint tint--green" aria-hidden="true"><Store size={20} /></span>
                        <span className="s-store__text">
                            <b>{store.storeName}</b>
                            {place && <small><MapPin size={14} aria-hidden="true" />{place}</small>}
                            {store.gstno && !isValidGstin(store.gstno) && <small className="is-wrong"><TriangleAlert size={14} aria-hidden="true" />GST number {store.gstno} is not valid</small>}
                            {store.phone && <small><Phone size={14} aria-hidden="true" />{store.phone}</small>}
                        </span>
                        {sales && (
                            <span className="s-store__nums">
                                <span><small>Sales</small><b>{money(sales.revenue)}</b></span>
                                <span><small>Orders</small><b>{sales.totalOrders || 0}</b></span>
                                <span><small>Not paid</small><b>{money(sales.unpaidAmount)}</b></span>
                                <span><small>Stock value</small><b>{money(sales.inventoryValue)}</b></span>
                                <span><small>Low stock</small><b>{sales.lowStockItems || 0}</b></span>
                            </span>
                        )}
                        <span className="s-store__acts">
                            {main(store).map(([text, run], index) => <Button key={text} variant={index ? "secondary" : "primary"} onClick={run}>{text}</Button>)}
                            <MoreMenu label={`More for ${store.storeName}`} items={more(store)} />
                        </span>
                    </li>
                );
            })}
        </ul>
    );
}
