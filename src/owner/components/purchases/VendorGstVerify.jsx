import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { fetchGstDetails } from "../../../services/gstLookupService";
import { gstLookupError } from "../../../utils/customerForm";
import { NO_GST, mergeVendorGst, staleGstMessage, syncVendorGst, vendorGstMessage } from "../../../utils/vendorGst";
import "./VendorGstVerify.css";

/**
 * "Verify GST" of a new vendor's form, for the form's grid. It fills vendor name, state, address and pincode, and never
 * blocks typing or saving. Show it as long as the form is open, because it notes which fields the user edits.
 */
export default function VendorGstVerify({ form, setForm, storeId, saving, buttonClass }) {
    const [lookup, setLookup] = useState({ key: null });
    const latest = useRef(null);
    const gst = useRef(NO_GST);
    const running = useRef(null);

    // A result belongs to one GST number in one store.
    const key = `${storeId}|${form.gstNumber}`;
    // Before the screen is drawn, so that details of the previous GST number can never be saved with the new one.
    useLayoutEffect(() => {
        const next = syncVendorGst(gst.current, form);
        gst.current = next.state;
        latest.current = { form: next.form, key };
        if (next.form !== form) setForm(next.form);
        if (next.stale) setLookup({ stale: true, message: staleGstMessage(next.removed) });
    }, [form, key, setForm]);
    useEffect(() => {
        // An answer that arrives after Save must not change the form any more.
        if (saving) running.current = null;
    }, [saving]);

    const shown = lookup.stale || lookup.key === key ? lookup : {};

    const verify = async () => {
        if (running.current?.key === key) return;
        if (!storeId) {
            setLookup({ key, message: "Select a store first", failed: true });
            return;
        }
        const request = { key };
        running.current = request;
        setLookup({ key, busy: true });
        let done;
        try {
            const details = await fetchGstDetails({ gstin: form.gstNumber, storeId, purpose: "VENDOR_CREATE" });
            const result = mergeVendorGst(latest.current.form, details, gst.current.edited);
            done = { key, details, addressTooLong: result.tooLong.includes("address"), message: vendorGstMessage(result, details) };
            if (running.current === request && latest.current.key === key) {
                const filled = Object.fromEntries(result.filled.map((field) => [field, result.form[field]]));
                gst.current = { ...gst.current, written: { ...gst.current.written, ...filled }, gstin: form.gstNumber };
                setForm(result.form);
            }
        } catch (error) {
            done = { key, message: gstLookupError(error), failed: true };
        }
        const wanted = running.current === request && latest.current.key === key;
        if (running.current === request) running.current = null;
        setLookup((current) => (wanted ? done : current.key === key ? { key: null } : current));
    };

    return (
        <>
            <div className="vgv-action">
                <button type="button" className={buttonClass} onClick={verify} disabled={form.gstNumber.length !== 15 || shown.busy || saving}>
                    {shown.busy ? "Verifying..." : "Verify GST"}
                </button>
            </div>
            {shown.message && (
                <div className={`vgv-result ${shown.failed ? "vgv-result--failed" : ""}`} role="status">
                    <p>{shown.message}</p>
                    {shown.addressTooLong && (
                        <dl>
                            <dt>GST address</dt>
                            <dd>{shown.details.principalAddress}</dd>
                        </dl>
                    )}
                </div>
            )}
        </>
    );
}
