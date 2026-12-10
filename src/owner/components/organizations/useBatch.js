import { useCallback, useEffect, useRef, useState } from "react";

const PARALLEL = 6;

/**
 * Loads one value per id, a few at a time, for APIs that have no bulk form.
 * values[id] is undefined while loading and null when it is not available.
 * refresh(id) loads one id again.
 */
export default function useBatch(ids, loadOne) {
    const [values, setValues] = useState({});
    const loader = useRef(loadOne);
    const idsKey = ids.join(",");

    useEffect(() => {
        loader.current = loadOne;
    });

    const refresh = useCallback(async (id) => {
        let value;
        try {
            value = await loader.current(id);
        } catch {
            value = null;
        }
        setValues((current) => ({ ...current, [id]: value }));
    }, []);

    useEffect(() => {
        let live = true;
        const queue = idsKey ? idsKey.split(",") : [];
        const worker = async () => {
            while (live && queue.length) await refresh(queue.shift());
        };
        for (let i = 0; i < PARALLEL; i += 1) worker();
        return () => {
            live = false;
        };
    }, [idsKey, refresh]);

    return [values, refresh];
}
