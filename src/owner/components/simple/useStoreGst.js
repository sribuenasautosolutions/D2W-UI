import { useRef, useState } from "react";
import { fetchGstDetails } from "../../../services/gstLookupService";
import { gstLookupError } from "../../../utils/customerForm";
import { clearStoreGst, fillStoreGst } from "../../../utils/storeGst";

/** The values of a new store's form, with "Verify GST". A lookup never blocks typing or saving. */
export default function useStoreGst(organizationId, start) {
    const [values, setValues] = useState(start);
    const [lookup, setLookup] = useState({});
    const latest = useRef(values);
    const written = useRef({}); // what GST details filled
    const asking = useRef(null); // the lookup whose answer is still wanted

    const change = (next) => {
        latest.current = next;
        setValues(next);
    };

    const setValue = (key, value) => {
        let next = { ...latest.current, [key]: value };
        if (key === "gstno" && value !== latest.current.gstno) {
            // The details belong to the previous number.
            next = clearStoreGst(next, written.current);
            written.current = {};
            stopLookup();
        }
        change(next);
    };

    /** Returns the filled values, or nothing when the lookup failed or its answer is no longer wanted. */
    const verifyGst = async () => {
        const request = {};
        asking.current = request;
        setLookup({ busy: true });
        try {
            const details = await fetchGstDetails({ gstin: latest.current.gstno, organizationId, purpose: "STORE_CREATE" });
            if (asking.current !== request) return null;
            const result = fillStoreGst(latest.current, details, written.current);
            written.current = result.written;
            change(result.form);
            setLookup({ message: result.message });
            return result.form;
        } catch (error) {
            if (asking.current === request) setLookup({ message: gstLookupError(error), failed: true });
            return null;
        }
    };

    /** An answer that arrives later must not change the form any more. */
    const stopLookup = () => {
        asking.current = null;
        setLookup({});
    };

    return { values, setValue, lookup, verifyGst, stopLookup };
}
