import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Loader2, Pencil, X } from "lucide-react";
import { useAuth } from "../../../auth/AuthContext";
import {
    downloadLeadEstimation,
    getLeadById,
    getLeadEstimations,
    getLeadFollowUpActivities,
    getLeadHistory,
    updateLeadStatus,
} from "../../../services/leadService";
import { getConversationForLead } from "../../../services/whatsappChatService";
import { ChatView } from "./WhatsAppChats";
import LeadProcurementDrawer from "./LeadProcurementDrawer";
import LeadFollowUpDrawer from "./LeadFollowupDrawer";
import LostReasonPicker from "./LostReasonPicker";
import { buildLostReason } from "./leadLostReasons";
import "./LeadWorkspace.css";

const STAGE_LABEL = {
    NEW: "New Lead",
    PROCUREMENT: "Procurement",
    FOLLOW_UP: "Follow-up",
    WON: "Won",
    LOST: "Lost",
};

const TABS = [
    { key: "chat", label: "Chat" },
    { key: "details", label: "Details" },
    { key: "procurement", label: "Procurement" },
    { key: "estimation", label: "Estimation" },
    { key: "history", label: "History" },
];

const errorText = (err, fallback) =>
    err?.response?.data?.message || err?.response?.data?.error || fallback;

const money = (v) =>
    v == null || v === "" ? "-" : `Rs. ${Number(v).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

const dateTime = (v) => (v ? new Date(v).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "-");
const dateOnly = (v) => (v ? new Date(v).toLocaleDateString([], { dateStyle: "medium" }) : "-");
const pretty = (v) => (v ? String(v).replaceAll("_", " ") : "-");

/* ---------- parts table (read only) ---------- */
function ItemsTable({ items, showProcurement }) {
    if (!items || items.length === 0) return <p className="lw-empty-table">No parts on this lead yet.</p>;
    return (
        <div className="lw-table-wrap">
            <table className="lw-table">
                {showProcurement ? (
                    <colgroup>
                        <col style={{ width: "35%" }} />
                        <col style={{ width: "25%" }} />
                        <col style={{ width: "10%" }} />
                        <col style={{ width: "15%" }} />
                        <col style={{ width: "15%" }} />
                    </colgroup>
                ) : (
                    <colgroup>
                        <col style={{ width: "50%" }} />
                        <col style={{ width: "35%" }} />
                        <col style={{ width: "15%" }} />
                    </colgroup>
                )}
                <thead>
                    <tr>
                        <th>{showProcurement ? "Part name" : "Requirement"}</th>
                        <th>Part number</th>
                        <th className="lw-th-qty">Qty</th>
                        {showProcurement && <th>MRP</th>}
                        {showProcurement && <th>Availability</th>}
                    </tr>
                </thead>
                <tbody>
                    {items.map((item) => (
                        <tr key={item.id}>
                            <td className="lw-td-part">
                                <div className="lw-part-name">
                                    {showProcurement
                                        ? ([item.productName, item.brandName].filter(Boolean).join(" · ") || item.requirement || "—")
                                        : (item.requirement || "—")}
                                </div>
                                {item.vehicleDescription ? <div className="lw-sub-text">{item.vehicleDescription}</div> : null}
                                {item.vin ? <div className="lw-sub-text">VIN: {item.vin}</div> : null}
                            </td>
                            <td>{item.partNumber || <span className="lw-pending">Pending</span>}</td>
                            <td className="lw-td-qty">{item.sellingQuantity ?? item.requestedQuantity ?? "—"}</td>
                            {showProcurement && <td>{money(item.quotedMrp)}</td>}
                            {showProcurement && (
                                <td>
                                    <span className={`lw-status-pill lw-status--${String(item.availabilityStatus || "").toLowerCase()}`}>
                                        {pretty(item.availabilityStatus)}
                                    </span>
                                </td>
                            )}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

/* ---------- Details tab ---------- */
function DetailsTab({ lead, status, onEditLead }) {
    const procurementComplete = status === "FOLLOW_UP" || status === "WON" || status === "LOST";
    const rows = [
        ["Customer", lead.customerName],
        ["Mobile", lead.customerPhone],
        ...(lead.vinNumber || lead.vin ? [["VIN Number", lead.vinNumber || lead.vin]] : []),
        ["Source", pretty(lead.source)],
        ["Store", lead.storeName],
        ["Salesperson", lead.salespersonName || "Not assigned"],
        ["Created", `${dateTime(lead.createdAt)}${lead.createdByName ? ` by ${lead.createdByName}` : ""}`],
        ["Stage", STAGE_LABEL[status] || status],
    ];
    if (lead.status === "LOST") rows.push(["Lost reason", lead.lostReason || "No reason recorded"]);
    if (lead.closedAt) rows.push(["Closed", dateTime(lead.closedAt)]);

    return (
        <div className="lw-pad lw-details-container">
            {/* Top row: Customer Info (Left) & Customer Requirement (Right) */}
            <div className="lw-details-top-grid">
                {/* 1. Customer Info Card */}
                <section className="lw-card lw-details-card" aria-label="Customer Info">
                    <div className="lw-card-head">
                        <h3 className="lw-card-title">Customer Info</h3>
                    </div>
                    <div className="lw-meta-grid">
                        {rows.map(([k, v]) => (
                            <div key={k} className="lw-meta-field">
                                <span className="lw-meta-label">{k}</span>
                                <span className="lw-meta-val">{v || "—"}</span>
                            </div>
                        ))}
                    </div>
                </section>

                {/* 2. Customer Requirement Card */}
                <section className="lw-card lw-requirement-card" aria-label="Customer requirement">
                    <div className="lw-card-head">
                        <h3 className="lw-card-title">Customer Requirement</h3>
                    </div>
                    <div className="lw-requirement-body">
                        <p className="lw-requirement-text">{lead.customerRequirement || "No requirement specified"}</p>
                    </div>
                </section>
            </div>

            {/* Below: Parts / Procurement Items Card */}
            <section className="lw-card lw-table-card" aria-label={procurementComplete ? "Procurement items" : "Parts"}>
                <div className="lw-card-head">
                    <div className="lw-card-title-group">
                        <h3 className="lw-card-title">{procurementComplete ? "Procurement items" : "Parts"}</h3>
                        <span className="lw-badge">{lead.items?.length || 0}</span>
                    </div>
                </div>
                <div className="lw-card-body">
                    <ItemsTable items={lead.items} showProcurement={procurementComplete} />
                </div>
            </section>

            {lead.status === "NEW" && onEditLead && (
                <div className="lw-details-actions">
                    <button type="button" className="lw-btn lw-btn--primary" onClick={() => onEditLead(lead)}>
                        Edit lead
                    </button>
                </div>
            )}
        </div>
    );
}

/* ---------- Estimation tab for a closed lead: past estimations ---------- */
function EstimationHistory({ leadId }) {
    const [rows, setRows] = useState(null);
    const [error, setError] = useState("");
    const [busyId, setBusyId] = useState(null);

    useEffect(() => {
        let cancelled = false;
        getLeadEstimations(leadId)
            .then((data) => !cancelled && setRows(Array.isArray(data) ? data : []))
            .catch((err) => !cancelled && setError(errorText(err, "Could not load the estimations.")));
        return () => {
            cancelled = true;
        };
    }, [leadId]);

    const open = async (row) => {
        setBusyId(row.id);
        setError("");
        try {
            const blob = await downloadLeadEstimation(leadId, row.id);
            const url = URL.createObjectURL(blob);
            window.open(url, "_blank", "noopener");
            setTimeout(() => URL.revokeObjectURL(url), 60000);
        } catch (err) {
            setError(errorText(err, "Could not open the PDF."));
        } finally {
            setBusyId(null);
        }
    };

    if (error) return <div className="lw-error">{error}</div>;
    if (!rows) return <div className="lw-center"><Loader2 className="lw-spin" size={20} /></div>;
    if (rows.length === 0) return <p className="lw-empty-table lw-pad">No estimation was created for this lead.</p>;
    return (
        <div className="lw-pad">
            <div className="lw-card">
                <div className="lw-card-head">
                    <div className="lw-card-title-group">
                        <h3 className="lw-card-title">Past Estimations</h3>
                        <span className="lw-badge">{rows.length}</span>
                    </div>
                </div>
                <ul className="lw-list">
                    {rows.map((row) => (
                        <li key={row.id}>
                            <div>
                                <strong>Estimation #{row.id}</strong>
                                <div className="lw-muted">{dateOnly(row.estimationDate)} · Total {money(row.totalMrp)}</div>
                            </div>
                            <button type="button" className="lw-btn lw-btn--small" disabled={busyId === row.id} onClick={() => open(row)}>
                                {busyId === row.id ? "Opening..." : "Open PDF"}
                            </button>
                        </li>
                    ))}
                </ul>
            </div>
        </div>
    );
}

/* ---------- History tab ---------- */
function HistoryTab({ lead }) {
    const [activities, setActivities] = useState(null);
    const [history, setHistory] = useState([]);
    const [error, setError] = useState("");

    useEffect(() => {
        let cancelled = false;
        Promise.all([getLeadFollowUpActivities(lead.id), getLeadHistory(lead.id)])
            .then(([data, events]) => {
                if (cancelled) return;
                setActivities(Array.isArray(data) ? data : []);
                setHistory(Array.isArray(events) ? events : []);
            })
            .catch((err) => !cancelled && setError(errorText(err, "Could not load lead history.")));
        return () => {
            cancelled = true;
        };
    }, [lead.id]);

    const events = history
        .filter(event => !["FOLLOW_UP_ACTIVITY", "PROCUREMENT_ACTIVITY", "FOLLOW_UP_SCHEDULED"].includes(event.eventType))
        .map(event => ({
            at: event.createdAt,
            title: String(event.eventType || "Activity").replaceAll("_", " ").toLowerCase().replace(/\b\w/g, c => c.toUpperCase()),
            text: [event.actorName ? `By ${event.actorName}.` : "", event.previousValue ? `From ${event.previousValue}.` : "",
                event.newValue ? `To ${event.newValue}.` : "", event.details || ""].filter(Boolean).join(" "),
        }));
    if (lead.createdAt && !history.some(event => event.eventType === "LEAD_CREATED")) {
        events.push({
            at: lead.createdAt,
            title: "Lead created",
            text: `${lead.createdByName ? `By ${lead.createdByName}. ` : ""}Source: ${pretty(lead.source)}.`,
        });
    }
    (activities || []).forEach((a) =>
        events.push({
            at: a.createdAt,
            title: String(a.activityType || "FOLLOW_UP").replaceAll("_", " ").toLowerCase().replace(/\b\w/g, c => c.toUpperCase()),
            text: [
                a.createdByName ? `By ${a.createdByName}.` : "",
                a.customerResponseReason || "",
                a.nextFollowUpAt ? `Next follow-up: ${dateTime(a.nextFollowUpAt)}.` : "",
            ].filter(Boolean).join(" "),
        })
    );
    if (lead.closedAt && !history.some(event => event.eventType === "WON" || event.eventType === "LOST")) {
        events.push({
            at: lead.closedAt,
            title: lead.status === "WON" ? "Marked Won" : "Marked Lost",
            text: lead.status === "LOST" ? lead.lostReason || "No reason recorded." : "",
        });
    }
    events.sort((a, b) => new Date(a.at) - new Date(b.at));

    return (
        <div className="lw-pad lw-history-container">
            {error && <div className="lw-error">{error}</div>}
            {!activities && !error && <div className="lw-center"><Loader2 className="lw-spin" size={20} /></div>}
            {activities && (
                <div className="lw-card lw-history-card">
                    <div className="lw-card-head">
                        <div className="lw-card-title-group">
                            <h3 className="lw-card-title">Lead History &amp; Activities</h3>
                            <span className="lw-badge">{events.length}</span>
                        </div>
                    </div>
                    <div className="lw-history-body">
                        <ol className="lw-timeline">
                            {events.map((e, i) => (
                                <li key={i}>
                                    <strong>{e.title}</strong>
                                    <span className="lw-muted"> · {dateTime(e.at)}</span>
                                    {e.text && <p>{e.text}</p>}
                                </li>
                            ))}
                        </ol>
                    </div>
                </div>
            )}
            <p className="lw-note">Lead assignments, stage changes, procurement, follow-ups, customer changes and outcomes are recorded here.</p>
        </div>
    );
}

/* ---------- the drawer ---------- */
export default function LeadWorkspaceDrawer({ lead, stage, userRole, initialTab = null, onClose, onUpdated, onToast, onEditLead, onChatActivity }) {
    const { hasPermission } = useAuth();
    // FND-20: the chat tab calls WHATSAPP.VIEW endpoints; Super Administrator / platform reach does not imply it.
    const showChat = hasPermission?.("WHATSAPP.VIEW") === true;

    const [full, setFull] = useState(null);
    const [conversation, setConversation] = useState(undefined); // undefined = loading, null = no chat
    const [tab, setTab] = useState(() => {
        if (initialTab) return initialTab;
        if (stage === "PROCUREMENT") return "procurement";
        if (stage === "FOLLOW_UP") return "estimation";
        return "details";
    });
    const [loadError, setLoadError] = useState("");

    const [lostOpen, setLostOpen] = useState(false);
    const [lostChoice, setLostChoice] = useState("");
    const [lostNote, setLostNote] = useState("");
    const [busy, setBusy] = useState(false);
    const [lostError, setLostError] = useState("");
    // Header state shared with the embedded procurement / follow-up drawers: the item-count badge (they
    // report their count through onItemCountChange) and the customer-edit toggle (header pencil button).
    // These were referenced but never declared, so the drawer threw a ReferenceError when it rendered.
    const [workspaceItemsCount, setWorkspaceItemsCount] = useState(() =>
        Array.isArray(lead?.items) ? lead.items.length : 0
    );
    const [isEditingCustomer, setIsEditingCustomer] = useState(false);

    const leadId = lead.id;
    const closed = stage === "WON" || stage === "LOST";

    // a stable function, so the chat's refresh timer is not restarted when the board re-renders
    const chatActivityRef = useRef(onChatActivity);
    useEffect(() => {
        chatActivityRef.current = onChatActivity;
    });
    const handleChatActivity = useCallback(() => chatActivityRef.current?.(), []);

    // If an initial tab was requested (e.g. user clicked the WhatsApp icon to open Chat)
    useEffect(() => {
        if (initialTab) {
            setTab(initialTab);
        }
    }, [initialTab]);

    // load the full lead and the chat (a lead can have no chat)
    const loadFull = useCallback(async () => {
        try {
            const res = await getLeadById(leadId);
            setFull(res);
            setWorkspaceItemsCount(Array.isArray(res?.items) ? res.items.length : 0);
        } catch (err) {
            setLoadError(errorText(err, "Could not load this lead."));
        }
    }, [leadId]);

    useEffect(() => {
        let cancelled = false;
        loadFull();
        if (!showChat) {
            setConversation(null);
            return () => { cancelled = true; };
        }
        getConversationForLead(leadId)
            .then((c) => !cancelled && setConversation(c))
            .catch(() => !cancelled && setConversation(null));
        return () => {
            cancelled = true;
        };
    }, [leadId, loadFull, showChat]);

    // when a stage changes (for example procurement is finished), refresh the details
    useEffect(() => {
        loadFull();
    }, [stage, loadFull]);

    const lostText = buildLostReason(lostChoice, lostNote);

    const confirmLost = async () => {
        if (!lostText || busy) return;
        setBusy(true);
        setLostError("");
        try {
            await updateLeadStatus(leadId, "LOST", lostText);
            onToast?.(`${lead.leadNumber || "Lead"} marked as Lost.`, "success");
            onUpdated?.();
            onClose?.();
        } catch (err) {
            setLostError(errorText(err, "Could not mark this lead as Lost."));
        } finally {
            setBusy(false);
        }
    };

    const data = full || lead;
    const name = data.customerName || lead.customerName || "Customer";
    const isProcurementTab = tab === "procurement";
    const isEstimationTab = tab === "estimation";
    const showHeaderBadgeAndEdit = isProcurementTab || isEstimationTab;
    const canEditCustomer = isProcurementTab
        ? (stage === "NEW" || stage === "PROCUREMENT")
        : (stage === "FOLLOW_UP");

    return (
        <div className="lw-root">
            <header className="lw-header">
                <div className="lw-header-main">
                    <div className="lw-header-title-row">
                        <div className="lw-title-lead-id">
                            <span className="lw-eyebrow">LEAD</span>
                            <h2>{lead.leadNumber || `LEAD-${lead.id}`}</h2>
                        </div>
                        {showHeaderBadgeAndEdit && (
                            <span className="lw-items-badge">{workspaceItemsCount} Items</span>
                        )}
                        {showHeaderBadgeAndEdit && canEditCustomer && (
                            <button
                                type="button"
                                className={`lw-edit-btn${isEditingCustomer ? " is-active" : ""}`}
                                onClick={() => setIsEditingCustomer((prev) => !prev)}
                                aria-label={isEditingCustomer ? "Finish editing customer info" : "Edit customer info"}
                                title={isEditingCustomer ? "Done editing" : "Edit customer info"}
                            >
                                {isEditingCustomer ? <Check size={14} /> : <Pencil size={13} />}
                            </button>
                        )}
                    </div>
                    {!showHeaderBadgeAndEdit && (
                        <div className="lw-sub">
                            <span>{name}</span>
                            <span className={`lw-stage lw-stage--${String(stage).toLowerCase()}`}>{STAGE_LABEL[stage] || stage}</span>
                        </div>
                    )}
                </div>
                <div className="lw-header-actions">
                    {!closed && (
                        <button type="button" className="lw-btn lw-btn--lost" onClick={() => { setLostOpen(true); setLostError(""); }}>
                            Lost
                        </button>
                    )}
                    <button type="button" className="lw-close" onClick={onClose} aria-label="Close lead">
                        <X size={18} />
                    </button>
                </div>
            </header>

            <nav className="lw-tabs" role="tablist">
                {TABS.filter((t) => t.key !== "chat" || showChat).map((t) => (
                    <button
                        key={t.key}
                        type="button"
                        role="tab"
                        aria-selected={tab === t.key}
                        className={`lw-tab${tab === t.key ? " is-active" : ""}`}
                        onClick={() => setTab(t.key)}
                    >
                        {t.label}
                    </button>
                ))}
            </nav>

            <div className="lw-body">
                {loadError && <div className="lw-error">{loadError}</div>}
                {tab === null && <div className="lw-center"><Loader2 className="lw-spin" size={20} /></div>}

                {tab === "chat" && (
                    conversation ? (
                        <div className="lw-chat">
                            <ChatView embedded conversation={conversation} onActivity={handleChatActivity} />
                        </div>
                    ) : (
                        <p className="lw-muted lw-pad">
                            This lead has no WhatsApp chat. Leads from calls, walk-ins, or from before WhatsApp was
                            connected have no chat.
                        </p>
                    )
                )}

                {tab === "details" && <DetailsTab lead={data} status={stage} onEditLead={onEditLead} />}

                {tab === "procurement" && (
                    stage === "NEW" || stage === "PROCUREMENT" ? (
                        <div className="lw-embed">
                            <LeadProcurementDrawer
                                lead={data}
                                userRole={userRole}
                                onUpdated={onUpdated}
                                onClose={onClose}
                                onToast={onToast}
                                isWorkspaceEmbedded={true}
                                externalEditingCustomer={isEditingCustomer}
                                onToggleCustomerEdit={() => setIsEditingCustomer((v) => !v)}
                                onItemCountChange={setWorkspaceItemsCount}
                            />
                        </div>
                    ) : (
                        <div className="lw-pad">
                            <p className="lw-muted">Procurement is finished for this lead.</p>
                            <ItemsTable items={data.items} showProcurement />
                        </div>
                    )
                )}

                {tab === "estimation" && (
                    stage === "FOLLOW_UP" ? (
                        <div className="lw-embed">
                            <LeadFollowUpDrawer
                                lead={data}
                                onUpdated={onUpdated}
                                onClose={onClose}
                                onToast={onToast}
                                isWorkspaceEmbedded={true}
                                externalEditingCustomer={isEditingCustomer}
                                onToggleCustomerEdit={() => setIsEditingCustomer((v) => !v)}
                                onItemCountChange={setWorkspaceItemsCount}
                            />
                        </div>
                    ) : closed ? (
                        <EstimationHistory leadId={leadId} />
                    ) : (
                        <p className="lw-muted lw-pad">
                            The estimation and the Won button come after procurement, when the lead is in Follow-up.
                        </p>
                    )
                )}

                {tab === "history" && <HistoryTab lead={data} />}
            </div>

            {lostOpen && (
                <div className="lw-modal-backdrop" onClick={() => !busy && setLostOpen(false)}>
                    <div className="lw-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
                        <h3>Mark this lead as Lost</h3>
                        <p className="lw-muted">A Lost lead is closed and cannot be changed again.</p>
                        <LostReasonPicker
                            choice={lostChoice}
                            note={lostNote}
                            onChoiceChange={setLostChoice}
                            onNoteChange={setLostNote}
                            disabled={busy}
                        />
                        {lostError && <div className="lw-error" role="alert">{lostError}</div>}
                        <div className="lw-modal-actions">
                            <button type="button" className="lw-btn" onClick={() => setLostOpen(false)} disabled={busy}>
                                Cancel
                            </button>
                            <button type="button" className="lw-btn lw-btn--lost-solid" onClick={confirmLost} disabled={busy || !lostText}>
                                {busy ? "Saving..." : "Mark as Lost"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}