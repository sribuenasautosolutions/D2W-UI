import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import "./ui.css";

/**
 * Right-side panel: fixed header (title, badge, subtitle, optional tabs), scrolling body, optional
 * sticky footer. Escape and a click on the backdrop call onClose. A Dialog opened above it keeps
 * its own Escape and clicks.
 * tabs: [{ id, label }]
 */
export default function SlideOverDrawer({ title, subtitle, badge, tabs, activeTab, onTabChange, footer, onClose, wide = false, children }) {
    const titleId = useId();
    const panelRef = useRef(null);
    const closeRef = useRef(onClose);

    useEffect(() => {
        closeRef.current = onClose;
    }, [onClose]);

    useEffect(() => {
        const previous = document.activeElement;
        panelRef.current?.focus();
        const onKeyDown = (event) => {
            if (event.key !== "Escape" || document.querySelector(".ui-dialog")) return;
            // With one drawer opened from another, only the top one closes.
            const open = document.querySelectorAll(".ui-drawer");
            if (open[open.length - 1] === panelRef.current) closeRef.current?.();
        };
        document.addEventListener("keydown", onKeyDown);
        return () => {
            document.removeEventListener("keydown", onKeyDown);
            previous?.focus?.();
        };
    }, []);

    return createPortal(
        <div
            className="ui-drawer-backdrop"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) onClose?.();
            }}
        >
            <div className={wide ? "ui-drawer ui-drawer--wide" : "ui-drawer"} ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId}>
                <div className="ui-drawer__header">
                    <div className="ui-page-header__text">
                        <div className="ui-page-header__line">
                            <h2 className="ui-drawer__title" id={titleId}>{title}</h2>
                            {badge}
                        </div>
                        {subtitle && <p className="ui-page-header__subtitle">{subtitle}</p>}
                    </div>
                    <button type="button" className="ui-btn ui-btn--secondary ui-btn--small" onClick={onClose}>
                        Close
                    </button>
                </div>
                {tabs?.length > 0 && (
                    <div className="ui-tabs" role="tablist">
                        {tabs.map((tab) => (
                            <button
                                key={tab.id}
                                type="button"
                                role="tab"
                                aria-selected={activeTab === tab.id}
                                onClick={() => onTabChange(tab.id)}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                )}
                <div className="ui-drawer__body">{children}</div>
                {footer && <div className="ui-drawer__footer">{footer}</div>}
            </div>
        </div>,
        document.body
    );
}
