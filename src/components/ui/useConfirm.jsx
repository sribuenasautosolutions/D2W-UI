import { useCallback, useEffect, useRef, useState } from "react";
import ConfirmDialog from "./ConfirmDialog";

/**
 * Promise version of window.confirm:
 *
 *   const [confirm, confirmDialog] = useConfirm();
 *   if (!(await confirm({ title: "Delete?", danger: true }))) return;
 *   ...
 *   return <>{page}{confirmDialog}</>;
 *
 * Options are the ConfirmDialog props. Unlike window.confirm the page keeps running while the question
 * is open, so re-check anything that can change in the meantime.
 */
export default function useConfirm() {
    const [options, setOptions] = useState(null);
    const resolver = useRef(null);

    const settle = useCallback((answer) => {
        resolver.current?.(answer);
        resolver.current = null;
        setOptions(null);
    }, []);

    const confirm = useCallback(
        (next) =>
            new Promise((resolve) => {
                // A second question while one is open answers the first with "no".
                resolver.current?.(false);
                resolver.current = resolve;
                setOptions(next);
            }),
        []
    );

    // Leaving the page while a question is open counts as "no".
    useEffect(() => () => resolver.current?.(false), []);

    const dialog = options ? (
        <ConfirmDialog {...options} open onConfirm={() => settle(true)} onCancel={() => settle(false)} />
    ) : null;

    return [confirm, dialog];
}
