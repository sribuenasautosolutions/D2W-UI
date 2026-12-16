import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import "./ui.css";

// React bubbles events out of a portal to its owner; a drawer or card behind the dialog must not see them.
const stopHere = (event) => event.stopPropagation();

/** A modal window. Escape calls onClose. Render it only while it should be open, or pass `open`. */
/** `full`: fills the screen under 640px (wizards). */
export default function Dialog({ open = true, title, onClose, footer, wide = false, full = false, children }) {
    const titleId = useId();
    const panelRef = useRef(null);

    useEffect(() => {
        if (!open) return undefined;
        const previous = document.activeElement;
        const panel = panelRef.current;
        const first = panel?.querySelector("input, select, textarea") || panel?.querySelector("button");
        first?.focus();
        return () => previous?.focus?.();
    }, [open]);

    if (!open) return null;

    return createPortal(
        <div
            className={full ? "ui-dialog-backdrop ui-dialog-backdrop--full" : "ui-dialog-backdrop"}
            onClick={stopHere}
            onMouseDown={stopHere}
            onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === "Escape") onClose?.();
            }}
        >
            <div className={["ui-dialog", wide && "ui-dialog--wide", full && "ui-dialog--full"].filter(Boolean).join(" ")} ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId}>
                <h2 className="ui-dialog__title" id={titleId}>
                    {title}
                </h2>
                <div className="ui-dialog__body">{children}</div>
                {footer && <div className="ui-dialog__footer">{footer}</div>}
            </div>
        </div>,
        document.body
    );
}
