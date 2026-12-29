import { useCallback, useRef, useEffect, useMemo, useState, lazy, Suspense } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../../auth/AuthContext";
import {
    AlertCircle,
    AlertTriangle,
    CheckCircle2,
    ChevronRight,
    Filter,
    Globe,
    LoaderCircle,
    PackageCheck,
    Phone,
    Plus,
    Search,
    Store,
    Trophy,
    User,
    UserPlus,
    Users,
    X,
} from "lucide-react";


import {
    getLeads,
    updateLead,
    completeLeadProcurement,
} from "../../../services/leadService";
import {
    getCustomerByMobile,
    saveCustomer,
    searchCustomersByStore,
} from "../../../services/customerService";
import {
    createSalesperson,
    getSalespersons,
} from "../../../services/salespersonService";

import "./LeadList.css";
import LeadKanbanCard from "./LeadKanbanCard";
import { getLeadChatLinks } from "../../../services/whatsappChatService";
import toast from "react-hot-toast";

// Lazy-load heavy drawer components to optimize initial route loading
const LeadCreate = lazy(() => import("./LeadCreate"));
const LeadProcurementDrawer = lazy(() => import("./LeadProcurementDrawer"));
const LeadFollowUpDrawer = lazy(() => import("./LeadFollowupDrawer"));
const LeadWorkspaceDrawer = lazy(() => import("./LeadWorkspaceDrawer"));

/* ============================================================
   STAGE DEFINITIONS  (Proforma removed)
   ============================================================ */

const STAGES = [
    { key: "NEW",         label: "New Leads",          Icon: UserPlus,     dotColor: "#4a8fc7", bg: "#EAF3FF", border: "#D8E8FC", activeBorder: "#0b62a8" },
    { key: "PROCUREMENT", label: "Procurement",        Icon: PackageCheck, dotColor: "#64748B", bg: "#ECEEF2", border: "#E3E6EB", activeBorder: "#9333EA" },
    { key: "FOLLOW_UP",   label: "Customer Follow-up", Icon: Phone,        dotColor: "#EAB308", bg: "#FEF7DC", border: "#F8ECC2", activeBorder: "#D97706" },
    { key: "WON",         label: "Won",                Icon: Trophy,       dotColor: "#22C55E", bg: "#E8F8EE", border: "#D0F0DC", activeBorder: "#16A34A" },
    { key: "LOST",        label: "Lost",               Icon: X,            dotColor: "#EF4444", bg: "#FDF2F2", border: "#FCE0E0", activeBorder: "#DC2626" },
];

const KPI_DEFINITIONS = [
    { key: "total",    label: "Total Leads",    Icon: Users,  stage: "ALL",        color: "#0b62a8", bg: "#f0f2f5" },
    { key: "followUp", label: "Follow-ups Due", Icon: Phone,  stage: "FOLLOW_UP",  color: "#d97706", bg: "#fef3c7" },
    { key: "won",      label: "Won Leads",      Icon: Trophy, stage: "WON",        color: "#16a34a", bg: "#dcfce7" },
    { key: "lost",     label: "Lost Leads",     Icon: X,      stage: "LOST",       color: "#dc2626", bg: "#fee2e2" },
];

const STATUS_MAP = {
    NEW: "NEW",
    PROCUREMENT: "PROCUREMENT",
    PROCUREMENT_COMPLETED: "FOLLOW_UP",
    FOLLOW_UP: "FOLLOW_UP",
    FOLLOWUP: "FOLLOW_UP",
    WON: "WON",
    LOST: "LOST",
};

/* ============================================================
   HELPERS
   ============================================================ */

const firstValue = (...values) =>
    values.find(
        (item) =>
            item !== null &&
            item !== undefined &&
            String(item).trim() !== ""
    );

const getRawStatus = (lead) => String(lead?.status || "").toUpperCase();

const getLeadSearchValues = (lead) =>
    [
        lead.id,
        lead.leadNumber,
        lead.customerName,
        lead.customer?.name,
        lead.customerPhone,
        lead.customerRequirement,
        lead.notes,
        lead.storeName,
        lead.salespersonName,
        lead.createdByName,
        lead.status,
        ...(lead.items || []).flatMap((item) => [
            item.requirement,
            item.vehicleDescription,
            item.vin,
            item.productName,
            item.brandName,
            item.brandname,
            item.partNumber,
            item.hsnCode,
            item.selectedVendorName,
            item.availabilityStatus,
            item.procurementSource,
        ]),
    ]
        .filter((value) => value != null)
        .map((value) => String(value).toLowerCase());

const hasProcurementData = (lead) =>
    Array.isArray(lead?.items) &&
    lead.items.some((item) => item?.partNumber?.trim());

const getStage = (lead) => {
    const rawStatus = getRawStatus(lead);
    if (rawStatus === "NEW" && hasProcurementData(lead)) {
        return "PROCUREMENT";
    }
    return STATUS_MAP[rawStatus] || "NEW";
};

/* ============================================================
   KPI CARD
   ============================================================ */

function KpiCard({ definition, count, selected, onClick }) {
    const Icon = definition.Icon;
    return (
        <button
            type="button"
            className={`ref-kpi-card${selected ? " is-selected" : ""}`}
            onClick={onClick}
            aria-pressed={selected}
            title={`Filter by ${definition.label}`}
        >
            <span className="ref-kpi-icon-wrap" aria-hidden="true">
                <Icon size={16} strokeWidth={2.2} />
            </span>
            <span className="ref-kpi-info">
                <span className="ref-kpi-label">{definition.label}</span>
                <strong className="ref-kpi-value">{count}</strong>
            </span>
        </button>
    );
}

/* ============================================================
   LEAD FORM FIELDS  (reusable 2-column grid, used by Overview/Edit)
   viewMode only changes the look; typing in view mode is caught by
   the parent's change handlers, which switch the drawer to edit mode.
   ============================================================ */

const EDIT_SOURCE_OPTIONS = [
    { value: "PHONE",     label: "Phone"     },
    { value: "WHATSAPP",  label: "WhatsApp"  },
    { value: "WALK_IN",   label: "Walk-in"   },
    { value: "WEBSITE",   label: "Website"   },
    { value: "INSTAGRAM", label: "Instagram" },
    { value: "FACEBOOK",  label: "Facebook"  },
    { value: "INDIAMART", label: "IndiaMART" },
    { value: "REFERRAL",  label: "Referral"  },
    { value: "OTHER",     label: "Other"     },
];

function FieldHint({ message, found }) {
    if (!message) return null;
    return (
        <div className={found ? "lf-hint lf-hint--ok" : "lf-hint"}>
            {found && <CheckCircle2 size={12} />}
            {message}
        </div>
    );
}

