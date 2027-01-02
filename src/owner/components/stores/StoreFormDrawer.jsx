import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, LoaderCircle, X } from "lucide-react";
import toast from "react-hot-toast";
import api from "../../../services/api";
import { clearStoresCache } from "../../../services/storeService";
import { GSTIN_ERROR, isValidGstin } from "../../../utils/gstin";
import { fetchGstDetails } from "../../../services/gstLookupService";
import { STORE_FORM_CSS } from "./storeShared";

const emptyStore = {
    organizationId: "",
    storeName: "",
    storeCode: "",
    ownerName: "",
    phone: "",
    email: "",
    address: "",
    district: "",
    state: "",
    country: "India",
    pincode: "",
    storeType: "MAIN_STORE",
    gstno: "",
};

const editValues = (store) =>
    Object.fromEntries(
        Object.entries(emptyStore).map(([key, fallback]) => [key, store[key] ? String(store[key]) : fallback])
    );

function storeCodePreview(storeName) {
    const slug = (storeName || "")
        .trim()
        .toUpperCase()
        .replace(/[^A-Z]+/g, "_")
        .replace(/^_+|_+$/g, "");

    return slug ? `D2W_${slug}_###` : "Generated automatically";
}

/**
 * The one Create / Edit Store form, used by the Stores page and the organization drawer.
 * store: null to create. organizations: [{ id, name }] offered when creating.
 */
