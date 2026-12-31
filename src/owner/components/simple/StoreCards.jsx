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
        <ul className="entity-grid">
            {stores.map((store) => {
                const place = [store.address, store.district].filter(Boolean).join(", ");
                const sales = salesOf[String(store.id)];
                return (
                    <li key={store.id} className="entity-card">
                        <div className="entity-card__head">
                            <span className="entity-card__title">
                                <span className="tint tint--green" aria-hidden="true"><Store size={18} /></span>
                                <span>
                                    <b>{store.storeName}</b>
                                    {store.storeCode && <small>{store.storeCode}</small>}
                                </span>
                            </span>
                            <MoreMenu label={`More for ${store.storeName}`} items={more(store)} />
                        </div>
                        {(place || store.phone || (store.gstno && !isValidGstin(store.gstno))) && (
                            <div className="entity-card__meta">
                                {place && <small><MapPin size={13} aria-hidden="true" />{place}</small>}
                                {store.gstno && !isValidGstin(store.gstno) && <small className="is-wrong"><TriangleAlert size={13} aria-hidden="true" />GST number {store.gstno} is not valid</small>}
                                {store.phone && <small><Phone size={13} aria-hidden="true" />{store.phone}</small>}
                            </div>
                        )}
                        {sales && (
                            <div className="entity-card__stats entity-card__stats--3">
                                <span className="entity-stat"><small>Sales</small><b>{money(sales.revenue)}</b></span>
                                <span className="entity-stat"><small>Orders</small><b>{sales.totalOrders || 0}</b></span>
                                <span className="entity-stat"><small>Not paid</small><b>{money(sales.unpaidAmount)}</b></span>
                                <span className="entity-stat"><small>Stock value</small><b>{money(sales.inventoryValue)}</b></span>
                                <span className="entity-stat"><small>Low stock</small><b>{sales.lowStockItems || 0}</b></span>
                            </div>
                        )}
                        <div className="entity-card__foot">
                            <span className="entity-card__acts">
                                {main(store).map(([text, run], index) => (
                                    <Button key={text} small variant={index ? "secondary" : "primary"} onClick={run}>
                                        {text}
                                    </Button>
                                ))}
                            </span>
                        </div>
                    </li>
                );
            })}
        </ul>
    );
}
