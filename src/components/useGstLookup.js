import { useEffect, useRef, useState } from "react";
import { fetchGstDetails } from "../services/gstLookupService";
import { mergeGstDetails } from "../utils/customerForm";

const LABELS = { legalName: "Legal name", tradeName: "Trade name", state: "State", billingAddress: "Billing address" };

/** The "Fetch GST Details" action of a customer form. It never blocks typing or saving. */
export default function useGstLookup(form, setForm) {
    const [lookup, setLookup] = useState({ busy: false, message: "", failed: false });
    const last = useRef({});
    const latestForm = useRef(form);
    useEffect(() => {
        latestForm.current = form;
    }, [form]);

    const fetchDetails = async () => {
        const gstin = form.gstin;
        setLookup({ busy: true, message: "", failed: false });
        try {
            const details = await fetchGstDetails(gstin);
            // The number was changed meanwhile: this answer is for another business.
            if (latestForm.current.gstin !== gstin) return setLookup({ busy: false, message: "", failed: false });
            const { form: next, filled } = mergeGstDetails(latestForm.current, details, last.current);
            last.current = details;
            setForm(next);
            const missing = ["legalName", "billingAddress"].filter((key) => !details[key] && !next[key].trim());
            const parts = [
                filled.length ? `Filled: ${filled.map((key) => LABELS[key]).join(", ")}.` : "GSTIN is valid. Nothing was changed.",
                missing.length ? `Please type: ${missing.map((key) => LABELS[key]).join(", ")}.` : "",
            ];
            setLookup({ busy: false, message: parts.join(" ").trim(), failed: false });
        } catch (error) {
            setLookup({
                busy: false,
                message: error?.response ? "GST details are not available. Please enter them yourself." : error.message,
                failed: true,
            });
        }
    };

    const clearLookup = () => setLookup({ busy: false, message: "", failed: false });
    return { lookup, fetchDetails, clearLookup };
}