function LeadFormFields({
    viewMode = false,
    customerMobile,
    onCustomerMobileChange,
    customerLoading,
    customerMessage,
    customerFound,
    customerName,
    source,
    onSourceChange,
    salespersonMobile,
    onSalespersonMobileChange,
    salespersonMessage,
    salespersonFound,
    showLocation = false,
    location = "",
    onLocationChange,
    showAssignTo = false,
    assignTo = "",
    onAssignToChange,
    requirement,
    onRequirementChange,
}) {
    return (
        <div className={`lf-grid${viewMode ? " lf-grid--view" : ""}`}>
            {/* Row 1: Customer Mobile | Customer Name */}
            <div className="lf-field">
                <label>Customer Mobile</label>
                <div className="lf-input-wrap">
                    <Search size={14} />
                    <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        value={customerMobile}
                        onChange={onCustomerMobileChange}
                        placeholder="10-digit mobile number"
                    />
                    {customerLoading && <span className="lookup-spinner" />}
                </div>
                <FieldHint message={customerMessage} found={customerFound} />
            </div>

            <div className="lf-field">
                <label>Customer Name</label>
                <input
                    className="lf-input"
                    type="text"
                    value={customerName}
                    placeholder="Auto-filled from mobile"
                    readOnly
                />
            </div>

            {/* Row 2: Lead Source | Salesperson Mobile */}
            <div className="lf-field">
                <label>Lead Source</label>
                <select
                    className="lf-input"
                    value={source}
                    onChange={(e) => onSourceChange(e.target.value)}
                >
                    <option value="">Select source</option>
                    {EDIT_SOURCE_OPTIONS.map((item) => (
                        <option key={item.value} value={item.value}>
                            {item.label}
                        </option>
                    ))}
                </select>
            </div>

            <div className="lf-field">
                <label>Salesperson Mobile</label>
                <div className="lf-input-wrap">
                    <Search size={14} />
                    <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        value={salespersonMobile}
                        onChange={onSalespersonMobileChange}
                        placeholder="10-digit mobile number"
                    />
                </div>
                <FieldHint
                    message={salespersonMessage}
                    found={salespersonFound}
                />
            </div>

            {/* Row 3: Location | Assign To (only if present on the lead) */}
            {showLocation && (
                <div className="lf-field">
                    <label>Location</label>
                    <input
                        className="lf-input"
                        type="text"
                        value={location}
                        onChange={(e) => onLocationChange?.(e.target.value)}
                        placeholder="Location"
                    />
                </div>
            )}

            {showAssignTo && (
                <div className="lf-field">
                    <label>Assign To</label>
                    <input
                        className="lf-input"
                        type="text"
                        value={assignTo}
                        onChange={(e) => onAssignToChange?.(e.target.value)}
                        placeholder="Assignee"
                    />
                </div>
            )}

            {/* Full width */}
            <div className="lf-field lf-field--full">
                <label>Customer Requirement</label>
                <textarea
                    className="lf-input lf-textarea"
                    rows={5}
                    value={requirement}
                    onChange={(e) => onRequirementChange(e.target.value)}
                    placeholder="Customer requirement..."
                />
            </div>
        </div>
    );
}

/* ============================================================
   LEAD OVERVIEW / EDIT DRAWER CONTENT
   initialMode: "view" (card click) | "edit" (Edit button)
   ============================================================ */

const normalizeEditSource = (value) => {
    if (value == null) return "";
    const raw = String(value).trim();
    if (!raw) return "";
    const exact = EDIT_SOURCE_OPTIONS.find(
        (item) => item.value.toLowerCase() === raw.toLowerCase()
    );
    if (exact) return exact.value;
    const label = EDIT_SOURCE_OPTIONS.find(
        (item) => item.label.toLowerCase() === raw.toLowerCase()
    );
    return label ? label.value : raw.toUpperCase().replace(/\s+/g, "_");
};

const EMPTY_EDIT_CUSTOMER = {
    customerName: "",
    mobileNumber: "",
    customerType: "WALK_IN",
    gstRegistrationType: "UNREGISTERED",
    gstin: "",
    legalName: "",
};

