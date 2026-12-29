import { useEffect, useId, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, Plus, X } from "lucide-react";
import useGstLookup from "../../components/useGstLookup";
import { saveCustomer, updateCustomer } from "../../services/customerService";
import { customerFormErrors, customerPayload, customerToForm, isRegistered } from "../../utils/customerForm";
import { STATE_NAMES } from "../../utils/gstin";
import "./CustomerModal.css";

/**
 * Adds or edits a party/customer from the New Sale and Proforma pages. A proforma is for GST-registered customers
 * and has no addresses of its own, so the address fields are not shown there; saved ones are kept. `toast` is the page's own.
 */
export default function CustomerModal({ customer = null, storeId, isProforma = false, prefillMobile = "", toast, onClose, onSaved }) {
    const [form, setForm] = useState(() => {
        const start = customerToForm(customer);
        return customer
            ? { ...start, gstRegistrationType: isProforma ? "REGISTERED" : start.gstRegistrationType }
            : { ...start, mobileNumber: prefillMobile, gstRegistrationType: isProforma ? "REGISTERED" : "UNREGISTERED" };
    });
    const [errors, setErrors] = useState({});
    const [saving, setSaving] = useState(false);
    const [showMore, setShowMore] = useState(() => Boolean(form.state || form.email || form.billingAddress || form.shippingAddress));
    const { lookup, fetchDetails, clearLookup } = useGstLookup(form, setForm);
    const id = useId();

    const registered = isRegistered(form);
    const gstinComplete = form.gstin.length === 15;

    useEffect(() => {
        const onKeyDown = (event) => {
            if (event.key === "Escape" && !saving) onClose();
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [onClose, saving]);

    const change = (key, value) => {
        setForm((old) => ({ ...old, [key]: value }));
        setErrors((old) => ({ ...old, [key]: undefined }));
        if (key === "gstin" || key === "gstRegistrationType") clearLookup();
    };

    const inputProps = (key, extraClass = "") => ({
        id: `${id}-${key}`,
        className: `cm-input ${extraClass}`.trim(),
        value: form[key],
        "aria-invalid": errors[key] ? true : undefined,
        "aria-describedby": errors[key] ? `${id}-${key}-error` : undefined,
        onChange: (event) => change(key, event.target.value),
    });

    const renderError = (key) =>
        errors[key] ? (
            <span className="cm-error" id={`${id}-${key}-error`} role="alert">
                <AlertCircle size={12} />
                {errors[key]}
            </span>
        ) : null;

    const save = async () => {
        if (!storeId) return toast.error("Select a store first.");
        const wrong = customerFormErrors(form, customer);
        setErrors(wrong);
        if (Object.keys(wrong).length) return undefined;

        const payload = { ...customerPayload(form, customer), storeId: Number(storeId), customerType: customer?.customerType ?? "B2B" };
        setSaving(true);
        try {
            const saved = customer ? await updateCustomer(customer.id, payload) : await saveCustomer(payload);
            toast.success(
                customer
                    ? "Party updated."
                    : saved?.alreadyExisted
                      ? `Existing party selected: ${saved.customerName}. Saved details were not changed.`
                      : "Party added.",
            );
            return onSaved(saved);
        } catch (failure) {
            const data = failure?.response?.data;
            setErrors(data?.fieldErrors || {});
            toast.error(data?.message || data?.error || "Unable to save party.");
            return setSaving(false);
        }
    };

    const handleBackdropClick = (event) => {
        if (event.target === event.currentTarget && !saving) onClose();
    };

    return (
        <div
            className="cm-overlay"
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${id}-title`}
            onMouseDown={handleBackdropClick}
        >
            <div className="cm-modal">
                <div className="cm-head">
                    <h2 id={`${id}-title`} className="cm-title">
                        {customer ? "Edit Customer" : "New Customer"}
                    </h2>
                    <button type="button" className="cm-close" onClick={onClose} disabled={saving} aria-label="Close">
                        <X size={18} />
                    </button>
                </div>

                <div className="cm-body">
                    <section className="cm-section">
                        <h3 className="cm-section-title">Party Details</h3>
                        <div className="cm-grid">
                            <div className="cm-field">
                                <label className="cm-label" htmlFor={`${id}-customerName`}>
                                    <span>Party Name <span className="cm-req">*</span></span>
                                </label>
                                <input
                                    {...inputProps("customerName")}
                                    placeholder="Enter party name"
                                    maxLength={150}
                                    autoFocus
                                />
                                {renderError("customerName")}
                            </div>

                            <div className="cm-field">
                                <label className="cm-label" htmlFor={`${id}-mobileNumber`}>
                                    <span>Mobile Number <span className="cm-req">*</span></span>
                                </label>
                                <input
                                    {...inputProps("mobileNumber")}
                                    placeholder="10-digit mobile"
                                    inputMode="numeric"
                                    maxLength={10}
                                    onChange={(event) => change("mobileNumber", event.target.value.replace(/\D/g, "").slice(0, 10))}
                                />
                                {renderError("mobileNumber")}
                            </div>
                        </div>

                        <div className="cm-field">
                            <span className="cm-label">
                                <span>GST Status <span className="cm-req">*</span></span>
                            </span>
                            <div className="cm-segmented" role="radiogroup" aria-label="GST Status">
                                {!isProforma && (
                                    <button
                                        type="button"
                                        role="radio"
                                        aria-checked={!registered}
                                        className={`cm-seg-btn ${!registered ? "active" : ""}`}
                                        onClick={() => change("gstRegistrationType", "UNREGISTERED")}
                                    >
                                        Unregistered
                                    </button>
                                )}
                                <button
                                    type="button"
                                    role="radio"
                                    aria-checked={registered}
                                    className={`cm-seg-btn ${registered ? "active" : ""}`}
                                    onClick={() => change("gstRegistrationType", "REGISTERED")}
                                >
                                    Registered
                                </button>
                            </div>
                        </div>
                    </section>

                    {registered && (
                        <section className="cm-section">
                            <h3 className="cm-section-title">GST Details</h3>
                            <div className="cm-field">
                                <label className="cm-label" htmlFor={`${id}-gstin`}>
                                    <span>GSTIN <span className="cm-req">*</span></span>
                                    <span className={`cm-counter ${gstinComplete ? "ready" : ""}`}>{form.gstin.length}/15</span>
                                </label>
                                <div className="cm-gstin-row">
                                    <input
                                        {...inputProps("gstin", "mono")}
                                        placeholder="15-character GSTIN"
                                        maxLength={15}
                                        autoComplete="off"
                                        onChange={(event) =>
                                            change("gstin", event.target.value.toUpperCase().replace(/[^0-9A-Z]/g, ""))
                                        }
                                    />
                                    <button
                                        type="button"
                                        className="cm-fetch-btn"
                                        disabled={!gstinComplete || lookup.busy}
                                        onClick={fetchDetails}
                                    >
                                        {lookup.busy && <Loader2 size={14} className="cm-spin" />}
                                        {lookup.busy ? "Fetching..." : "Fetch GST"}
                                    </button>
                                </div>
                                {renderError("gstin")}
                                {!errors.gstin && lookup.message && (
                                    <div className={`cm-lookup-msg ${lookup.failed ? "failed" : ""}`} role="status">
                                        {lookup.failed ? <AlertCircle size={13} /> : <CheckCircle2 size={13} />}
                                        <span>{lookup.message}</span>
                                    </div>
                                )}
                            </div>

                            <div className="cm-grid">
                                <div className="cm-field">
                                    <label className="cm-label" htmlFor={`${id}-legalName`}>
                                        <span>Legal Name <span className="cm-req">*</span></span>
                                    </label>
                                    <input
                                        {...inputProps("legalName")}
                                        placeholder="As on GST certificate"
                                        maxLength={200}
                                    />
                                    {renderError("legalName")}
                                </div>

                                <div className="cm-field">
                                    <label className="cm-label" htmlFor={`${id}-tradeName`}>
                                        <span>Trade Name</span>
                                        <span className="cm-opt">Optional</span>
                                    </label>
                                    <input
                                        {...inputProps("tradeName")}
                                        placeholder="Display name"
                                        maxLength={200}
                                    />
                                    {renderError("tradeName")}
                                </div>
                            </div>
                        </section>
                    )}

                    {!registered && !showMore && (
                        <button type="button" className="cm-expand-link" onClick={() => setShowMore(true)}>
                            <Plus size={14} />
                            Add state, email &amp; address
                        </button>
                    )}

                    {(registered || showMore) && (
                        <section className="cm-section">
                            <h3 className="cm-section-title">Contact &amp; Address</h3>
                            <div className="cm-grid">
                                <div className="cm-field">
                                    <label className="cm-label" htmlFor={`${id}-state`}>
                                        <span>State</span>
                                        <span className="cm-opt">Optional</span>
                                    </label>
                                    <input
                                        {...inputProps("state")}
                                        placeholder="Select state"
                                        list={`${id}-states`}
                                        maxLength={100}
                                    />
                                    <datalist id={`${id}-states`}>
                                        {STATE_NAMES.map((name) => (
                                            <option key={name} value={name} />
                                        ))}
                                    </datalist>
                                    {renderError("state")}
                                </div>

                                <div className="cm-field">
                                    <label className="cm-label" htmlFor={`${id}-email`}>
                                        <span>Email</span>
                                        <span className="cm-opt">Optional</span>
                                    </label>
                                    <input
                                        {...inputProps("email")}
                                        type="email"
                                        placeholder="name@company.com"
                                        maxLength={150}
                                    />
                                    {renderError("email")}
                                </div>

                                {!isProforma && (
                                    <>
                                        <div className="cm-field cm-span-2">
                                            <label className="cm-label" htmlFor={`${id}-billingAddress`}>
                                                <span>Billing Address</span>
                                                <span className="cm-opt">Optional</span>
                                            </label>
                                            <textarea
                                                {...inputProps("billingAddress")}
                                                className="cm-textarea"
                                                placeholder="Street, area, city, PIN"
                                                maxLength={500}
                                            />
                                            {renderError("billingAddress")}
                                        </div>

                                        <div className="cm-span-2">
                                            <label className="cm-check">
                                                <input
                                                    type="checkbox"
                                                    checked={form.differentShipping}
                                                    onChange={(event) => change("differentShipping", event.target.checked)}
                                                />
                                                Ship to a different address
                                            </label>
                                        </div>

                                        {form.differentShipping && (
                                            <div className="cm-field cm-span-2">
                                                <label className="cm-label" htmlFor={`${id}-shippingAddress`}>
                                                    <span>Shipping Address</span>
                                                    <span className="cm-opt">Optional</span>
                                                </label>
                                                <textarea
                                                    {...inputProps("shippingAddress")}
                                                    className="cm-textarea"
                                                    placeholder="Delivery street, area, city, PIN"
                                                    maxLength={500}
                                                />
                                                {renderError("shippingAddress")}
                                            </div>
                                        )}
                                    </>
                                )}
                            </div>
                        </section>
                    )}
                </div>

                <div className="cm-foot">
                    <button type="button" className="cm-btn ghost" onClick={onClose} disabled={saving}>
                        Cancel
                    </button>
                    <button type="button" className="cm-btn primary" disabled={saving} onClick={save}>
                        {saving && <Loader2 size={14} className="cm-spin" />}
                        {saving ? "Saving..." : customer ? "Save Changes" : "Save Customer"}
                    </button>
                </div>
            </div>
        </div>
    );
}
