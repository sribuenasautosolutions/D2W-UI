import { useEffect, useState } from "react";
import { getPincode } from "../../../services/companySetupService";

/** District and state of a 6-digit pincode, from GET /api/pincode/{pincode}. */
export default function usePincode(pincode) {
    const [found, setFound] = useState({});
    const ready = /^\d{6}$/.test(pincode);

    useEffect(() => {
        if (!ready) return undefined;
        let live = true;
        getPincode(pincode).then(
            (data) => live && setFound({ pincode, district: data?.district || "", state: data?.state || "" }),
            () => live && setFound({ pincode, failed: true })
        );
        return () => {
            live = false;
        };
    }, [pincode, ready]);

    if (!ready) return { status: "empty" };
    if (found.pincode !== pincode) return { status: "loading" };
    if (found.failed || !found.district || !found.state) return { status: "failed" };
    return { status: "ready", district: found.district, state: found.state };
}
