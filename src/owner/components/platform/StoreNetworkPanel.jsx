import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Store } from "lucide-react";
import { EmptyState, ErrorState } from "./DashboardPrimitives";
import { formatCount } from "./format";

/*
 * Store network, from the totals GET /stores returns with every page (totalElements, activeStores,
 * inactiveStores, mainStores, warehouses). Nothing here is estimated or trended.
 *
 * Form: location type is one whole split into at most three parts, so it is a segmented ring with
 * the total in the centre and every part's exact count and share in the legend (values are never
 * read from angles). Operational status is a single ratio, so it is a two-part split bar.
 * The ring is shown whenever there is at least one location. When only one part is non-zero it is
 * drawn as one complete, gap-free circle (that part is 100% of the network); a total of zero shows
 * the empty state instead.
 *
 * Colours follow the entity: stores = blue, warehouses = teal (same as their overview cards);
 * "type not set" is a neutral, not a series hue. Blue/teal pass the dataviz palette validator;
 * their tritan separation needs secondary encoding, which the labelled legend and 2px gaps give.
 */
const SIZE = 220;
const STROKE = 22;
const RADIUS = (SIZE - STROKE) / 2 - 6;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const GAP = 3;

const pct = (value, total) => (total > 0 ? Math.round((value / total) * 100) : 0);

function Ring({ parts, total, focus, onFocus }) {
    const shown = parts.filter((part) => part.value > 0);
    // A lone part is the whole network: draw it as a full circle, with no separator gap.
    const single = shown.length === 1;
    const focused = parts.find((part) => part.key === focus);
    let offset = 0;
    return (
        <div className="pd-ring-wrap">
            <svg
                className="pd-ring"
                viewBox={`0 0 ${SIZE} ${SIZE}`}
                role="img"
                aria-label={`Location type: ${parts.map((p) => `${p.label} ${p.value}`).join(", ")}`}
                data-focus={focus || undefined}
                onMouseLeave={() => onFocus(null)}
            >
                <circle className="pd-ring-track" cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} strokeWidth={STROKE} />
                {shown.map((part) => {
                    const length = (part.value / total) * CIRCUMFERENCE;
                    const dash = single ? CIRCUMFERENCE : Math.max(length - GAP, 1);
                    const segment = (
                        <circle
                            key={part.key}
                            className="pd-ring-seg"
                            cx={SIZE / 2}
                            cy={SIZE / 2}
                            r={RADIUS}
                            stroke={part.color}
                            strokeWidth={focus === part.key ? STROKE + 4 : STROKE}
                            strokeDasharray={single ? undefined : `${dash} ${CIRCUMFERENCE - dash}`}
                            strokeDashoffset={single ? undefined : -offset}
                            data-on={focus === part.key || undefined}
                            onMouseEnter={() => onFocus(part.key)}
                        />
                    );
                    offset += length;
                    return segment;
                })}
            </svg>
            <div className="pd-ring-center" aria-hidden="true">
                <span className="pd-ring-value pd-num">{formatCount(focused ? focused.value : total)}</span>
                <span className="pd-ring-label">{focused ? focused.label : "Total locations"}</span>
                {focused && <span className="pd-ring-share pd-num">{pct(focused.value, total)}% of network</span>}
            </div>
        </div>
    );
}

export default function StoreNetworkPanel({ stores, canViewStores, onRetry }) {
    const [focus, setFocus] = useState(null);
    const data = stores.data;
    const untyped = data ? Math.max(0, data.total - data.mainStores - data.warehouses) : 0;

    const parts = data
        ? [
              { key: "stores", label: "Retail stores", sub: "Selling locations", value: data.mainStores, color: "var(--pd-blue)" },
              { key: "warehouses", label: "Warehouses", sub: "Stock-holding locations", value: data.warehouses, color: "var(--pd-teal)" },
              // store_type is nullable, so typed counts can fall short of the total.
              ...(untyped > 0
                  ? [{ key: "untyped", label: "Type not set", sub: "No store type recorded", value: untyped, color: "var(--pd-idle-mark)" }]
                  : []),
          ]
        : [];

    return (
        <section className="pd-card" aria-labelledby="pd-network-title">
            <div className="pd-card-head">
                <div>
                    <h2 className="pd-card-title" id="pd-network-title">Store network</h2>
                    <div className="pd-card-caption">Every store and warehouse across all organizations</div>
                </div>
                {canViewStores && (
                    <Link to="/owner/stores" className="pd-link">
                        Stores &amp; outlets <ArrowRight size={14} strokeWidth={1.75} />
                    </Link>
                )}
            </div>

            {stores.status === "error" ? (
                <ErrorState message={stores.error} onRetry={onRetry} />
            ) : stores.status === "loading" ? (
                <div className="pd-card-body pd-network" aria-label="Loading store network">
                    <span className="pd-skeleton" style={{ width: 200, height: 200, borderRadius: "50%" }} />
                    <div className="pd-legend-list">
                        {[0, 1, 2].map((i) => (
                            <span key={i} className="pd-skeleton" style={{ height: 40, marginBottom: 8 }} />
                        ))}
                    </div>
                </div>
            ) : data.total === 0 ? (
                <EmptyState icon={Store} title="No stores yet">
                    Stores and warehouses appear here once an organization adds its first location.
                </EmptyState>
            ) : (
                <div className="pd-card-body">
                    <div className="pd-network">
                        <Ring parts={parts} total={data.total} focus={focus} onFocus={setFocus} />
                        <div className="pd-legend-list" onMouseLeave={() => setFocus(null)}>
                            {parts.map((part) => (
                                <button
                                    key={part.key}
                                    type="button"
                                    className="pd-legend-row"
                                    data-on={focus === part.key || undefined}
                                    onMouseEnter={() => setFocus(part.key)}
                                    onFocus={() => setFocus(part.key)}
                                    onBlur={() => setFocus(null)}
                                    aria-label={`${part.label}: ${part.value}, ${pct(part.value, data.total)}%`}
                                >
                                    <span className="pd-swatch" style={{ background: part.color }} />
                                    <span className="pd-legend-name">
                                        {part.label}
                                        <span className="pd-legend-sub">{part.sub}</span>
                                    </span>
                                    <span className="pd-legend-count pd-num">{formatCount(part.value)}</span>
                                    <span className="pd-legend-share pd-num">{pct(part.value, data.total)}%</span>
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="pd-status-split">
                        <div className="pd-split-head">
                            <span className="pd-split-title">Operational status</span>
                            <span className="pd-card-caption pd-num">
                                {pct(data.active, data.total)}% of {formatCount(data.total)} locations active
                            </span>
                        </div>
                        <div
                            className="pd-split-bar"
                            role="img"
                            aria-label={`Active ${data.active}, inactive ${data.inactive}`}
                        >
                            {data.active > 0 && (
                                <span className="pd-split-seg" style={{ flexGrow: data.active, background: "var(--pd-good-mark)" }} />
                            )}
                            {data.inactive > 0 && (
                                <span className="pd-split-seg" style={{ flexGrow: data.inactive, background: "var(--pd-idle-mark)" }} />
                            )}
                        </div>
                        <div className="pd-split-legend">
                            <span>
                                <span className="pd-swatch" style={{ background: "var(--pd-good-mark)" }} />
                                Active <strong className="pd-num">{formatCount(data.active)}</strong>
                            </span>
                            <span>
                                <span className="pd-swatch" style={{ background: "var(--pd-idle-mark)" }} />
                                Inactive <strong className="pd-num">{formatCount(data.inactive)}</strong>
                            </span>
                        </div>
                    </div>
                </div>
            )}
        </section>
    );
}
