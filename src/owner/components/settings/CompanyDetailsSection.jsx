import { useCallback, useEffect, useRef, useState } from "react";
import { COMPANY_DETAILS, readCompanyDetails } from "../../../components/invoiceCompanyDetails";
import { getInvoiceCompanyDetails, saveInvoiceCompanyDetails } from "../../../services/invoiceCompanyDetailsService";
import Button from "../../../components/ui/Button";

const reason = (error, fallback) => error.response?.data?.message || fallback;

// Saves in progress by store id, kept outside the page so leaving it and coming back reads the new choice.
const pendingSaves = new Map();

// `session` holds the last answer of the server. All changes based on it share it, so once one of them meets a
// change by someone else, the ones waiting behind it are not saved either.
const fromServer = (storeId, data) => {
  const details = readCompanyDetails(data.details);
  return { storeId, canEdit: data.canEdit === true, details, error: "", session: { revision: data.revision, details, conflict: false } };
};

/**
 * The company details of one store. `loaded` belongs to one store id; while another store is selected it
 * counts as "not loaded", so a late answer can never show under the wrong store.
 */
export function useStoreCompanyDetails(storeId) {
  const [loaded, setLoaded] = useState(null); // { storeId, canEdit, details, error, session }
  const [saveState, setSaveState] = useState({ storeId: null, status: "", message: "" });
  const visit = useRef(0); // changes with every load, so answers from an earlier visit are ignored
  const lastSave = useRef(0);

  const load = useCallback(async () => {
    const thisVisit = ++visit.current;
    setLoaded(null);
    setSaveState({ storeId, status: "", message: "" });
    if (storeId == null) return;
    // Coming back to a store: read it only after its last change is saved.
    await pendingSaves.get(storeId);
    if (visit.current !== thisVisit) return;
    try {
      const data = await getInvoiceCompanyDetails(storeId);
      if (visit.current !== thisVisit) return;
      setLoaded(fromServer(storeId, data));
    } catch (error) {
      if (visit.current !== thisVisit) return;
      setLoaded({ storeId, canEdit: false, details: null, error: reason(error, "Unable to load the company details of this store.") });
    }
  }, [storeId]);

  useEffect(() => {
    load();
    return () => { visit.current += 1; };
  }, [load]);

  const current = loaded?.storeId === storeId ? loaded : null;

  // Changes are saved one after another, always to the store they were made in.
  const change = (field, value) => {
    if (!current?.canEdit) return;
    const { session } = current;
    const details = { ...current.details, [field]: value };
    const thisVisit = visit.current;
    const save = ++lastSave.current;
    setLoaded({ ...current, details });
    setSaveState({ storeId, status: "saving", message: "Saving…" });
    const request = (pendingSaves.get(storeId) || Promise.resolve()).then(async () => {
      if (session.conflict) return;
      try {
        const data = await saveInvoiceCompanyDetails(storeId, session.revision, details);
        session.revision = data.revision;
        session.details = readCompanyDetails(data.details);
        if (visit.current !== thisVisit) return;
        if (lastSave.current === save) setSaveState({ storeId, status: "saved", message: "Saved" });
      } catch (error) {
        session.conflict = error.response?.status === 409;
        if (session.conflict) {
          const latest = await getInvoiceCompanyDetails(storeId).catch(() => null);
          if (visit.current !== thisVisit) return;
          setLoaded(latest ? fromServer(storeId, latest) : { storeId, canEdit: false, details: null, error: "Unable to load the company details of this store." });
          setSaveState({ storeId, status: "error", message: "Not saved. Someone else changed these. Now showing the latest." });
          return;
        }
        if (visit.current !== thisVisit || lastSave.current !== save) return;
        setLoaded({ ...current, details: session.details });
        setSaveState({ storeId, status: "error", message: reason(error, "Not saved. Please try again.") });
      }
    });
    pendingSaves.set(storeId, request);
  };

  return {
    details: readCompanyDetails(current?.details),
    canEdit: current?.canEdit === true,
    loading: storeId != null && !current,
    error: current?.error || "",
    saveState: saveState.storeId === storeId ? saveState : { status: "", message: "" },
    change,
    reload: load,
  };
}

export default function CompanyDetailsSection({ storeId, storeName, company }) {
  const { details, canEdit, loading, error, saveState, change, reload } = company;

  return <section className="panel">
    <header>
      <h2>Invoice Company Details</h2>
      <span role="status" className={saveState.status === "error" ? "inv-set__failed" : undefined}>{saveState.message}</span>
    </header>
    <div className="inv-set__body">
      {storeId == null && <p className="inv-set__note">Choose a store at the top of the page to set its company details.</p>}
      {loading && <p className="inv-set__note">Loading…</p>}
      {error && <>
        <p className="inv-set__failed" role="alert">{error}</p>
        <div><Button variant="secondary" onClick={reload}>Retry</Button></div>
      </>}
      {storeId != null && !loading && !error && <>
        <p className="inv-set__note">{canEdit
          ? <>Saved for <b>{storeName}</b> only. Other stores keep their own choices.</>
          : <>Only a manager can change these for <b>{storeName}</b>.</>}</p>
        <div className="inv-set__columns">
          {COMPANY_DETAILS.map(({ field, label }) => <label key={field}>
            <span>{label}</span>
            <input type="checkbox" role="switch" checked={details[field]} disabled={!canEdit} onChange={(event) => change(field, event.target.checked)} />
          </label>)}
        </div>
        <p className="inv-set__note">A GST invoice normally needs the store name, address and GSTIN. Ask your CA before you turn these off.</p>
      </>}
    </div>
  </section>;
}
