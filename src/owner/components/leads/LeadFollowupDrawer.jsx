import { formatDate } from "../../../utils/formatDate";
import { useCallback, useEffect, useMemo, useState } from "react";
import { X, Trash2, Download, Plus, Pencil, Check, RotateCcw } from "lucide-react";

import {
  getLeadById,
  updateLeadStatus,
  deleteLeadProcurementItem,
  submitLeadCustomerChanges,
  createLeadFollowUpActivity,
  getLeadFollowUpActivities,
} from "../../../services/leadService";

import { formatMrp, procurementTotal } from "./procurementUiUtils";
import "./LeadProcurementDrawer.css";
import LeadEstimationPreview from "./LeadEstimationPreview";
import CustomerChangesTable from "./CustomerChangesTable";
import { prepareCustomerChanges } from "./leadWorkflowUtils";
import CustomerRequirementTable from "./CustomerRequirementTable";
import ActivityLogStream from "./ActivityLogStream";
import LostReasonPicker from "./LostReasonPicker";
import { buildLostReason } from "./leadLostReasons";
import useConfirm from "../../../components/ui/useConfirm";
import { useAuth } from "../../../auth/AuthContext";

const STATUS_OPTIONS = ["FOLLOW_UP", "WON", "LOST"];

function todayDate() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function scheduleParts(value) {
  if (!value) return { followUpDate: "", followUpTime: "" };
  const [followUpDate = "", rawTime = ""] = String(value).split("T");
  return { followUpDate, followUpTime: rawTime.slice(0, 5) };
}

function firstValue(...values) {
  return values.find(
    (v) => v !== null && v !== undefined && String(v).trim() !== ""
  );
}

