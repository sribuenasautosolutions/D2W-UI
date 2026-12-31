import { useEffect, useRef, useState } from "react";
import { fetchGstDetails } from "../services/gstLookupService";
import { changeCustomerField, gstLookupError, gstLookupMessage, mergeGstDetails, rememberGstDetails } from "../utils/customerForm";

const IDLE = { busy: false, message: "", failed: false };

/** The "Verify GST" action of a customer form. It never blocks typing or saving. */
export default function useGstLookup(form, setForm, { storeId, purpose }) {
    const [lookup, setLookup] = useState(IDLE);
    const details = useRef(null); // loaded for the GSTIN that is in the form now
    const filledBefore = useRef({}); // what earlier lookups found: replaced by a new lookup unless the user changed it
    const running = useRef(null); // the request whose answer is still wanted
    const latestForm = useRef(form);
    useEffect(() => {
        latestForm.current = form;
    }, [form]);

    const verifyGst = async () => {
        if (running.current) return;
        if (!storeId) {
            setLookup({ busy: false, message: "Select a store first", failed: true });
            return;
        }
        const request = {};
        running.current = request;
        setLookup({ busy: true, message: "", failed: false });
        try {
            const found = await fetchGstDetails({ gstin: latestForm.current.gstin, storeId, purpose });
            if (running.current !== request) return;
            const result = mergeGstDetails(latestForm.current, found, filledBefore.current);
            details.current = found;
            filledBefore.current = rememberGstDetails(filledBefore.current, found);
            setForm(result.form);
            setLookup({ busy: false, message: gstLookupMessage(result), failed: false });
        } catch (error) {
            if (running.current !== request) return;
            setLookup({ busy: false, message: gstLookupError(error), failed: true });
        }
        running.current = null;
    };

    const changeField = (key, value) => {
        const { form: next, shipping } = changeCustomerField(latestForm.current, key, value, details.current);
        latestForm.current = next;
        setForm(next);
        if (key === "gstin" || key === "gstRegistrationType") {
            // Details and a late answer belong to the previous number.
            running.current = null;
            details.current = null;
            setLookup(IDLE);
        } else if (shipping) {
            setLookup({ busy: false, message: gstLookupMessage({ shipping }), failed: false });
        }
    };

    /** For saving: an answer that arrives later must not change the form any more. */
    const cancelLookup = () => {
        if (!running.current) return;
        running.current = null;
        setLookup(IDLE);
    };

    return { lookup, verifyGst, changeField, cancelLookup };
}
