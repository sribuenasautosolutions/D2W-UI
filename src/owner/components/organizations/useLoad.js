import { useCallback, useEffect, useState } from "react";
import { apiError } from "../../../services/organizationService";

/**
 * Runs `loader` (wrap it in useCallback) and ignores answers that arrive too late.
 * reload() keeps the old data on screen while the new data is fetched.
 */
export default function useLoad(loader, fallbackError = "Unable to load") {
    const [version, setVersion] = useState(0);
    const [result, setResult] = useState({});

    useEffect(() => {
        let live = true;
        loader().then(
            (data) => live && setResult({ loader, version, data, error: "" }),
            (error) => live && setResult({ loader, version, error: apiError(error, fallbackError) })
        );
        return () => {
            live = false;
        };
    }, [loader, version, fallbackError]);

    const reload = useCallback(() => setVersion((v) => v + 1), []);
    const sameRequest = result.loader === loader;

    return {
        data: sameRequest ? result.data : undefined,
        error: sameRequest && result.version === version ? result.error : "",
        loading: !sameRequest,
        reload,
    };
}