export default function StoreFormDrawer({ store, organizations = [], onClose, onSaved }) {
    const isCreate = !store;
    const [initial] = useState(() =>
        store
            ? editValues(store)
            : { ...emptyStore, organizationId: organizations.length === 1 ? String(organizations[0].id) : "" }
    );
    const [form, setForm] = useState(initial);
    const originalEditFormRef = useRef(store ? initial : null);
    const lastPincodeLookupRef = useRef(store ? initial.pincode : null);
    const pincodeRequestRef = useRef(0);
    const [saving, setSaving] = useState(false);
    const [fieldErrors, setFieldErrors] = useState({});
    const [error, setError] = useState("");

    // Escape closes this form only, not a drawer underneath it.
    useEffect(() => {
        const onKeyDown = (event) => {
            if (event.key !== "Escape") return;
            event.stopPropagation();
            onClose();
        };
        document.addEventListener("keydown", onKeyDown, true);
        return () => document.removeEventListener("keydown", onKeyDown, true);
    }, [onClose]);

    const updateField = (field, value) => {
        setForm((current) => ({ ...current, [field]: value }));
        setFieldErrors((current) => ({ ...current, [field]: "" }));
    };

    const fetchPincodeDetails = async (pincode) => {
        if (!/^\d{6}$/.test(pincode)) return;

        const requestId = ++pincodeRequestRef.current;
        lastPincodeLookupRef.current = pincode;

        try {
            const response = await api.get(`/api/pincode/${pincode}`);
            if (requestId !== pincodeRequestRef.current) return;

            updateField("district", response.data?.district || "");
            updateField("state", response.data?.state || "");
        } catch (failure) {
            if (requestId !== pincodeRequestRef.current) return;

            lastPincodeLookupRef.current = null;
            setFieldErrors((current) => ({
                ...current,
                pincode: "Unable to verify this pincode",
                district: "District could not be fetched",
                state: "State could not be fetched",
            }));

            const errorMsg =
                failure.response?.data?.message ||
                "Unable to fetch pincode details. Please check the pincode and try again.";
            setError(errorMsg);
            toast.error(errorMsg);
        }
    };

    const [gstBusy, setGstBusy] = useState(false);
    const [gstMsg, setGstMsg] = useState(null);

    const handleVerifyGst = async () => {
        const gstin = String(form.gstno || "").trim().toUpperCase();
        if (gstin.length !== 15 || !isValidGstin(gstin)) {
            setFieldErrors((curr) => ({ ...curr, gstno: GSTIN_ERROR }));
            setGstMsg({ failed: true, text: GSTIN_ERROR });
            return;
        }
        setGstBusy(true);
        setGstMsg(null);
        setFieldErrors((curr) => ({ ...curr, gstno: undefined }));
        try {
            const d = await fetchGstDetails({
                gstin,
                organizationId: form.organizationId || undefined,
                storeId: store?.id || undefined,
                purpose: store?.id ? "STORE_UPDATE" : "STORE_CREATE",
            });
            setForm((prev) => ({
                ...prev,
                gstno: gstin,
                storeName: prev.storeName || d?.tradeName || d?.legalName || prev.storeName,
                address: d?.principalAddress || prev.address,
                state: d?.state || prev.state,
                pincode: d?.pincode || prev.pincode,
            }));
            setGstMsg({ failed: false, text: "GST verified! Details updated." });
        } catch (err) {
            const text = err?.response?.data?.message || "Could not verify GST right now.";
            setGstMsg({ failed: true, text });
        } finally {
            setGstBusy(false);
        }
    };

    const saveStore = async (event) => {
        event.preventDefault();
        setSaving(true);
        setError("");
        setFieldErrors({});

        if (isCreate && !form.organizationId) {
            setSaving(false);
            setFieldErrors({ organizationId: "Organization is required" });
            return;
        }

        if (form.gstno && !isValidGstin(form.gstno)) {
            setSaving(false);
            setFieldErrors({ gstno: GSTIN_ERROR });
            return;
        }

        const payload = {
            ...form,
            organizationId: form.organizationId ? Number(form.organizationId) : null,
            storeName: form.storeName.trim(),
            ownerName: form.ownerName.trim(),
            email: form.email.trim(),
            gstno: form.gstno.trim().toUpperCase(),
            address: form.address.trim(),
            district: form.district?.trim() || "",
            state: form.state?.trim() || "",
            pincode: form.pincode.trim(),
            country: "India",
        };

        delete payload.storeCode;

        try {
            let created = null;
            if (isCreate) {
                created = (await api.post("/stores", payload)).data;
                toast.success("Store created successfully!");
            } else {
                delete payload.country;
                delete payload.organizationId;

                const changed = Object.fromEntries(
                    Object.entries(payload).filter(([key, value]) => value !== initial[key])
                );
                if (Object.keys(changed).length > 0) {
                    await api.patch(`/stores/${store.id}`, changed);
                }
                toast.success("Store updated successfully!");
            }

            clearStoresCache();
            onSaved(created);
        } catch (failure) {
            const data = failure.response?.data;
            setFieldErrors(data?.fieldErrors || {});

            const errors = Array.isArray(data?.errors) ? data.errors.filter(Boolean) : [];
            const errorText = errors.length > 0 ? errors.join(" • ") : data?.message || "Unable to save store";

            setError(errorText);
            toast.error(errorText);
        } finally {
            setSaving(false);
        }
    };

    return createPortal(
                <div
                    role="presentation"
                    onMouseDown={(e) => {
                        if (e.target === e.currentTarget) onClose();
                    }}
                    style={{ zIndex: "var(--z-sheet)" }}
                    className="fixed inset-0 flex justify-end bg-slate-900/40 backdrop-blur-xs font-sans text-slate-800 antialiased"
                >
                    <style>{STORE_FORM_CSS}</style>
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="store-form-title"
                        className="w-full max-w-2xl lg:max-w-3xl h-full bg-white shadow-2xl flex flex-col border-l border-slate-200 transition-all duration-300"
                    >
                        {/* DRAWER HEADER */}
                        <header className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-white shrink-0">
                            <div>
                                <h2
                                    id="store-form-title"
                                    className="text-lg font-semibold text-slate-900"
                                >
                                    {isCreate ? "Create Store" : "Edit Store"}
                                </h2>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    {isCreate
                                        ? "Add store identity, owner contact and address details."
                                        : `Update information for ${form.storeName || "store"}.`}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => onClose()}
                                className="drawer-close-btn"
                                aria-label="Close drawer"
                            >
                                <X size={18} />
                            </button>
                        </header>

                        {/* DRAWER BODY (SCROLLABLE, WHITE BG, BLACK FIELD NAMES) */}
                        <form
                            onSubmit={saveStore}
                            className="flex-1 flex flex-col overflow-hidden bg-white"
                            noValidate
                        >
                            <div className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-5 bg-white">
                                {/* ERROR BANNER IN DRAWER */}
                                {error && (
                                    <div className="p-3.5 rounded-xl border text-xs font-medium bg-rose-50 text-rose-800 border-rose-200">
                                        {error}
                                    </div>
                                )}

                                {/* ORGANIZATION SELECTOR (CREATE STORE) */}
                                {isCreate && (
                                    <div>
                                        <label className="block text-sm font-semibold text-black mb-1.5" htmlFor="storeOrganizationId">
                                            Organization *
                                        </label>
                                        <select
                                            id="storeOrganizationId"
                                            required
                                            value={form.organizationId}
                                            onChange={(e) => updateField("organizationId", e.target.value)}
                                            className={`store-input w-full bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 cursor-pointer ${
                                                fieldErrors.organizationId ? "border-rose-500! bg-rose-50/20" : ""
                                            }`}
                                        >
                                            <option value="">Select organization...</option>
                                            {organizations.map((org) => (
                                                <option key={org.id} value={org.id}>
                                                    {org.name}
                                                </option>
                                            ))}
                                        </select>
                                        {fieldErrors.organizationId && (
                                            <p className="text-xs text-rose-600 mt-1">{fieldErrors.organizationId}</p>
                                        )}
                                    </div>
                                )}

                                {/* ROW 1: STORE NAME & STORE CODE */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-semibold text-black mb-1.5">
                                            Store Name *
                                        </label>
                                        <input
                                            type="text"
                                            required
                                            placeholder="Example: Hyderabad Store"
                                            value={form.storeName}
                                            onChange={(e) => updateField("storeName", e.target.value)}
                                            className={`store-input w-full bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 ${
                                                fieldErrors.storeName ? "border-rose-500! bg-rose-50/20" : ""
                                            }`}
                                        />
                                        {fieldErrors.storeName && (
                                            <p className="text-xs text-rose-600 mt-1">{fieldErrors.storeName}</p>
                                        )}
                                    </div>

                                    <div>
                                        <label className="block text-sm font-semibold text-black mb-1.5">
                                            Store Code
                                        </label>
                                        <div className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-600 font-mono">
                                            {isCreate
                                                ? storeCodePreview(form.storeName)
                                                : form.storeCode}
                                        </div>
                                    </div>
                                </div>

                                {/* ROW 2: STORE OWNER & OWNER EMAIL */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-semibold text-black mb-1.5">
                                            Store Owner *
                                        </label>
                                        <input
                                            type="text"
                                            required
                                            placeholder="Example: Ravi Kumar"
                                            value={form.ownerName}
                                            onChange={(e) => updateField("ownerName", e.target.value)}
                                            className={`store-input w-full bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 ${
                                                fieldErrors.ownerName ? "border-rose-500! bg-rose-50/20" : ""
                                            }`}
                                        />
                                        {fieldErrors.ownerName && (
                                            <p className="text-xs text-rose-600 mt-1">{fieldErrors.ownerName}</p>
                                        )}
                                    </div>

                                    <div>
                                        <label className="block text-sm font-semibold text-black mb-1.5">
                                            Owner Email *
                                        </label>
                                        <input
                                            type="email"
                                            required
                                            placeholder="Example: ravi@gmail.com"
                                            value={form.email}
                                            onChange={(e) => updateField("email", e.target.value)}
                                            className={`store-input w-full bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 ${
                                                fieldErrors.email ? "border-rose-500! bg-rose-50/20" : ""
                                            }`}
                                        />
                                        {fieldErrors.email && (
                                            <p className="text-xs text-rose-600 mt-1">{fieldErrors.email}</p>
                                        )}
                                    </div>
                                </div>

                                {/* ROW 3: PHONE & GSTIN */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-semibold text-black mb-1.5">
                                            Phone *
                                        </label>
                                        <input
                                            type="text"
                                            maxLength={10}
                                            inputMode="numeric"
                                            placeholder="10 digit mobile"
                                            value={form.phone}
                                            onChange={(e) => updateField("phone", e.target.value.replace(/\D/g, ""))}
                                            className={`store-input w-full bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 ${
                                                fieldErrors.phone ? "border-rose-500!" : ""
                                            }`}
                                        />
                                        {fieldErrors.phone && (
                                            <p className="text-xs text-rose-600 mt-1">{fieldErrors.phone}</p>
                                        )}
                                    </div>

                                    <div>
                                        <label className="block text-sm font-semibold text-black mb-1.5">
                                            GSTIN
                                        </label>
                                        <div className="flex gap-2">
                                            <input
                                                type="text"
                                                maxLength={15}
                                                placeholder="15 alphanumeric characters"
                                                value={form.gstno}
                                                onChange={(e) => {
                                                    setGstMsg(null);
                                                    updateField(
                                                        "gstno",
                                                        e.target.value.replace(/[^A-Za-z0-9]/g, "").toUpperCase()
                                                    );
                                                }}
                                                className={`store-input flex-1 min-w-0 bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 uppercase ${
                                                    fieldErrors.gstno ? "border-rose-500!" : ""
                                                }`}
                                            />
                                            <button
                                                type="button"
                                                onClick={handleVerifyGst}
                                                disabled={gstBusy || saving || String(form.gstno || "").length !== 15}
                                                className="shrink-0 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                                            >
                                                {gstBusy ? "Checking…" : "Verify GST"}
                                            </button>
                                        </div>
                                        {fieldErrors.gstno && (
                                            <p className="text-xs text-rose-600 mt-1">{fieldErrors.gstno}</p>
                                        )}
                                        {!fieldErrors.gstno && gstMsg && (
                                            <p className={`text-xs mt-1 ${gstMsg.failed ? "text-rose-600" : "text-emerald-700"}`}>
                                                {gstMsg.text}
                                            </p>
                                        )}
                                    </div>
                                </div>

                                {/* ADDRESS */}
                                <div>
                                    <label className="block text-sm font-semibold text-black mb-1.5">
                                        Address *
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="Example: 12-3 Main Road, Hanamkonda"
                                        value={form.address}
                                        onChange={(e) => updateField("address", e.target.value)}
                                        className={`store-input w-full bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 ${
                                            fieldErrors.address ? "border-rose-500!" : ""
                                        }`}
                                    />
                                    {fieldErrors.address && (
                                        <p className="text-xs text-rose-600 mt-1">{fieldErrors.address}</p>
                                    )}
                                </div>

                                {/* PINCODE, DISTRICT, STATE */}
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                    <div>
                                        <label className="block text-sm font-semibold text-black mb-1.5">
                                            Pincode *
                                        </label>
                                        <input
                                            type="text"
                                            maxLength={6}
                                            inputMode="numeric"
                                            placeholder="6 digits"
                                            value={form.pincode}
                                            onChange={(e) => {
                                                const pincode = e.target.value.replace(/\D/g, "").slice(0, 6);
                                                updateField("pincode", pincode);

                                                const original = originalEditFormRef.current;
                                                if (!isCreate && pincode === original?.pincode) {
                                                    pincodeRequestRef.current += 1;
                                                    lastPincodeLookupRef.current = pincode;
                                                    updateField("district", original.district);
                                                    updateField("state", original.state);
                                                } else if (
                                                    pincode.length === 6 &&
                                                    pincode !== lastPincodeLookupRef.current
                                                ) {
                                                    fetchPincodeDetails(pincode);
                                                }
                                            }}
                                            className={`store-input w-full bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 ${
                                                fieldErrors.pincode ? "border-rose-500!" : ""
                                            }`}
                                        />
                                        {fieldErrors.pincode && (
                                            <p className="text-xs text-rose-600 mt-1">{fieldErrors.pincode}</p>
                                        )}
                                    </div>

                                    <div>
                                        <label className="block text-sm font-semibold text-black mb-1.5">
                                            District
                                        </label>
                                        <input
                                            type="text"
                                            readOnly
                                            placeholder="Auto-fetched"
                                            value={form.district}
                                            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-600"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-sm font-semibold text-black mb-1.5">
                                            State
                                        </label>
                                        <input
                                            type="text"
                                            readOnly
                                            placeholder="Auto-fetched"
                                            value={form.state}
                                            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-600"
                                        />
                                    </div>
                                </div>

                                {/* STORE TYPE & COUNTRY */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-semibold text-black mb-1.5">
                                            Store Type *
                                        </label>
                                        <select
                                            value={form.storeType}
                                            onChange={(e) => updateField("storeType", e.target.value)}
                                            className="store-input w-full bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 cursor-pointer"
                                        >
                                            <option value="MAIN_STORE">Main Store</option>
                                            <option value="WAREHOUSE">Warehouse</option>
                                        </select>
                                    </div>

                                    <div>
                                        <label className="block text-sm font-semibold text-black mb-1.5">
                                            Country
                                        </label>
                                        <input
                                            type="text"
                                            readOnly
                                            value="India"
                                            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-600"
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* STICKY DRAWER FOOTER: CANCEL & CREATE STORE (CREATE-ROLE-BTN STYLING) */}
                            <footer className="sticky bottom-0 bg-white border-t border-slate-200 px-6 py-4 flex items-center justify-end gap-3 shrink-0 z-10 shadow-[0_-4px_12px_rgba(0,0,0,0.05)]">
                                <button
                                    type="button"
                                    onClick={() => onClose()}
                                    disabled={saving}
                                    className="create-role-btn-secondary"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={saving}
                                    className="create-role-btn"
                                >
                                    {saving ? (
                                        <LoaderCircle size={15} className="animate-spin" />
                                    ) : (
                                        <Check size={15} />
                                    )}
                                    <span>
                                        {saving
                                            ? "Saving..."
                                            : isCreate
                                                ? "Create Store"
                                                : "Save Changes"}
                                    </span>
                                </button>
                            </footer>
                        </form>
                    </div>
                </div>,
        document.body
    );
}