function EditLeadModal({ lead, initialMode = "edit", canEdit = true, onClose, onSaved }) {

    /* ---- drawer mode: "view" | "edit" ---- */
    // Store RBAC F2: without LEADS.UPDATE the drawer stays a read-only overview.
    const [mode, setMode] = useState(canEdit ? initialMode : "view");
    const isView = mode === "view";
    // Any edit interaction while in Overview flips the drawer to Edit mode (only with LEADS.UPDATE)
    const enterEdit = () => { if (canEdit) setMode((current) => (current === "view" ? "edit" : current)); };

    const [storeId] = useState(
        String(lead?.storeId ?? lead?.store?.id ?? "")
    );

    // Optional fields: shown only when the lead actually carries them
    const hasLocationField =
        lead?.location != null || lead?.storeLocation != null;
    const hasAssignField =
        lead?.assignedTo != null || lead?.assignedToName != null;

    const [initialSnapshot] = useState({
        customerId: lead?.customerId ?? lead?.customer?.id ?? "",
        salespersonId: lead?.salespersonId ?? lead?.salesperson?.id ?? "",
        source: normalizeEditSource(
            lead?.source ?? lead?.sourceName ?? lead?.leadSource ?? ""
        ),
        customerRequirement: lead?.customerRequirement || "",
        location: lead?.location ?? lead?.storeLocation ?? "",
        assignTo: lead?.assignedTo ?? lead?.assignedToName ?? "",
    });

    const [customerMobile, setCustomerMobile] = useState(
        firstValue(
            lead?.customerPhone,
            lead?.customerMobile,
            lead?.customer?.mobileNumber,
            lead?.customer?.mobile,
            lead?.phone,
            lead?.mobile
        ) || ""
    );
    const [customerName, setCustomerName] = useState(
        firstValue(
            lead?.customerName,
            lead?.customer?.customerName,
            lead?.customer?.name
        ) || ""
    );
    const [selectedCustomer, setSelectedCustomer] = useState(
        lead?.customerId || lead?.customer?.id
            ? {
                  id: lead?.customerId ?? lead?.customer?.id,
                  customerName:
                      firstValue(
                          lead?.customerName,
                          lead?.customer?.customerName,
                          lead?.customer?.name
                      ) || "",
                  mobileNumber:
                      firstValue(
                          lead?.customerPhone,
                          lead?.customerMobile,
                          lead?.customer?.mobileNumber,
                          lead?.customer?.mobile
                      ) || "",
              }
            : null
    );
    const [customerMessage, setCustomerMessage] = useState("");
    const [customerLoading, setCustomerLoading] = useState(false);
    const [customerModalOpen, setCustomerModalOpen] = useState(false);
    const [customerForm, setCustomerForm] = useState(EMPTY_EDIT_CUSTOMER);
    const [savingCustomer, setSavingCustomer] = useState(false);

    const [salespersons, setSalespersons] = useState([]);
    const [salespersonMobile, setSalespersonMobile] = useState(
        firstValue(
            lead?.salespersonMobile,
            lead?.salesperson?.mobileNumber,
            lead?.salesperson?.mobile
        ) || ""
    );
    const [salespersonName, setSalespersonName] = useState(
        firstValue(
            lead?.salespersonName,
            lead?.salesperson?.salespersonName,
            lead?.salesperson?.name
        ) || ""
    );
    const [selectedSalesperson, setSelectedSalesperson] = useState(
        lead?.salespersonId || lead?.salesperson?.id
            ? {
                  id: lead?.salespersonId ?? lead?.salesperson?.id,
                  salespersonName:
                      firstValue(
                          lead?.salespersonName,
                          lead?.salesperson?.salespersonName,
                          lead?.salesperson?.name
                      ) || "",
                  mobileNumber:
                      firstValue(
                          lead?.salespersonMobile,
                          lead?.salesperson?.mobileNumber,
                          lead?.salesperson?.mobile
                      ) || "",
              }
            : null
    );
    const [salespersonMessage, setSalespersonMessage] = useState("");
    const [salespersonModalOpen, setSalespersonModalOpen] = useState(false);
    const [salespersonForm, setSalespersonForm] = useState({
        salespersonName: "",
        mobileNumber: "",
    });
    const [savingSalesperson, setSavingSalesperson] = useState(false);

    const [source, setSource] = useState(
        normalizeEditSource(
            lead?.source ??
                lead?.sourceName ??
                lead?.leadSource ??
                lead?.leadSourceName
        )
    );
    const [customerRequirement, setCustomerRequirement] = useState(
        lead?.customerRequirement || ""
    );
    const [location, setLocation] = useState(
        lead?.location ?? lead?.storeLocation ?? ""
    );
    const [assignTo, setAssignTo] = useState(
        lead?.assignedTo ?? lead?.assignedToName ?? ""
    );
    const [saving, setSaving] = useState(false);

    /* ---- dirty detection ---- */
    const hasChanges = useMemo(() => {
        const s = initialSnapshot;
        return (
            String(selectedCustomer?.id || "") !== String(s.customerId || "") ||
            String(selectedSalesperson?.id || "") !==
                String(s.salespersonId || "") ||
            (source || "") !== (s.source || "") ||
            customerRequirement.trim() !==
                (s.customerRequirement || "").trim() ||
            (hasLocationField &&
                String(location).trim() !== String(s.location || "").trim()) ||
            (hasAssignField &&
                String(assignTo).trim() !== String(s.assignTo || "").trim())
        );
    }, [
        initialSnapshot,
        selectedCustomer?.id,
        selectedSalesperson?.id,
        source,
        customerRequirement,
        location,
        assignTo,
        hasLocationField,
        hasAssignField,
    ]);

    /* ---- load salespersons ---- */
    useEffect(() => {
        let cancelled = false;
        if (!storeId) return undefined;
        const load = async () => {
            try {
                const response = await getSalespersons(Number(storeId));
                if (cancelled) return;
                const list = Array.isArray(response) ? response : [];
                setSalespersons(list);
                const salespersonId =
                    lead?.salespersonId ?? lead?.salesperson?.id;
                if (salespersonId) {
                    const existing = list.find(
                        (item) =>
                            String(item?.id ?? item?.salespersonId) ===
                            String(salespersonId)
                    );
                    if (existing) {
                        setSelectedSalesperson(existing);
                        setSalespersonMobile(
                            existing?.mobileNumber ??
                                existing?.mobile ??
                                salespersonMobile
                        );
                        setSalespersonName(
                            existing?.salespersonName ??
                                existing?.name ??
                                salespersonName
                        );
                        setSalespersonMessage("Existing salesperson selected.");
                    }
                }
            } catch (error) {
                console.error("Unable to load salespersons:", error);
            }
        };
        load();
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [storeId, lead]);

    /* ---- resolve customer mobile if missing ---- */
    useEffect(() => {
        let cancelled = false;
        if (!storeId || selectedCustomer?.mobileNumber || !selectedCustomer?.id)
            return undefined;
        const name = firstValue(
            lead?.customerName,
            lead?.customer?.customerName,
            lead?.customer?.name
        );
        if (!name) return undefined;
        const resolve = async () => {
            try {
                const result = await searchCustomersByStore(
                    Number(storeId),
                    name
                );
                if (cancelled || !Array.isArray(result)) return;
                const existing = result.find(
                    (item) =>
                        String(item?.id ?? item?.customerId) ===
                        String(selectedCustomer.id)
                );
                if (existing) {
                    setSelectedCustomer(existing);
                    setCustomerMobile(
                        existing?.mobileNumber ?? existing?.mobile ?? ""
                    );
                    setCustomerName(
                        existing?.customerName ?? existing?.name ?? name
                    );
                    setCustomerMessage("Existing customer selected.");
                }
            } catch (error) {
                console.warn("Unable to resolve customer mobile:", error);
            }
        };
        resolve();
        return () => { cancelled = true; };
    }, [storeId, selectedCustomer?.id, selectedCustomer?.mobileNumber, lead]);

    /* ---- customer lookup ---- */
    const lookupCustomer = async (mobile) => {
        if (!storeId || !/^\d{10}$/.test(mobile)) return;
        setCustomerLoading(true);
        setCustomerMessage("");
        try {
            const found = await getCustomerByMobile(mobile, Number(storeId));
            if (found) {
                setSelectedCustomer(found);
                setCustomerName(found?.customerName ?? found?.name ?? "");
                setCustomerMobile(found?.mobileNumber ?? found?.mobile ?? mobile);
                setCustomerMessage("Existing customer selected.");
            } else {
                setCustomerForm({
                    ...EMPTY_EDIT_CUSTOMER,
                    mobileNumber: mobile,
                });
                setCustomerModalOpen(true);
            }
        } catch (error) {
            if (
                error?.response?.status === 404 ||
                error?.response?.status === 204
            ) {
                setCustomerForm({
                    ...EMPTY_EDIT_CUSTOMER,
                    mobileNumber: mobile,
                });
                setCustomerModalOpen(true);
            } else {
                setCustomerMessage(
                    error?.response?.data?.message ||
                        "Unable to check customer."
                );
            }
        } finally {
            setCustomerLoading(false);
        }
    };

    const handleCustomerMobileChange = (event) => {
        enterEdit();
        const value = event.target.value.replace(/\D/g, "").slice(0, 10);
        setCustomerMobile(value);
        setCustomerMessage("");
        if (String(selectedCustomer?.mobileNumber || "") !== value) {
            setSelectedCustomer(null);
            setCustomerName("");
        }
        if (value.length === 10) lookupCustomer(value);
    };

    const handleSaveCustomer = async () => {
        const name = customerForm.customerName.trim();
        const mobile = customerForm.mobileNumber.trim();
        if (!name) return toast.error("Customer name is required.");
        if (!/^\d{10}$/.test(mobile))
            return toast.error("Enter a valid 10-digit mobile number.");
        const requiresGst =
            customerForm.customerType !== "WALK_IN" &&
            customerForm.gstRegistrationType === "REGISTERED";
        if (requiresGst && !/^[0-9A-Za-z]{15}$/.test(customerForm.gstin.trim()))
            return toast.error("A valid 15-character GSTIN is required.");
        if (requiresGst && !customerForm.legalName.trim())
            return toast.error("Legal name is required for registered customers.");
        setSavingCustomer(true);
        try {
            const saved = await saveCustomer({
                customerName: name,
                mobileNumber: mobile,
                customerType: customerForm.customerType,
                gstRegistrationType:
                    customerForm.customerType === "WALK_IN"
                        ? "UNREGISTERED"
                        : customerForm.gstRegistrationType,
                gstin: requiresGst
                    ? customerForm.gstin.trim().toUpperCase()
                    : null,
                legalName: requiresGst ? customerForm.legalName.trim() : null,
                storeId: Number(storeId),
            });
            setSelectedCustomer(saved);
            setCustomerMobile(saved?.mobileNumber || mobile);
            setCustomerName(saved?.customerName || name);
            setCustomerMessage(
                saved?.alreadyExisted
                ? "Existing customer selected. Saved details were not changed."
                : "New customer created."
            );
            setCustomerModalOpen(false);
        } catch (error) {
            toast.error(
                error?.response?.data?.message ||
                    error?.response?.data?.error ||
                    "Unable to save customer."
            );
        } finally {
            setSavingCustomer(false);
        }
    };

    /* ---- salesperson lookup ---- */
    const lookupSalesperson = (mobile) => {
        if (!storeId || !/^\d{10}$/.test(mobile)) return;
        const found = salespersons.find(
            (item) =>
                String(item?.mobileNumber ?? item?.mobile ?? "") === mobile
        );
        if (found) {
            setSelectedSalesperson(found);
            setSalespersonName(found?.salespersonName ?? found?.name ?? "");
            setSalespersonMobile(found?.mobileNumber ?? found?.mobile ?? mobile);
            setSalespersonMessage("Existing salesperson selected.");
            return;
        }
        setSalespersonForm({ salespersonName: "", mobileNumber: mobile });
        setSalespersonModalOpen(true);
    };

    const handleSalespersonMobileChange = (event) => {
        enterEdit();
        const value = event.target.value.replace(/\D/g, "").slice(0, 10);
        setSalespersonMobile(value);
        setSalespersonMessage("");
        if (String(selectedSalesperson?.mobileNumber || "") !== value) {
            setSelectedSalesperson(null);
            setSalespersonName("");
        }
        if (value.length === 10) lookupSalesperson(value);
    };

    const handleSaveSalesperson = async () => {
        const name = salespersonForm.salespersonName.trim();
        const mobile = salespersonForm.mobileNumber.trim();
        if (!name) return toast.error("Salesperson name is required.");
        if (!/^\d{10}$/.test(mobile))
            return toast.error("Enter a valid 10-digit mobile number.");
        setSavingSalesperson(true);
        try {
            const saved = await createSalesperson({
                salespersonName: name,
                mobileNumber: mobile,
                storeId: Number(storeId),
            });
            setSalespersons((current) => [...current, saved]);
            setSelectedSalesperson(saved);
            setSalespersonMobile(saved?.mobileNumber || mobile);
            setSalespersonName(saved?.salespersonName || name);
            setSalespersonMessage("New salesperson created.");
            setSalespersonModalOpen(false);
        } catch (error) {
            toast.error(
                error?.response?.data?.message ||
                    error?.response?.data?.error ||
                    "Unable to save salesperson."
            );
        } finally {
            setSavingSalesperson(false);
        }
    };

    /* ---- save lead ---- */
    const handleSave = async () => {
        if (!selectedCustomer?.id)
            return toast.error("Please select or create the customer.");
        if (!customerRequirement.trim())
            return toast.error("Customer requirement is required.");
        if (!source) return toast.error("Lead source is required.");
        setSaving(true);
        try {
            const payload = {
                customerId: selectedCustomer.id,
                salespersonId:
                    selectedSalesperson?.id ??
                    selectedSalesperson?.salespersonId ??
                    null,
                source,
                customerRequirement: customerRequirement.trim(),
            };
            // Verify these field names against your backend DTO
            if (hasLocationField) payload.location = String(location).trim();
            if (hasAssignField) payload.assignedTo = String(assignTo).trim();

            const updatedLead = await updateLead(lead.id, payload);
            onSaved?.(updatedLead);
        } catch (error) {
            toast.error(
                error?.response?.data?.message ||
                    error?.response?.data?.error ||
                    "Unable to update lead."
            );
        } finally {
            setSaving(false);
        }
    };

    const updateCustomerForm = (field, value) => {
        setCustomerForm((current) => {
            const next = { ...current, [field]: value };
            if (field === "customerType" && value === "WALK_IN") {
                next.gstRegistrationType = "UNREGISTERED";
                next.gstin = "";
            }
            if (field === "gstRegistrationType" && value === "UNREGISTERED") {
                next.gstin = "";
            }
            return next;
        });
    };

    return (
        <section className={`lead-ov${isView ? " lead-ov--view" : ""}`}>
            {/* HEADER */}
            <header className="lead-ov-header">
                <div>
                    <div className="lead-ov-eyebrow">LEAD MANAGEMENT</div>
                    <h1 className="lead-ov-title">
                        {isView ? "Lead Overview" : "Edit Lead"}
                    </h1>
                </div>
                <button
                    type="button"
                    className="lead-ov-close"
                    onClick={onClose}
                    aria-label="Close"
                >
                    <X size={16} />
                </button>
            </header>

            {/* BODY */}
            <div className="lead-ov-body">
                <LeadFormFields
                    viewMode={isView}
                    customerMobile={customerMobile}
                    onCustomerMobileChange={handleCustomerMobileChange}
                    customerLoading={customerLoading}
                    customerMessage={customerMessage}
                    customerFound={!!selectedCustomer}
                    customerName={customerName}
                    source={source}
                    onSourceChange={(value) => {
                        enterEdit();
                        setSource(value);
                    }}
                    salespersonMobile={salespersonMobile}
                    onSalespersonMobileChange={handleSalespersonMobileChange}
                    salespersonMessage={salespersonMessage}
                    salespersonFound={!!selectedSalesperson}
                    showLocation={hasLocationField}
                    location={location}
                    onLocationChange={(value) => {
                        enterEdit();
                        setLocation(value);
                    }}
                    showAssignTo={hasAssignField}
                    assignTo={assignTo}
                    onAssignToChange={(value) => {
                        enterEdit();
                        setAssignTo(value);
                    }}
                    requirement={customerRequirement}
                    onRequirementChange={(value) => {
                        enterEdit();
                        setCustomerRequirement(value);
                    }}
                />
            </div>

            {/* FOOTER */}
            <footer className="lead-ov-footer">
                {isView ? (
                    <button
                        type="button"
                        className="lead-ov-btn lead-ov-btn--ghost"
                        onClick={onClose}
                    >
                        Close
                    </button>
                ) : (
                    <>
                        <button
                            type="button"
                            className="lead-ov-btn lead-ov-btn--ghost"
                            onClick={onClose}
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            className="lead-ov-btn lead-ov-btn--primary"
                            onClick={handleSave}
                            disabled={saving || !hasChanges}
                        >
                            {saving ? "Saving..." : "Update Changes"}
                        </button>
                    </>
                )}
            </footer>

            {/* CUSTOMER MODAL */}
            {customerModalOpen && (
                <div className="modal-overlay">
                    <div className="modal-card modal-small">
                        <div className="modal-header">
                            <div>
                                <span className="modal-kicker">CUSTOMER</span>
                                <h2>Create Customer</h2>
                            </div>
                            <button
                                type="button"
                                className="modal-close"
                                onClick={() => setCustomerModalOpen(false)}
                            >
                                <X size={15} />
                            </button>
                        </div>
                        <div className="modal-body">
                            <div className="mobile-lock-card">
                                <span>Mobile Number</span>
                                <strong>{customerForm.mobileNumber}</strong>
                            </div>
                            <div className="lead-field">
                                <label>
                                    Customer Name <span>*</span>
                                </label>
                                <input
                                    value={customerForm.customerName}
                                    onChange={(e) =>
                                        updateCustomerForm(
                                            "customerName",
                                            e.target.value
                                        )
                                    }
                                    autoFocus
                                />
                            </div>
                            <div className="lead-field">
                                <label>
                                    Customer Type <span>*</span>
                                </label>
                                <select
                                    value={customerForm.customerType}
                                    onChange={(e) =>
                                        updateCustomerForm(
                                            "customerType",
                                            e.target.value
                                        )
                                    }
                                >
                                    <option value="WALK_IN">Walk-in</option>
                                    <option value="RETAIL">Retail</option>
                                    <option value="WHOLESALE">Wholesale</option>
                                    <option value="BUSINESS">Business</option>
                                </select>
                            </div>
                            {customerForm.customerType !== "WALK_IN" && (
                                <>
                                    <div className="lead-field">
                                        <label>GST Registration</label>
                                        <select
                                            value={
                                                customerForm.gstRegistrationType
                                            }
                                            onChange={(e) =>
                                                updateCustomerForm(
                                                    "gstRegistrationType",
                                                    e.target.value
                                                )
                                            }
                                        >
                                            <option value="UNREGISTERED">
                                                Unregistered
                                            </option>
                                            <option value="REGISTERED">
                                                Registered
                                            </option>
                                        </select>
                                    </div>
                                    {customerForm.gstRegistrationType ===
                                        "REGISTERED" && (
                                        <div className="lead-field">
                                            <label>
                                                GSTIN <span>*</span>
                                            </label>
                                            <input
                                                value={customerForm.gstin}
                                                maxLength={15}
                                                onChange={(e) =>
                                                    updateCustomerForm(
                                                        "gstin",
                                                        e.target.value.toUpperCase()
                                                    )
                                                }
                                            />
                                            <label>
                                                Legal Name <span>*</span>
                                            </label>
                                            <input
                                                value={customerForm.legalName}
                                                maxLength={200}
                                                onChange={(e) =>
                                                    updateCustomerForm("legalName", e.target.value)
                                                }
                                                aria-label="Legal Name"
                                            />
                                        </div>
                                    )}
                                </>
                            )}
                        </div>
                        <div className="modal-footer">
                            <button
                                type="button"
                                className="secondary-button"
                                onClick={() => setCustomerModalOpen(false)}
                                disabled={savingCustomer}
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                className="primary-button"
                                onClick={handleSaveCustomer}
                                disabled={savingCustomer}
                            >
                                {savingCustomer
                                    ? "Saving..."
                                    : "Create Customer"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* SALESPERSON MODAL */}
            {salespersonModalOpen && (
                <div className="modal-overlay">
                    <div className="modal-card modal-small">
                        <div className="modal-header">
                            <div>
                                <span className="modal-kicker">SALESPERSON</span>
                                <h2>Create Salesperson</h2>
                            </div>
                            <button
                                type="button"
                                className="modal-close"
                                onClick={() => setSalespersonModalOpen(false)}
                            >
                                <X size={15} />
                            </button>
                        </div>
                        <div className="modal-body">
                            <div className="mobile-lock-card">
                                <span>Mobile Number</span>
                                <strong>{salespersonForm.mobileNumber}</strong>
                            </div>
                            <div className="lead-field">
                                <label>
                                    Salesperson Name <span>*</span>
                                </label>
                                <input
                                    value={salespersonForm.salespersonName}
                                    maxLength={150}
                                    onChange={(e) =>
                                        setSalespersonForm((current) => ({
                                            ...current,
                                            salespersonName: e.target.value,
                                        }))
                                    }
                                    autoFocus
                                />
                            </div>
                        </div>
                        <div className="modal-footer">
                            <button
                                type="button"
                                className="secondary-button"
                                onClick={() => setSalespersonModalOpen(false)}
                                disabled={savingSalesperson}
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                className="primary-button"
                                onClick={handleSaveSalesperson}
                                disabled={savingSalesperson}
                            >
                                {savingSalesperson
                                    ? "Saving..."
                                    : "Create Salesperson"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </section>
    );
}

/* ============================================================
   MAIN COMPONENT
   ============================================================ */

function LeadList() {
    const navigate = useNavigate();
    const location = useLocation();

    const { hasPermission, accessibleStores, activeStoreId } = useAuth();
    const canCreateLead = hasPermission?.("LEADS.CREATE");
    // Store RBAC F2: editing lead details is LEADS.UPDATE on the backend (assigned or not).
    const canUpdateLead = hasPermission?.("LEADS.UPDATE") === true;
    const basePath = location.pathname.startsWith("/owner/")
        ? "/owner/sales"
        : location.pathname.startsWith("/salesperson/")
            ? "/salesperson/sales"
            : location.pathname.startsWith("/procurement/")
                ? "/procurement/sales"
                : "/store/sales";
    // FND-20: the chat buttons follow WHATSAPP.VIEW only (no role-name matching). The Chats and WhatsApp
    // pages are mounted only in the store route tree, so the buttons are offered only there.
    const chatRoutesAvailable = basePath === "/store/sales";
    const canAccessChats = hasPermission?.("WHATSAPP.VIEW") === true;
    const showChatPageButtons = canAccessChats && chatRoutesAvailable;

    const [showCreateLeadDrawer, setShowCreateLeadDrawer] = useState(false);
    const [leads, setLeads] = useState([]);
    const [loading, setLoading] = useState(true);
    const [errorMessage, setErrorMessage] = useState("");

    const [page, setPage] = useState(0);
    const pageSize = 30;
    const [totalPages, setTotalPages] = useState(0);
    const [totalElements, setTotalElements] = useState(0);
    const [loadingMore, setLoadingMore] = useState(false);
    const loadingMoreRef = useRef(false);

    const [selectedStage, setSelectedStage] = useState("ALL");
    const [searchTerm, setSearchTerm] = useState("");
    const [salesperson, setSalesperson] = useState("");
    // The list starts filtered to the active store (so the first load matches the user's store context
    // and a Platform Admin's scope); the dropdown can widen it to "all" of the user's reachable stores.
    const [store, setStore] = useState(() =>
        activeStoreId != null && activeStoreId !== "" ? String(activeStoreId) : ""
    );
    const [refreshTick, setRefreshTick] = useState(0);
    const loadVersion = useRef(0);
    const [source, setSource] = useState("");
    const [filterStatus, setFilterStatus] = useState("");
    const [followUpAlertVisible, setFollowUpAlertVisible] = useState(true);

    // Overview / Edit drawer: { lead, mode: "view" | "edit", nonce }
    const [drawer, setDrawer] = useState(null);

    /* ---- drawer state ---- */
    const [procurementLead, setProcurementLead] = useState(null);
    const [followUpLead, setFollowUpLead] = useState(null);
    const [workspaceLeadId, setWorkspaceLeadId] = useState(null);
    const [workspaceInitialTab, setWorkspaceInitialTab] = useState(null);
    const [chatLinks, setChatLinks] = useState({});
    const [chatLinkTick, setChatLinkTick] = useState(0);

    /* ---- toasts ---- */
    const [toasts, setToasts] = useState([]);

    const pushToast = (message, type = "success") => {
        const id = Date.now() + Math.random();
        setToasts((current) => [...current, { id, message, type }]);
        setTimeout(() => {
            setToasts((current) => current.filter((t) => t.id !== id));
        }, 3200);
    };

    const removeToast = (id) =>
        setToasts((current) => current.filter((t) => t.id !== id));

    /* ---- load leads (supports initial fetch and infinite scroll append) ---- */
    const loadLeads = useCallback(async (targetPage = 0, isAppend = false) => {
        const version = ++loadVersion.current;
        if (isAppend) {
            setLoadingMore(true);
            loadingMoreRef.current = true;
        } else {
            setLoading(true);
            setLoadingMore(false);
            loadingMoreRef.current = false;
            setErrorMessage("");
        }
        try {
            const response = await getLeads(
                targetPage,
                pageSize,
                "createdAt",
                "DESC",
                store ? Number(store) : null
            );
            if (version !== loadVersion.current) return;
            const content = Array.isArray(response?.content)
                ? response.content
                : [];
            if (isAppend) {
                setLeads((prev) => {
                    const existingIds = new Set(prev.map((l) => l.id));
                    const uniqueNew = content.filter((l) => !existingIds.has(l.id));
                    return [...prev, ...uniqueNew];
                });
            } else {
                setLeads(content);
            }
            setPage(targetPage);
            setTotalPages(Number(response?.totalPages || 0));
            setTotalElements(Number(response?.totalElements || 0));
        } catch (error) {
            if (version !== loadVersion.current) return;
            console.error("Unable to load leads:", error);
            const message =
                error?.response?.data?.message ||
                error?.response?.data?.error ||
                "Unable to load leads.";
            if (!isAppend) {
                setErrorMessage(message);
                setLeads([]);
                setTotalPages(0);
                setTotalElements(0);
            }
        } finally {
            if (version === loadVersion.current) {
                setLoading(false);
                setLoadingMore(false);
                loadingMoreRef.current = false;
            }
        }
    }, [pageSize, store]);

    useEffect(() => {
        loadLeads(0, false);
    }, [store, refreshTick, loadLeads]);

    // FND-20: follow active-store switches: a switch filters the list to the newly active store (the
    // load effect above then reloads).
    const lastActiveStoreRef = useRef(activeStoreId);
    useEffect(() => {
        if (String(lastActiveStoreRef.current ?? "") === String(activeStoreId ?? "")) return;
        lastActiveStoreRef.current = activeStoreId;
        setStore(activeStoreId != null && activeStoreId !== "" ? String(activeStoreId) : "");
    }, [activeStoreId]);

    const hasMore = page < totalPages - 1;

    const loadMore = useCallback(() => {
        if (loading || loadingMoreRef.current || !hasMore) return;
        loadingMoreRef.current = true;
        loadLeads(page + 1, true);
    }, [loading, hasMore, page, loadLeads]);

    const handleColumnScroll = useCallback((e) => {
        const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
        if (scrollHeight - scrollTop - clientHeight < 150) {
            loadMore();
        }
    }, [loadMore]);

    useEffect(() => {
        if (!canAccessChats) {
            setChatLinks({});
            return undefined;
        }
        const ids = leads.map((lead) => lead.id);
        if (ids.length === 0) {
            setChatLinks({});
            return undefined;
        }
        let stopped = false;
        let timer;
        const loadLinks = async () => {
            if (!document.hidden) {
                try {
                    const rows = await getLeadChatLinks(ids);
                    if (!stopped) setChatLinks(Object.fromEntries(rows.map((row) => [row.leadId, row])));
                } catch {
                    // The board remains usable if WhatsApp is unavailable to this role.
                }
            }
            if (!stopped) timer = setTimeout(loadLinks, 10000);
        };
        loadLinks();
        return () => {
            stopped = true;
            clearTimeout(timer);
        };
    }, [leads, chatLinkTick, canAccessChats]);

    /* ---- Esc closes the overview/edit drawer ---- */
    useEffect(() => {
        if (!drawer) return undefined;
        const onKey = (e) => {
            if (e.key === "Escape") setDrawer(null);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [drawer]);

    const filteredLeads = useMemo(() => {
        const query = searchTerm.trim().toLowerCase();
        return leads.filter((lead) => {
            const searchableValues = getLeadSearchValues(lead);
            const matchesSearch =
                !query ||
                searchableValues.some((item) => item.includes(query));
            const matchesSalesperson =
                !salesperson ||
                String(lead?.salespersonId || "") === String(salesperson);
            const matchesStore =
                !store || String(lead?.storeId || "") === String(store);
            const leadSource = firstValue(
                lead?.sourceId,
                lead?.source,
                lead?.sourceName
            );
            const matchesSource =
                !source || String(leadSource || "") === String(source);
            const matchesStatus =
                !filterStatus || getStage(lead) === filterStatus;
            return (
                matchesSearch &&
                matchesSalesperson &&
                matchesStore &&
                matchesSource &&
                matchesStatus
            );
        });
    }, [leads, searchTerm, salesperson, store, source, filterStatus]);

    const counts = useMemo(() => {
        const result = {
            total: totalElements,
            new: 0,
            procurement: 0,
            followUp: 0,
            won: 0,
            lost: 0,
        };
        leads.forEach((lead) => {
            const stage = getStage(lead);
            if (stage === "NEW") result.new += 1;
            if (stage === "PROCUREMENT") result.procurement += 1;
            if (stage === "FOLLOW_UP") result.followUp += 1;
            if (stage === "WON") result.won += 1;
            if (stage === "LOST") result.lost += 1;
        });
        return result;
    }, [leads, totalElements]);

    const groupedByStage = useMemo(() => {
        const groups = Object.fromEntries(
            STAGES.map((stage) => [stage.key, []])
        );
        filteredLeads.forEach((lead) => {
            const stage = getStage(lead);
            if (groups[stage]) groups[stage].push(lead);
        });
        return groups;
    }, [filteredLeads]);

    const stageCounts = useMemo(
        () => ({
            NEW: counts.new,
            PROCUREMENT: counts.procurement,
            FOLLOW_UP: counts.followUp,
            WON: counts.won,
            LOST: counts.lost,
        }),
        [counts]
    );

    const salespersonOptions = useMemo(() => {
        const map = new Map();
        leads.forEach((lead) => {
            const id = lead?.salespersonId;
            const name = lead?.salespersonName;
            if (id != null && name) map.set(String(id), name);
        });
        return Array.from(map.entries());
    }, [leads]);

    // Store options are the backend-authorized reachable stores only (a Platform Admin's scoped stores,
    // or /access-control/stores) — never the global store list, for any identity.
    const authorizedStores = useMemo(
        () => (Array.isArray(accessibleStores) ? accessibleStores : []),
        [accessibleStores]
    );
    const storeOptions = useMemo(() => {
        const map = new Map();
        authorizedStores.forEach(row => map.set(String(row.id), row.storeName || row.storeCode));
        leads.forEach(row => { if (row.storeId != null && row.storeName) map.set(String(row.storeId), row.storeName); });
        return Array.from(map.entries());
    }, [leads, authorizedStores]);

    const sourceOptions = useMemo(() => {
        const map = new Map();
        leads.forEach((lead) => {
            const id = firstValue(lead?.sourceId, lead?.source);
            const name = firstValue(lead?.sourceName, lead?.source);
            if (id && name) map.set(String(id), name);
        });
        return Array.from(map.entries());
    }, [leads]);

    const isFiltered = Boolean(
        searchTerm.trim() || salesperson || store || source || filterStatus
    );

    const resetFilters = () => {
        setSearchTerm("");
        setSalesperson("");
        setStore("");
        setSource("");
        setFilterStatus("");
    };

    const handleStageSelect = (stage) => setSelectedStage(stage);

    /* -------- Card handlers -------- */

    // Card click → read-only Lead Overview (flips to Edit on first keystroke)
    const handleOpenOverview = (lead) =>
        setDrawer({ lead, mode: "view", nonce: Date.now() });

    // Edit button → editable "Edit Lead"
    const handleEditLead = (lead) =>
        setDrawer({ lead, mode: "edit", nonce: Date.now() });

    const handleOpenProcurement = (lead) => {
        if (lead?.id) handleOpenWorkspace(lead, "procurement");
    };

    const handleOpenFollowUp = (lead) => {
        if (lead?.id) setFollowUpLead(lead);
    };

    const workspaceLead = workspaceLeadId == null
        ? null
        : leads.find((lead) => String(lead.id) === String(workspaceLeadId)) || null;

    const handleOpenWorkspace = (lead, initialTab = null) => {
        if (lead?.id) {
            setWorkspaceLeadId(lead.id);
            setWorkspaceInitialTab(initialTab);
        }
    };

    const closeWorkspace = () => {
        setWorkspaceLeadId(null);
        setWorkspaceInitialTab(null);
        loadLeads();
    };

    // Procurement → Follow-up: direct move, no drawer
    const handleMoveToFollowUp = async (lead) => {
        if (!lead?.id) return;
        try {
            await completeLeadProcurement(lead.id);
            pushToast(
                `${lead.leadNumber || "Lead"} moved to Customer Follow-up`,
                "success"
            );
            loadLeads();
        } catch (error) {
            pushToast(
                error?.response?.data?.message ||
                    error?.response?.data?.error ||
                    "Unable to move lead to follow-up.",
                "error"
            );
        }
    };

    const refreshAfterAction = () => {
        setProcurementLead(null);
        setFollowUpLead(null);
        loadLeads();
    };

    return (
        <section className="lead-page">
            {/* TOP HEADER: Left (Title + Subtitle), Middle (KPI Cards), Right (Chats, WhatsApp, New Lead) */}
            <header className="ref-lead-header">
                <div className="ref-lead-title-area">
                    <h1 className="ref-lead-title">Leads</h1>
                    <span className="ref-lead-subtitle">Your sales pipeline</span>
                </div>

                <div className="ref-lead-kpis" aria-label="Lead metrics">
                    {KPI_DEFINITIONS.map((definition) => {
                        return (
                            <KpiCard
                                key={definition.key}
                                definition={definition}
                                count={counts[definition.key] || 0}
                                selected={
                                    selectedStage === definition.stage
                                }
                                onClick={() =>
                                    handleStageSelect(definition.stage)
                                }
                            />
                        );
                    })}
                </div>

                <div className="ref-lead-header-actions">
                    {/* Store RBAC F2: WhatsApp pages need WHATSAPP.VIEW */}
                    {showChatPageButtons && (
                        <button
                            type="button"
                            className="ref-header-btn ref-header-btn--chats"
                            onClick={() => navigate(`${basePath}/leads/chats`)}
                        >
                            Chats
                        </button>
                    )}
                    {showChatPageButtons && (
                        <button
                            type="button"
                            className="ref-header-btn ref-header-btn--whatsapp"
                            onClick={() => navigate(`${basePath}/leads/whatsapp`)}
                        >
                            WhatsApp
                        </button>
                    )}
                    {canCreateLead && (
                        <button
                            type="button"
                            className="ref-header-btn ref-header-btn--new"
                            onClick={() => setShowCreateLeadDrawer(true)}
                        >
                            <Plus size={15} strokeWidth={2.4} />
                            New Lead
                        </button>
                    )}
                </div>
            </header>

            {/* TOOLBAR: Stores, Status, By Source, By Salesperson, then Search Bar */}
            <section className="ref-lead-toolbar">
                <div className="ref-toolbar-controls">
                    {/* 1. Stores Dropdown */}
                    <div className="ref-select-pill">
                        <Store size={14} className="ref-select-icon" />
                        <select
                            value={store}
                            onChange={(e) => {
                                setStore(e.target.value);
                            }}
                        >
                            <option value="">All Stores</option>
                            {storeOptions.map(([id, name]) => (
                                <option key={id} value={id}>
                                    {name}
                                </option>
                            ))}
                        </select>
                    </div>

                    {/* 2. Status Dropdown */}
                    <div className="ref-select-pill">
                        <Filter size={14} className="ref-select-icon" />
                        <select
                            value={filterStatus}
                            onChange={(e) => setFilterStatus(e.target.value)}
                        >
                            <option value="">All Statuses</option>
                            {STAGES.map((stage) => (
                                <option key={stage.key} value={stage.key}>
                                    {stage.label}
                                </option>
                            ))}
                        </select>
                    </div>

                    {/* 3. By Source Dropdown */}
                    <div className="ref-select-pill">
                        <Globe size={14} className="ref-select-icon" />
                        <select
                            value={source}
                            onChange={(e) => setSource(e.target.value)}
                        >
                            <option value="">All Sources</option>
                            {sourceOptions.map(([id, name]) => (
                                <option key={id} value={id}>
                                    {name}
                                </option>
                            ))}
                        </select>
                    </div>

                    {/* 4. By Salesperson Dropdown */}
                    <div className="ref-select-pill">
                        <User size={14} className="ref-select-icon" />
                        <select
                            value={salesperson}
                            onChange={(e) => setSalesperson(e.target.value)}
                        >
                            <option value="">All Salespersons</option>
                            {salespersonOptions.map(([id, name]) => (
                                <option key={id} value={id}>
                                    {name}
                                </option>
                            ))}
                        </select>
                    </div>

                    {/* 5. Search Bar */}
                    <div className="ref-search-pill">
                        <Search size={15} className="ref-search-icon" />
                        <input
                            type="text"
                            placeholder="Search leads..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                        />
                    </div>

                    {isFiltered && (
                        <button
                            type="button"
                            className="ref-reset-pill-btn"
                            onClick={resetFilters}
                        >
                            Reset
                        </button>
                    )}
                </div>
            </section>

            {/* FOLLOW-UP ALERT */}
            {followUpAlertVisible && counts.followUp > 0 && (
                <div className="lead-followup-alert" role="status">
                    <div className="lead-alert-content">
                        <span className="lead-alert-icon" aria-hidden="true">
                            <AlertTriangle size={15} />
                        </span>
                        <div>
                            <strong>
                                {counts.followUp} follow-up
                                {counts.followUp === 1 ? "" : "s"} need
                                attention
                            </strong>
                            <span>
                                Open the Follow-up column to review these
                                leads.
                            </span>
                        </div>
                    </div>
                    <button
                        type="button"
                        className="lead-alert-action"
                        onClick={() => handleStageSelect("FOLLOW_UP")}
                    >
                        View reminders
                        <ChevronRight size={14} />
                    </button>
                    <button
                        type="button"
                        className="lead-alert-close"
                        onClick={() => setFollowUpAlertVisible(false)}
                        aria-label="Dismiss follow-up alert"
                    >
                        <X size={15} />
                    </button>
                </div>
            )}

            {/* KANBAN BOARD */}
            <section className="ref-kanban-section">
                {loading ? (
                    <div className="ref-kanban-empty-wrap">
                        <strong>Loading leads...</strong>
                        <span>Fetching lead information from backend.</span>
                    </div>
                ) : errorMessage ? (
                    <div className="ref-kanban-empty-wrap">
                        <strong>Unable to load leads</strong>
                        <span>{errorMessage}</span>
                        <button
                            type="button"
                            className="ref-reset-pill-btn"
                            onClick={() => loadLeads(0, false)}
                        >
                            Retry
                        </button>
                    </div>
                ) : (
                    <div className="ref-kanban-scroll">
                        <div className="ref-kanban-grid">
                            {STAGES.map((stage) => {
                                const stageLeads =
                                    groupedByStage[stage.key] || [];
                                const isActive = selectedStage === stage.key;
                                return (
                                    <div
                                        key={stage.key}
                                        className={`ref-kanban-col ref-kanban-col--${stage.key.toLowerCase()}${
                                            isActive ? " is-active" : ""
                                        }`}
                                        style={{
                                            backgroundColor: stage.bg,
                                            borderColor: isActive ? stage.activeBorder : stage.border,
                                            boxShadow: isActive ? `0 0 0 2px ${stage.activeBorder}` : undefined,
                                        }}
                                    >
                                        <div className="ref-kanban-col-head">
                                            <div className="ref-col-title-group">
                                                <span
                                                    className="ref-col-dot"
                                                    style={{
                                                        backgroundColor: stage.dotColor,
                                                    }}
                                                    aria-hidden="true"
                                                />
                                                <span className="ref-col-title">
                                                    {stage.label}
                                                </span>
                                                <span className="ref-col-badge">
                                                    {stageCounts[stage.key]}
                                                </span>
                                            </div>

                                            {canCreateLead && (
                                                <button
                                                    type="button"
                                                    className="ref-col-add-btn"
                                                    title={`Add new lead to ${stage.label}`}
                                                    aria-label={`Add new lead to ${stage.label}`}
                                                    onClick={() => setShowCreateLeadDrawer(true)}
                                                >
                                                    <Plus size={14} />
                                                </button>
                                            )}
                                        </div>

                                        <div
                                            className="ref-kanban-col-body"
                                            onScroll={handleColumnScroll}
                                        >
                                            {(() => {
                                                if (stageLeads.length === 0) {
                                                    return (
                                                        <div className="ref-kanban-empty">
                                                            No leads
                                                        </div>
                                                    );
                                                }
                                                return stageLeads.map((lead) => (
                                                    <LeadKanbanCard
                                                        key={lead.id}
                                                        lead={lead}
                                                        stage={getStage(lead)}
                                                        onView={handleOpenOverview}
                                                        onEdit={canUpdateLead ? handleEditLead : undefined}
                                                        onProcurement={
                                                            handleOpenProcurement
                                                        }
                                                        onMoveToFollowUp={
                                                            handleMoveToFollowUp
                                                        }
                                                        onFollowUp={
                                                            handleOpenFollowUp
                                                        }
                                                        onOpenWorkspace={handleOpenWorkspace}
                                                        chatLink={chatLinks[lead.id]}
                                                    />
                                                ));
                                            })()}
                                            {loadingMore && stageLeads.length > 0 && (
                                                <div className="ref-col-loading-more">
                                                    <LoaderCircle size={14} className="spin" />
                                                    <span>Loading...</span>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}
            </section>

            {/* INFINITE SCROLL / LOAD MORE */}
            {hasMore && !loading && (
                <div className="lead-pagination lead-pagination--infinite">
                    {loadingMore ? (
                        <div className="ref-board-loading-inline">
                            <LoaderCircle size={15} className="spin" />
                            <span>Loading more leads...</span>
                        </div>
                    ) : (
                        <button
                            type="button"
                            className="ref-load-more-btn"
                            onClick={loadMore}
                        >
                            Load more leads ({filteredLeads.length} of {totalElements})
                        </button>
                    )}
                </div>
            )}
            {!hasMore && leads.length > 0 && totalElements > pageSize && (
                <div className="lead-pagination lead-pagination--done">
                    <span>All {totalElements} leads loaded</span>
                </div>
            )}

            {/* LEAD OVERVIEW / EDIT DRAWER — no backdrop, compact slide-over */}
            {drawer && (
                <aside className="lead-drawer lead-drawer--wide">
                    <EditLeadModal
                        key={drawer.nonce}
                        lead={drawer.lead}
                        initialMode={drawer.mode}
                        canEdit={canUpdateLead}
                        onClose={() => setDrawer(null)}
                        onSaved={(updatedLead) => {
                            setLeads((currentLeads) =>
                                currentLeads.map((item) =>
                                    String(item?.id) ===
                                    String(updatedLead?.id)
                                        ? { ...item, ...updatedLead }
                                        : item
                                )
                            );
                            setDrawer(null);
                            pushToast("Lead updated successfully.", "success");
                            loadLeads();
                        }}
                    />
                </aside>
            )}

            {/* PROCUREMENT DRAWER */}
            {procurementLead && (
                <div
                    className="lead-drawer-backdrop"
                    onClick={refreshAfterAction}
                >
                    <aside
                        className="lead-drawer procurement-drawer"
                        onClick={(event) => event.stopPropagation()}
                    >
                        <Suspense fallback={<div className="ref-kanban-empty-wrap" style={{ minHeight: "40vh" }}><strong>Loading procurement drawer...</strong></div>}>
                            <LeadProcurementDrawer
                                lead={procurementLead}
                                onUpdated={() => loadLeads()}
                                onClose={refreshAfterAction}
                                onToast={pushToast}
                            />
                        </Suspense>
                    </aside>
                </div>
            )}

            {/* FOLLOW-UP DRAWER */}
            {followUpLead && (
                <div
                    className="lead-drawer-backdrop"
                    onClick={refreshAfterAction}
                >
                    <aside
                        className="lead-drawer procurement-drawer"
                        onClick={(event) => event.stopPropagation()}
                    >
                        <Suspense fallback={<div className="ref-kanban-empty-wrap" style={{ minHeight: "40vh" }}><strong>Loading follow-up drawer...</strong></div>}>
                            <LeadFollowUpDrawer
                                lead={followUpLead}
                                onUpdated={() => loadLeads()}
                                onClose={refreshAfterAction}
                                onToast={pushToast}
                            />
                        </Suspense>
                    </aside>
                </div>
            )}

            {/* LEAD WORKSPACE: chat, details, procurement, estimation, and history */}
            {workspaceLead && (
                <div className="lead-drawer-backdrop" onClick={closeWorkspace}>
                    <aside className="lead-drawer procurement-drawer" onClick={(event) => event.stopPropagation()}>
                        <Suspense fallback={<div className="ref-kanban-empty-wrap" style={{ minHeight: "40vh" }}><strong>Loading workspace...</strong></div>}>
                            <LeadWorkspaceDrawer
                                lead={workspaceLead}
                                stage={getStage(workspaceLead)}
                                initialTab={workspaceInitialTab}
                                onClose={closeWorkspace}
                                onUpdated={() => loadLeads()}
                                onToast={pushToast}
                                onChatActivity={() => setChatLinkTick((n) => n + 1)}
                                onEditLead={canUpdateLead ? (lead) => {
                                    setWorkspaceLeadId(null);
                                    handleEditLead(lead);
                                } : undefined}
                            />
                        </Suspense>
                    </aside>
                </div>
            )}

            {/* CREATE LEAD DRAWER */}
            {showCreateLeadDrawer && (
                <div
                    className="lead-drawer-backdrop"
                    onClick={() => setShowCreateLeadDrawer(false)}
                >
                    <aside
                        className="lead-drawer lead-drawer--narrow"
                        onClick={(event) => event.stopPropagation()}
                    >
                        <Suspense fallback={<div className="ref-kanban-empty-wrap" style={{ minHeight: "40vh" }}><strong>Loading create form...</strong></div>}>
                            <LeadCreate
                                onSaved={(created) => {
                                    setPage(0);
                                    setStore(current => current ? String(created.storeId) : "");
                                    setRefreshTick(current => current + 1);
                                    pushToast(
                                        `${created?.leadNumber || "Lead"} created successfully.`,
                                        "success"
                                    );
                                }}
                                onToast={pushToast}
                                onViewLead={(created) => {
                                    setShowCreateLeadDrawer(false);
                                    setDrawer({
                                        lead: created,
                                        mode: "view",
                                        nonce: Date.now(),
                                    });
                                }}
                                onClose={() => {
                                    setShowCreateLeadDrawer(false);
                                    loadLeads();
                                }}
                            />
                        </Suspense>
                    </aside>
                </div>
            )}

            {/* TOAST STACK */}
            <div className="lead-toast-stack" aria-live="polite">
                {toasts.map((t) => (
                    <div
                        key={t.id}
                        className={`lead-toast lead-toast--${t.type}`}
                        role="status"
                    >
                        {t.type === "success" ? (
                            <CheckCircle2 size={16} />
                        ) : (
                            <AlertCircle size={16} />
                        )}
                        <span>{t.message}</span>
                        <button
                            type="button"
                            onClick={() => removeToast(t.id)}
                            aria-label="Dismiss"
                        >
                            <X size={14} />
                        </button>
                    </div>
                ))}
            </div>
        </section>
    );
}

export default LeadList; 
