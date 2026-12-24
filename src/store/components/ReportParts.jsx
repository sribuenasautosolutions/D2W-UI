import { ArrowLeft, Printer } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import Button from "../../components/ui/Button";
import { printCleanDocument } from "../../utils/cleanPrint";

/** "/owner/reports" or "/store/reports", matching the pages the user came from. */
export function useReportsBase() {
    return useLocation().pathname.startsWith("/owner") ? "/owner/reports" : "/store/reports";
}

/** Title, the way back to all reports, and printing (the print window can also save a PDF). */
export function ReportPage({ title, note, actions, back, printable = true, children }) {
    const base = useReportsBase();
    return (
        <div className="ui-page simple rp">
            <header className="head">
                <div>
                    <Link to={back?.to || base} className="org-back"><ArrowLeft size={16} aria-hidden="true" /> {back?.label || "Reports"}</Link>
                    <h1>{title}</h1>
                    {note && <p>{note}</p>}
                </div>
                <div className="head__acts">
                    {actions}
                    {printable && <Button variant="secondary" onClick={() => printCleanDocument()}><Printer size={16} aria-hidden="true" /> Print or save PDF</Button>}
                </div>
            </header>
            {children}
        </div>
    );
}

/** tabs: [[key, label]] */
export function ReportTabs({ tabs, active, onChange, label }) {
    return (
        <div className="ui-tabs ui-tabs--page rp-tabs" role="tablist" aria-label={label}>
            {tabs.map(([key, text]) => (
                <button key={key} type="button" role="tab" aria-selected={active === key} onClick={() => onChange(key)}>{text}</button>
            ))}
        </div>
    );
}
