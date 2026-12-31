import { useEffect, useId, useState } from "react";
import { X } from "lucide-react";
import VendorGstVerify from "./VendorGstVerify";
import { cleanVendorPhone } from "../../../utils/vendorPhone";
import "../../../sales/components/CustomerModal.css";

/**
 * Universal Add Vendor modal — shares the exact same sleek design as CustomerModal
 * (blue header, Registered/Unregistered toggle, GSTIN + Verify GST row first, optional phone for registered).
 */
export default function VendorModal({
    form,
    setForm,
    storeId,
    stores = [],
    isSuperAdmin = false,
    modalStoreId = "",
    setModalStoreId,
    onLoadStores,
    message = null,
    saving = false,
    onClose,
    onSave,
}) {
    const [registered, setRegistered] = useState(() => Boolean(form.gstNumber));
    const id = useId();

    useEffect(() => {
        const onKeyDown = (event) => {
            if (event.key === "Escape" && !saving) onClose?.();
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [onClose, saving]);

    const handleModeChange = (isReg) => {
        setRegistered(isReg);
        if (!isReg && form.gstNumber) {
            setForm({ ...form, gstNumber: "" });
        }
    };

    const effectiveStoreId = isSuperAdmin ? modalStoreId : storeId;
    const gstinLen = String(form.gstNumber || "").length;

    return (
        <div
            className="cm-overlay"
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${id}-title`}
            onMouseDown={(event) => {
                if (event.target === event.currentTarget && !saving) onClose?.();
            }}
        >
            <div className="cm-modal" onMouseDown={(event) => event.stopPropagation()}>
                <div className="cm-head">
                    <h2 id={`${id}-title`} className="cm-title">
                        Add Vendor
                    </h2>
                    <button type="button" className="cm-close" onClick={onClose} disabled={saving} aria-label="Close">
                        <X size={18} />
                    </button>
                </div>

                <div className="cm-body">
                    {message && (
                        <div
                            className={`cm-lookup-msg ${message.type === "error" ? "failed" : ""}`}
                            role="alert"
                        >
                            <span>{message.text}</span>
                        </div>
                    )}

                    <section className="cm-section">
                        {isSuperAdmin && (
                            <div className="cm-field">
                                <label className="cm-label" htmlFor={`${id}-store`}>
                                    <span>Store <span className="cm-req">*</span></span>
                                </label>
                                <select
                                    id={`${id}-store`}
                                    className="cm-input"
                                    value={modalStoreId}
                                    onFocus={onLoadStores}
                                    onChange={(e) => setModalStoreId?.(e.target.value)}
                                >
                                    <option value="">Select Store</option>
                                    {stores.map((s) => (
                                        <option key={s.id} value={s.id}>{s.storeName}</option>
                                    ))}
                                </select>
                            </div>
                        )}

                        <div className="cm-field">
                            <span className="cm-label">
                                <span>GST Status <span className="cm-req">*</span></span>
                            </span>
                            <div className="cm-segmented" role="radiogroup" aria-label="GST Status">
                                <button
                                    type="button"
                                    role="radio"
                                    aria-checked={registered}
                                    className={`cm-seg-btn ${registered ? "active" : ""}`}
                                    onClick={() => handleModeChange(true)}
                                >
                                    Registered
                                </button>
                                <button
                                    type="button"
                                    role="radio"
                                    aria-checked={!registered}
                                    className={`cm-seg-btn ${!registered ? "active" : ""}`}
                                    onClick={() => handleModeChange(false)}
                                >
                                    Unregistered
                                </button>
                            </div>
                        </div>

                        {registered && (
                            <div className="cm-field">
                                <label className="cm-label" htmlFor={`${id}-gstNumber`}>
                                    <span>GSTIN <span className="cm-req">*</span></span>
                                    <span className={`cm-counter ${gstinLen === 15 ? "ready" : ""}`}>{gstinLen}/15</span>
                                </label>
                                <div className="cm-gstin-row" style={{ flexWrap: "wrap" }}>
                                    <input
                                        id={`${id}-gstNumber`}
                                        className="cm-input mono"
                                        autoFocus
                                        maxLength={15}
                                        autoComplete="off"
                                        placeholder="Enter 15-character GSTIN"
                                        value={form.gstNumber}
                                        onChange={(e) =>
                                            setForm({
                                                ...form,
                                                gstNumber: e.target.value
                                                    .replace(/[^a-zA-Z0-9]/g, "")
                                                    .toUpperCase()
                                                    .slice(0, 15),
                                            })
                                        }
                                    />
                                    <VendorGstVerify
                                        form={form}
                                        setForm={setForm}
                                        storeId={effectiveStoreId}
                                        saving={saving}
                                        buttonClass="cm-fetch-btn"
                                    />
                                </div>
                            </div>
                        )}

                        <div className="cm-grid">
                            <div className="cm-field">
                                <label className="cm-label" htmlFor={`${id}-vendorName`}>
                                    <span>Vendor Name <span className="cm-req">*</span></span>
                                </label>
                                <input
                                    id={`${id}-vendorName`}
                                    className="cm-input"
                                    autoFocus={!registered}
                                    placeholder="Enter vendor name"
                                    value={form.vendorName}
                                    onChange={(e) => setForm({ ...form, vendorName: e.target.value })}
                                />
                            </div>

                            <div className="cm-field">
                                <label className="cm-label" htmlFor={`${id}-phone`}>
                                    <span>
                                        Phone (Mobile or Landline){!registered && <> <span className="cm-req">*</span></>}
                                    </span>
                                </label>
                                <input
                                    id={`${id}-phone`}
                                    className="cm-input"
                                    inputMode="numeric"
                                    placeholder={registered ? "6–15 digits (optional)" : "6–15 digits"}
                                    value={form.phone}
                                    onChange={(e) => setForm({ ...form, phone: cleanVendorPhone(e.target.value) })}
                                />
                            </div>
                        </div>

                        <div className="cm-grid">
                            <div className="cm-field">
                                <label className="cm-label" htmlFor={`${id}-contactPerson`}>
                                    <span>Contact Person</span>
                                    <span className="cm-opt">Optional</span>
                                </label>
                                <input
                                    id={`${id}-contactPerson`}
                                    className="cm-input"
                                    placeholder="Contact person name"
                                    value={form.contactPerson}
                                    onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
                                />
                            </div>

                            <div className="cm-field">
                                <label className="cm-label" htmlFor={`${id}-email`}>
                                    <span>Email</span>
                                    <span className="cm-opt">Optional</span>
                                </label>
                                <input
                                    id={`${id}-email`}
                                    type="email"
                                    className="cm-input"
                                    placeholder="vendor@company.com"
                                    value={form.email}
                                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                                />
                            </div>
                        </div>

                        <div className="cm-grid">
                            <div className="cm-field">
                                <label className="cm-label" htmlFor={`${id}-state`}>
                                    <span>State</span>
                                    <span className="cm-opt">Optional</span>
                                </label>
                                <input
                                    id={`${id}-state`}
                                    className="cm-input"
                                    placeholder="State"
                                    value={form.state}
                                    onChange={(e) => setForm({ ...form, state: e.target.value })}
                                />
                            </div>

                            <div className="cm-field">
                                <label className="cm-label" htmlFor={`${id}-pincode`}>
                                    <span>Pincode</span>
                                    <span className="cm-opt">Optional</span>
                                </label>
                                <input
                                    id={`${id}-pincode`}
                                    className="cm-input"
                                    inputMode="numeric"
                                    maxLength={6}
                                    placeholder="6-digit pincode"
                                    value={form.pincode}
                                    onChange={(e) => setForm({ ...form, pincode: e.target.value.replace(/\D/g, "").slice(0, 6) })}
                                />
                            </div>
                        </div>

                        <div className="cm-field">
                            <label className="cm-label" htmlFor={`${id}-address`}>
                                <span>Address</span>
                                <span className="cm-opt">Optional</span>
                            </label>
                            <textarea
                                id={`${id}-address`}
                                className="cm-input cm-textarea"
                                rows={2}
                                placeholder="Full address"
                                value={form.address}
                                onChange={(e) => setForm({ ...form, address: e.target.value })}
                            />
                        </div>
                    </section>
                </div>

                <div className="cm-footer">
                    <button type="button" className="cm-btn cm-btn-cancel" onClick={onClose} disabled={saving}>
                        Cancel
                    </button>
                    <button type="button" className="cm-btn cm-btn-save" onClick={onSave} disabled={saving}>
                        {saving ? "Saving..." : "Save Vendor"}
                    </button>
                </div>
            </div>
        </div>
    );
}