function statusLabel(value) {
  const text = String(value || "").replaceAll("_", " ").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function MetaField({ label, value, editing, onChange }) {
  return (
    <label className={`fu-meta-field${editing ? " is-editing" : ""}${!editing && /not assigned/i.test(String(value || "")) ? " is-unassigned" : ""}`}>
      <span>{label}</span>
      <input type="text" value={value} readOnly={!editing} onChange={(e) => onChange?.(e.target.value)} />
    </label>
  );
}

const FU_BASE_MIN_WIDTH = 980;
const FU_RESIZE_MAX = 520;
const FU_STORAGE_KEY = "d2w_lead_estimation_col_widths";

const readSavedColWidths = () => {
  try {
    const raw = localStorage.getItem(FU_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

const FU_COLUMNS = [
  { key: "pn",     label: "Part Number",  min: 100, nominal: 140 },
  { key: "name",   label: "Part Name",    min: 140, nominal: 220 },
  { key: "mrp",    label: "MRP",          min: 85,  nominal: 105 },
  { key: "qty",    label: "Req. Qty",     min: 60,  nominal: 80 },
  { key: "src",    label: "Source",       min: 70,  nominal: 90 },
  { key: "vendor", label: "Vendor",       min: 85,  nominal: 115 },
  { key: "avail",  label: "Availability", min: 100, nominal: 130 },
  { key: "eta",    label: "ETA",          min: 85,  nominal: 110 },
];

export default function LeadFollowUpDrawer({
  lead,
  onClose,
  onUpdated,
  onToast,
  onCustomerEdit,
  assignees,
  isWorkspaceEmbedded = false,
  externalEditingCustomer,
  onToggleCustomerEdit,
  onItemCountChange,
}) {
  const [confirm, confirmDialog] = useConfirm();
  const [fullLead, setFullLead] = useState(() => lead || null);
  const [loading, setLoading] = useState(() => !lead?.items?.length && !lead?.customerRequirement);
  const [busy, setBusy] = useState(false);
  const [colPx, setColPx] = useState(() => readSavedColWidths());

const startColResize = useCallback((col, event) => {
  event.preventDefault();
  event.stopPropagation();
  const startX = event.clientX;
  const startW = event.currentTarget.parentElement.getBoundingClientRect().width;
  const onMove = (e) => {
    const next = Math.min(FU_RESIZE_MAX, Math.max(col.min, Math.round(startW + e.clientX - startX)));
    setColPx((prev) => {
      const updated = { ...prev, [col.key]: next };
      return updated;
    });
  };
  const onUp = () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    setColPx((current) => {
      try {
        localStorage.setItem(FU_STORAGE_KEY, JSON.stringify(current));
      } catch { /* ignore */ }
      return current;
    });
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
}, []);

const resetColWidth = useCallback((key) => {
  setColPx((prev) => {
    if (!(key in prev)) return prev;
    const rest = { ...prev };
    delete rest[key];
    try {
      if (Object.keys(rest).length === 0) {
        localStorage.removeItem(FU_STORAGE_KEY);
      } else {
        localStorage.setItem(FU_STORAGE_KEY, JSON.stringify(rest));
      }
    } catch { /* ignore */ }
    return rest;
  });
}, []);

const revertAllColWidths = useCallback(() => {
  setColPx({});
  try {
    localStorage.removeItem(FU_STORAGE_KEY);
  } catch { /* ignore */ }
  onToast?.("Column widths reverted to default", "info");
}, [onToast]);

const colResized = Object.keys(colPx).length > 0;
const colTableStyle = colResized
  ? FU_COLUMNS.reduce(
      (style, col) => {
        const px = colPx[col.key];
        if (px != null) {
          style[`--fu-col-${col.key}`] = `${px}px`;
          style.__extra += Math.max(0, px - col.nominal);
        }
        return style;
      },
      { __extra: 0 },
    )
  : undefined;
if (colTableStyle) {
  colTableStyle["--fu-table-min"] = `${FU_BASE_MIN_WIDTH + colTableStyle.__extra}px`;
  delete colTableStyle.__extra;
}
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Actions follow the permission the backend checks for them.
  const { hasPermission } = useAuth();
  const canUpdateLead = hasPermission("LEADS.UPDATE");
  const canProcure = hasPermission("LEADS.PROCUREMENT");
  const canEstimate = hasPermission("LEADS.ESTIMATE");

  /* The next date/time is persisted with each follow-up activity. */
  const [schedule, setSchedule] = useState({ followUpDate: "", followUpTime: "" });

  const [status, setStatus] = useState(() => lead?.status || "FOLLOW_UP");
  const [lostChoice, setLostChoice] = useState("");
  const [lostNote, setLostNote] = useState("");
  const lostReason = buildLostReason(lostChoice, lostNote);

  const [addingRequirement, setAddingRequirement] = useState(false);
  const [editingRequirements, setEditingRequirements] = useState(false);
  const [changeDrafts, setChangeDrafts] = useState({});
  const [newRequirement, setNewRequirement] = useState("");
  const [newQuantity, setNewQuantity] = useState("1");

  const [previewOpen, setPreviewOpen] = useState(false);
  const downloading = false;

  /* ---- UI-only state: customer edit toggle + activity log ---- */
  const [localEditingCustomer, setLocalEditingCustomer] = useState(false);
  const editingCustomer = externalEditingCustomer !== undefined ? externalEditingCustomer : localEditingCustomer;
  const [customerEdits, setCustomerEdits] = useState({});
  const [activities, setActivities] = useState([]);

  // Sync prop updates immediately
  useEffect(() => {
    if (lead) {
      setFullLead((prev) => (prev ? { ...prev, ...lead } : lead));
      if (lead.items?.length || lead.customerRequirement) {
        setLoading(false);
      }
    }
  }, [lead]);

  /* ---------------- LOAD ---------------- */
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!lead?.id) {
        setLoading(false);
        return;
      }
      if (!lead?.items?.length && !fullLead?.items?.length) {
        setLoading(true);
      }
      setError("");
      try {
        const [data, savedActivities] = await Promise.all([
          getLeadById(lead.id), getLeadFollowUpActivities(lead.id),
        ]);
        if (cancelled) return;
        setFullLead(data);
        setStatus(data?.status || "FOLLOW_UP");
        const activityList = Array.isArray(savedActivities) ? savedActivities : [];
        setActivities(activityList.map(activity => ({
          id: activity.id, type: activity.activityType || "Note",
          text: activity.customerResponseReason || "", at: activity.createdAt,
          nextFollowUpAt: activity.nextFollowUpAt,
          createdByName: activity.createdByName,
        })));
        const latestSchedule = activityList.find(activity => activity.nextFollowUpAt)?.nextFollowUpAt;
        const restoredSchedule = scheduleParts(latestSchedule);
        setSchedule(latestSchedule && new Date(latestSchedule) > new Date()
          ? restoredSchedule : { followUpDate: "", followUpTime: "" });
      } catch (e) {
        if (!cancelled)
          setError(
            e?.response?.data?.message ||
              e?.response?.data?.error ||
              "Unable to load lead."
          );
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [lead?.id]);

  /* ---------------- DERIVED ---------------- */
  const customerName =
    firstValue(
      fullLead?.customerName,
      fullLead?.customer?.customerName,
      fullLead?.customer?.name,
      lead?.customerName
    ) || "Customer unavailable";

  const customerPhone =
    firstValue(
      fullLead?.customerPhone,
      fullLead?.customerMobile,
      fullLead?.customer?.mobileNumber,
      fullLead?.customer?.mobile,
      lead?.customerPhone
    ) || "Phone not available";

  const vinNumber = firstValue(
    fullLead?.vinNumber,
    fullLead?.vin,
    lead?.vinNumber,
    lead?.vin
  );

  const salespersonName =
    firstValue(
      fullLead?.salespersonName,
      fullLead?.salesperson?.salespersonName,
      fullLead?.salesperson?.name,
      lead?.salespersonName
    ) || "Not assigned";

  const leadNumber =
    firstValue(fullLead?.leadNumber, lead?.leadNumber) ||
    `LEAD-${lead?.id || ""}`;

  const customerRequirement =
    firstValue(fullLead?.customerRequirement, lead?.customerRequirement) ||
    "No requirement specified";

  const items = Array.isArray(fullLead?.items) ? fullLead.items : [];
  const totalMrp = procurementTotal(items);

  /* ---------------- UI-only derived + handlers ---------------- */
  const shownCustomer = {
    name: customerEdits.name ?? customerName,
    phone: customerEdits.phone ?? customerPhone,
    salesperson: customerEdits.salesperson ?? salespersonName,
  };

  const toggleCustomerEdit = () => {
    if (editingCustomer && Object.keys(customerEdits).length > 0) {
      // Optional hook: the parent may persist these. Nothing is saved here.
      onCustomerEdit?.({
        customerName: shownCustomer.name,
        customerPhone: shownCustomer.phone,
        salespersonName: shownCustomer.salesperson,
      });
    }
    if (onToggleCustomerEdit) {
      onToggleCustomerEdit();
    } else {
      setLocalEditingCustomer((current) => !current);
    }
  };

  useEffect(() => {
    onItemCountChange?.(items.length);
  }, [items.length, onItemCountChange]);

  const updateCustomerEdit = (field, value) =>
    setCustomerEdits((current) => ({ ...current, [field]: value }));

  const addActivity = async (type, text) => {
    if (Boolean(schedule.followUpDate) !== Boolean(schedule.followUpTime)) {
      setError("Enter both the next follow-up date and time, or leave both blank.");
      return false;
    }
    const nextFollowUpAt = schedule.followUpDate && schedule.followUpTime
      ? `${schedule.followUpDate}T${schedule.followUpTime}:00` : null;
    try {
      setError("");
      const saved = await createLeadFollowUpActivity(lead.id, {
        customerResponseReason: text,
        activityType: String(type).toUpperCase(),
        nextFollowUpAt,
      });
      setActivities(current => [{
        id: saved.id, type: saved.activityType || type,
        text: saved.customerResponseReason || text, at: saved.createdAt,
        nextFollowUpAt: saved.nextFollowUpAt,
        createdByName: saved.createdByName,
      }, ...current]);
      onUpdated?.();
      return true;
    } catch (e) {
      setError(e?.response?.data?.message || e?.response?.data?.error || "Unable to save this follow-up activity.");
      return false;
    }
  };

  const createdAt = fullLead?.createdAt;
  const trail = useMemo(() => {
    const entries = [...activities];
    if (createdAt) {
      entries.push({ id: "system-created", type: "System", text: `${leadNumber} created`, at: createdAt });
    }
    return entries;
  }, [activities, createdAt, leadNumber]);

  const statusDirty = status !== fullLead?.status;
  const latestScheduledAt = activities.find(activity => activity.nextFollowUpAt)?.nextFollowUpAt;
  const latestSchedule = scheduleParts(latestScheduledAt);
  const scheduleDirty = Boolean(schedule.followUpDate || schedule.followUpTime) && (
    schedule.followUpDate !== latestSchedule.followUpDate ||
    schedule.followUpTime !== latestSchedule.followUpTime
  );

  const summaryD2w = items.filter((item) => item.procurementSource === "LOCAL").length;
  const summaryVendor = items.filter((item) => item.procurementSource === "VENDOR").length;
  const summaryNotAvailable = items.filter((item) => item.procurementSource === "NOT_AVAILABLE").length;

  /* ---------------- DELETE ROW ---------------- */
  const handleDeleteItem = async (item) => {
    if (!item?.id || busy) return;

    const confirmed = await confirm({
      title: "Delete item?",
      message: `Delete ${item.requirement || item.productName || item.partNumber || "this item"}?`,
      confirmLabel: "Delete item",
      danger: true,
    });
    if (!confirmed) return;

    setBusy(true);
    setError("");
    setSuccess("");

    try {
      const response = await deleteLeadProcurementItem(lead.id, item.id);
      setFullLead(response);
      onUpdated?.(response);
    } catch (e) {
      const msg =
        e?.response?.data?.message ||
        e?.response?.data?.error ||
        "Unable to delete this item.";
      setError(msg);
      onToast?.(msg, "error");
    } finally {
      setBusy(false);
    }
  };

  /* ---------------- SEND TO PROCUREMENT ---------------- */
  const handleSendToProcurement = async () => {
    let payload;
    try {
      const quantity = Number(newQuantity);
      if (addingRequirement && (!newRequirement.trim() || !Number.isInteger(quantity) || quantity < 1))
        throw new Error("Enter a requirement description and positive whole quantity.");
      payload = prepareCustomerChanges(items, changeDrafts, addingRequirement ? [{
        requirement: newRequirement.trim(), quantity, reason: "Customer requirement added during follow-up"
      }] : []);
    } catch (e) { setError(e.message); return; }

    setBusy(true);
    setError("");
    setSuccess("");

    try {
      const response = await submitLeadCustomerChanges(lead.id, payload);
      setFullLead(response);
      onUpdated?.(response);
      onToast?.(`${leadNumber} sent back to Procurement`, "success");

      setNewRequirement("");
      setNewQuantity("1");
      setAddingRequirement(false);
      onClose?.();
    } catch (e) {
      const msg =
        e?.response?.data?.message ||
        e?.response?.data?.error ||
        "Unable to send to Procurement.";
      setError(msg);
      onToast?.(msg, "error");
    } finally {
      setBusy(false);
    }
  };

  /* ---------------- DOWNLOAD ESTIMATION ---------------- */
  const handleDownloadEstimation = () => {
    if (!items.length) { setError("No procurement items to estimate."); return; }
    setPreviewOpen(true);
  };

  /* ---------------- STATUS CHANGE ---------------- */
  const confirmStatus = async () => {
    if (!statusDirty && !scheduleDirty) {
      return;
    }
    if (statusDirty && status === "LOST" && !lostReason.trim()) {
      setError("Lost reason is required.");
      return;
    }
    if (scheduleDirty && (!schedule.followUpDate || !schedule.followUpTime)) {
      setError("Enter both the next follow-up date and time.");
      return;
    }
    setBusy(true);
    setError("");
    setSuccess("");

    try {
      if (scheduleDirty) {
        const scheduled = await createLeadFollowUpActivity(lead.id, {
          customerResponseReason: "Next follow-up scheduled",
          activityType: "NOTE",
          nextFollowUpAt: `${schedule.followUpDate}T${schedule.followUpTime}:00`,
        });
        setActivities(current => [{
          id: scheduled.id, type: scheduled.activityType || "NOTE",
          text: scheduled.customerResponseReason || "Next follow-up scheduled",
          at: scheduled.createdAt, nextFollowUpAt: scheduled.nextFollowUpAt,
          createdByName: scheduled.createdByName,
        }, ...current]);
      }
      if (statusDirty) {
        const updated = status === "LOST"
          ? await updateLeadStatus(lead.id, "LOST", lostReason.trim())
          : await updateLeadStatus(lead.id, status);
        setFullLead((prev) => ({ ...prev, ...updated }));
        onUpdated?.(updated);
        setSuccess(`Lead moved to ${status}.`);
        onToast?.(`Lead moved to ${status.replaceAll("_", " ")}`, "success");
        if (status === "WON" || status === "LOST") onClose?.();
      } else {
        setSuccess("Next follow-up date and time saved.");
        onToast?.("Next follow-up date and time saved.", "success");
        onUpdated?.();
      }
    } catch (e) {
      const msg =
        e?.response?.data?.message ||
        e?.response?.data?.error ||
        "Unable to update status.";
      setError(msg);
      onToast?.(msg, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fu-root lead-drawer-container">
      {confirmDialog}
      {/* ======================= HEADER ======================= */}
      {!isWorkspaceEmbedded && (
        <header className="fu-header">
          <div className="fu-header-top">
            <div>
              <div className="fu-eyebrow">CUSTOMER FOLLOW-UP</div>
              <div className="fu-title-row">
                <h2>{leadNumber}</h2>
                <span className="fu-badge">{items.length}</span>
                {canUpdateLead && (
                  <button
                    type="button"
                    className={`fu-icon-btn fu-edit-toggle${editingCustomer ? " is-active" : ""}`}
                    onClick={toggleCustomerEdit}
                    aria-pressed={editingCustomer}
                    aria-label={editingCustomer ? "Finish editing customer info" : "Edit customer info"}
                    title={editingCustomer ? "Done editing" : "Edit customer info"}
                  >
                    {editingCustomer ? <Check size={15} /> : <Pencil size={14} />}
                  </button>
                )}
              </div>
            </div>
            <button type="button" className="fu-icon-btn" onClick={onClose} aria-label="Close follow-up drawer">
              <X size={17} />
            </button>
          </div>
        </header>
      )}

      {/* ======================= BODY ======================= */}
      <div className="pd-procurement-layout fu-followup-layout">
        {/* ======================= LEFT COLUMN: Context & Info ======================= */}
        <div className="pd-col-info">
          {/* 1. Customer Info */}
          <section className="fu-info pd-card" aria-label="Customer details">
            <div className="pd-card-header-row">
              <h3 className="fu-section-title">Customer Info</h3>
              {!isWorkspaceEmbedded && canUpdateLead && (
                <button
                  type="button"
                  className={`fu-icon-btn fu-edit-toggle${editingCustomer ? " is-active" : ""}`}
                  onClick={toggleCustomerEdit}
                  aria-pressed={editingCustomer}
                  aria-label={editingCustomer ? "Finish editing customer info" : "Edit customer info"}
                  title={editingCustomer ? "Done editing" : "Edit customer info"}
                >
                  {editingCustomer ? <Check size={14} /> : <Pencil size={13} />}
                </button>
              )}
            </div>
            <div className="fu-meta-row">
              <MetaField
                label="Customer"
                value={shownCustomer.name}
                editing={editingCustomer}
                onChange={(v) => updateCustomerEdit("name", v)}
              />
              <MetaField
                label="Mobile"
                value={shownCustomer.phone}
                editing={editingCustomer}
                onChange={(v) => updateCustomerEdit("phone", v)}
              />
              {vinNumber && <MetaField label="VIN Number" value={vinNumber} />}
              <MetaField
                label="Salesperson"
                value={shownCustomer.salesperson}
                editing={editingCustomer}
                onChange={(v) => updateCustomerEdit("salesperson", v)}
              />
              <label className="fu-meta-field">
                <span>Created by</span>
                <input value={fullLead?.createdByName || "—"} readOnly />
              </label>
              <label className="fu-meta-field">
                <span>Procurement person</span>
                <input value={fullLead?.procurementUserName || "—"} readOnly />
              </label>
              <label className="fu-meta-field">
                <span>Lead ID</span>
                <input type="text" value={leadNumber} readOnly />
              </label>
              <label className={`fu-meta-field is-editing${!vinNumber ? " fu-meta-field--status-span" : ""}`}>
                <span>Status</span>
                <select value={status} onChange={(e) => setStatus(e.target.value)} disabled={busy}>
                  {STATUS_OPTIONS.map((st) => (
                    <option key={st} value={st}>{statusLabel(st)}</option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          {/* 2. Side-by-side: LEAD Assignment & Customer Requirement */}
          <div className="pd-mid-grid">
            <section className="pd-card pd-assignment-card" aria-label="Lead assignment details">
              <span className="pd-assign-label">LEAD ASSIGNMENT</span>
              <div className="pd-assignment-content">
                <div className="pd-assign-item">
                  <span className="pd-assign-label">Created by</span>
                  <span className="pd-assign-val">{fullLead?.createdByName || "—"}</span>
                </div>
                <div className="pd-assign-item">
                  <span className="pd-assign-label">Procurement person</span>
                  <span className="pd-assign-val">{fullLead?.procurementUserName || "—"}</span>
                </div>
                <div className="pd-assign-item">
                  <span className="pd-assign-label">Assigned salesperson</span>
                  <span className="pd-assign-val">{salespersonName}</span>
                </div>
              </div>
            </section>

            <div className="pd-req-wrapper">
              <CustomerRequirementTable
                requirement={customerRequirement}
                actions={canUpdateLead &&
                  <>
                    <button type="button" className="fu-btn fu-btn--outline fu-btn--sm"
                      disabled={busy || !items.length} onClick={() => setEditingRequirements(true)}>
                      Edit Requirements / Quantity
                    </button>
                    <button type="button" className="fu-btn fu-btn--outline fu-btn--sm"
                      onClick={() => setAddingRequirement(true)} disabled={busy || addingRequirement}>
                      <Plus size={14} /> Add Requirement
                    </button>
                  </>
                }
              >
                {editingRequirements && (
                  <div className="fu-panel edit-requirement-card-wrapper">
                    <div className="edit-requirement-scroll edit-requirement-table-container">
                      <CustomerChangesTable items={items} drafts={changeDrafts} disabled={busy}
                        onChange={(id, draft) => setChangeDrafts(current => ({ ...current, [id]: draft }))} />
                    </div>
                    {!addingRequirement && (
                      <div className="fu-panel-actions">
                        <button type="button" className="fu-btn fu-btn--outline fu-btn--sm" disabled={busy}
                          onClick={handleSendToProcurement}>Send to Procurement</button>
                        <button type="button" className="fu-btn fu-btn--ghost fu-btn--sm requirement-cancel-btn" disabled={busy}
                          onClick={() => { setEditingRequirements(false); setChangeDrafts({}); }}>Cancel</button>
                      </div>
                    )}
                  </div>
                )}

                {addingRequirement && (
                  <div className="fu-panel">
                    <div className="fu-panel-fields">
                      <label className="fu-field">
                        <span>Customer requirement description</span>
                        <textarea
                          className="fu-textarea"
                          rows={3}
                          value={newRequirement}
                          disabled={busy}
                          onChange={(e) => setNewRequirement(e.target.value)}
                          placeholder="What does the customer want to add or change?"
                        />
                      </label>
                      <label className="fu-field fu-field--qty">
                        <span>Quantity</span>
                        <input className="fu-input" type="number" min="1" step="1" value={newQuantity}
                          disabled={busy} onChange={(e) => setNewQuantity(e.target.value)} />
                      </label>
                    </div>
                    <div className="fu-panel-actions">
                      <button type="button" className="fu-btn fu-btn--outline fu-btn--sm"
                        onClick={handleSendToProcurement} disabled={busy || !newRequirement.trim()}>
                        {busy ? "Sending..." : "Send to Procurement"}
                      </button>
                      <button type="button" className="fu-btn fu-btn--ghost fu-btn--sm requirement-cancel-btn"
                        onClick={() => { setAddingRequirement(false); setNewRequirement(""); setNewQuantity("1"); }}
                        disabled={busy}>
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </CustomerRequirementTable>
            </div>
          </div>

          {/* 3. Next Follow-up */}
          <section className="pd-card fu-schedule" aria-label="Next follow-up schedule">
            <div className="fu-schedule-header">
              <h3 className="fu-side-title">Next Follow-up</h3>
            </div>
            <p className="als-hint">The date and time are saved with the next activity note.</p>
            <div className="fu-schedule-row">
              <label className="fu-meta-field is-editing">
                <span>Follow-up date</span>
                <input type="date" min={todayDate()} value={schedule.followUpDate} disabled={busy}
                  onChange={(e) => setSchedule((c) => ({ ...c, followUpDate: e.target.value }))} />
              </label>
              <label className="fu-meta-field is-editing">
                <span>Follow-up time</span>
                <input type="time" value={schedule.followUpTime} disabled={busy}
                  onChange={(e) => setSchedule((c) => ({ ...c, followUpTime: e.target.value }))} />
              </label>
            </div>
          </section>

          {/* 4. Activity & Notes */}
          <div className="pd-activity-wrapper">
            <ActivityLogStream entries={trail} onAdd={addActivity} disabled={busy} />
          </div>
        </div>

        {/* ======================= RIGHT COLUMN: Full-Height Procurement Items ======================= */}
        <div className="pd-col-procurement">
          {error && <div className="pd-alert pd-alert--error">{error}</div>}
          {success && <div className="pd-alert pd-alert--success">{success}</div>}

          {status === "LOST" && (
            <section className="fu-lost pd-card">
              <LostReasonPicker
                choice={lostChoice}
                note={lostNote}
                onChoiceChange={setLostChoice}
                onNoteChange={setLostNote}
                disabled={busy}
              />
            </section>
          )}

          {/* ---------- Procurement items table spanning full height ---------- */}
          <section className="pd-card pd-table-card lpt-card">
            <div className="lpt-head">
              <div className="lpt-title">
                <h3>Procurement Items</h3>
                <span className="lpt-count">{items.length}</span>
              </div>
              <div className="lpt-chips" aria-label="Procurement summary">
                <span className="lpt-chip lpt-chip--total"><i />Total <strong>{items.length}</strong></span>
                <span className="lpt-chip lpt-chip--d2w"><i />D2W <strong>{summaryD2w}</strong></span>
                <span className="lpt-chip lpt-chip--vendor"><i />Vendor <strong>{summaryVendor}</strong></span>
                <span className="lpt-chip lpt-chip--na"><i />Not Available <strong>{summaryNotAvailable}</strong></span>
              </div>
              <div className="lpt-total-chip" aria-label="Total MRP">
                <span>Total MRP</span>
                <strong>{formatMrp(totalMrp)}</strong>
              </div>
              {colResized && (
                <button
                  type="button"
                  className="fu-revert-cols-btn"
                  title="Revert column widths to default"
                  onClick={revertAllColWidths}
                >
                  <RotateCcw size={12} />
                  <span>Revert columns</span>
                </button>
              )}
            </div>

            {items.length === 0 ? (
              <div className="lpt-state">No procurement items recorded for this lead.</div>
            ) : (
              <div className="lpt-table-wrap pd-table-wrap">
               <table className={`lpt-table lpt-table--followup-lite procurement-grid-table${colResized ? " is-col-resized" : ""}`} style={colTableStyle}>
                  <colgroup>
                    <col style={{ width: colPx.pn ? `${colPx.pn}px` : "140px" }} />
                    <col style={{ width: colPx.name ? `${colPx.name}px` : "220px" }} />
                    <col style={{ width: colPx.mrp ? `${colPx.mrp}px` : "105px" }} />
                    <col style={{ width: colPx.qty ? `${colPx.qty}px` : "80px" }} />
                    <col style={{ width: colPx.src ? `${colPx.src}px` : "90px" }} />
                    <col style={{ width: colPx.vendor ? `${colPx.vendor}px` : "115px" }} />
                    <col style={{ width: colPx.avail ? `${colPx.avail}px` : "130px" }} />
                    <col style={{ width: colPx.eta ? `${colPx.eta}px` : "110px" }} />
                    <col style={{ width: "50px" }} />
                  </colgroup>
                                    <thead>
                    <tr>
                      {FU_COLUMNS.map((col) => (
                        <th key={col.key} className="fu-th-resizable">
                          {col.label}
                          <span
                            className="fu-col-resizer"
                            role="separator"
                            aria-orientation="vertical"
                            aria-label={`Resize ${col.label} column (double-click to reset)`}
                            onPointerDown={(e) => startColResize(col, e)}
                            onDoubleClick={() => resetColWidth(col.key)}
                          />
                        </th>
                      ))}
                      <th className="lpt-col-action pd-th-action" style={{ width: "50px" }}>Action</th>
                    </tr>
                  </thead>
                  <tbody></tbody>
                  <tbody>
                    {items.map((item, index) => (
                      <tr key={item.id || index}>
                        <td className="lpt-td">{item.partNumber || "—"}</td>
                        <td className="lpt-td">
                          <strong>{item.productName || item.requirement || "—"}</strong>
                        </td>
                        <td className="lpt-td">{formatMrp(item.quotedMrp)}</td>
                        <td className="lpt-td">{item.requestedQuantity || "—"}</td>
                        <td className="lpt-td">
                          {item.procurementSource === "LOCAL"
                            ? "D2W"
                            : item.procurementSource === "VENDOR"
                            ? "Vendor"
                            : (item.procurementSource || "—").replaceAll("_", " ")}
                        </td>
                        <td className="lpt-td">{item.selectedVendorName || "—"}</td>
                        <td className="lpt-td">{(item.availabilityStatus || "—").replaceAll("_", " ")}</td>
                        <td className="lpt-td">{formatDate(item.estimatedAvailabilityDate)}</td>
                        <td className="lpt-td lpt-col-action">
                          {canProcure && (
                            <button
                              type="button"
                              className="lpt-row-remove delete-icon-btn"
                              onClick={() => handleDeleteItem(item)}
                              disabled={busy}
                              aria-label={`Delete item ${item.partNumber || index + 1}`}
                              title="Delete item"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>

      {previewOpen && <LeadEstimationPreview leadId={lead.id} itemIds={items.map(item => item.id)}
        onClose={() => setPreviewOpen(false)} onDownloaded={() => onToast?.("Estimation downloaded.", "success")} />}

      {/* ======================= FOOTER ======================= */}
      <footer className="fu-footer">
        <button type="button" className="fu-btn fu-btn--ghost" onClick={onClose} disabled={busy || downloading}>
          Close
        </button>
        <div className="fu-footer-primary">
          {canUpdateLead && (
            <button type="button" className="fu-btn fu-btn--outline" onClick={confirmStatus}
              disabled={busy || (!statusDirty && !scheduleDirty) || (statusDirty && status === "LOST" && !lostReason.trim())}>
              {busy ? "Saving..." : "Save Changes"}
            </button>
          )}
          {canEstimate && (
            <button type="button" className="fu-btn fu-btn--primary" onClick={handleDownloadEstimation}
              disabled={busy || downloading || items.length === 0}>
              <Download size={14} />
              {downloading ? "Preparing..." : "Download Estimation / Proforma (PDF)"}
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}