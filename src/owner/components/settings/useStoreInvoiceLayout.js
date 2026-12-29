import { useCallback, useEffect, useRef, useState } from "react";
import { cleanLayout, keepOldBrowserLayout, oldBrowserLayout } from "../../../components/invoiceLayout";
import {
  getInvoiceLayout,
  getProformaLayout,
  saveInvoiceLayout,
  saveProformaLayout,
} from "../../../services/invoiceLayoutService";

const reason = (error, fallback) => error.response?.data?.message || fallback;

/**
 * The invoice or proforma layout of one store. Each document type (`"invoice"` or `"proforma"`) is stored
 * independently in the backend so turning a setting off in one never changes the other.
 */
export default function useStoreInvoiceLayout(storeId, docType = "invoice") {
  const isProforma = docType === "proforma";
  const label = isProforma ? "proforma" : "invoice";
  const [loaded, setLoaded] = useState(null); // { key, canEdit, saved, revision, layout, error }
  const [draft, setDraft] = useState(null); // the unsaved layout
  const [status, setStatus] = useState({ key: null, type: "", message: "" });
  const visit = useRef(0);
  const scopeKey = storeId == null ? null : `${storeId}:${docType}`;

  const load = useCallback(async () => {
    const thisVisit = ++visit.current;
    setLoaded(null);
    setDraft(null);
    if (storeId == null) return;
    try {
      const data = isProforma ? await getProformaLayout(storeId) : await getInvoiceLayout(storeId);
      if (visit.current !== thisVisit) return;
      setLoaded({
        key: `${storeId}:${docType}`,
        canEdit: data.canEdit === true,
        saved: Boolean(data.layout),
        revision: data.revision,
        layout: data.layout ? cleanLayout(data.layout) : oldBrowserLayout(),
        error: "",
      });
    } catch (error) {
      if (visit.current !== thisVisit) return;
      setLoaded({
        key: `${storeId}:${docType}`,
        canEdit: false,
        saved: false,
        layout: null,
        error: reason(error, `Unable to load the ${label} settings of this store.`),
      });
    }
  }, [storeId, docType, isProforma, label]);

  useEffect(() => {
    load();
    return () => { visit.current += 1; };
  }, [load]);

  const current = loaded?.key === scopeKey ? loaded : null;
  const shownStatus = status.key === scopeKey ? status : { type: "", message: "" };
  const saving = shownStatus.type === "saving";
  const layout = (current && draft) || current?.layout || cleanLayout(null);
  const canEdit = current?.canEdit === true && !saving;

  const change = (patch) => {
    if (!canEdit) return;
    setDraft({ ...layout, ...patch });
    if (shownStatus.type !== "conflict") setStatus({ key: scopeKey, type: "", message: "" });
  };

  const save = async () => {
    if (!canEdit) return;
    const thisVisit = visit.current;
    setStatus({ key: scopeKey, type: "saving", message: "Saving…" });
    try {
      const data = isProforma
        ? await saveProformaLayout(storeId, current.revision, layout)
        : await saveInvoiceLayout(storeId, current.revision, layout);
      if (!isProforma) keepOldBrowserLayout();
      if (visit.current === thisVisit) {
        setDraft(null);
        setLoaded({ ...current, saved: true, revision: data.revision, layout: cleanLayout(data.layout) });
      }
      setStatus({ key: scopeKey, type: "saved", message: `Saved ${label} settings for this store` });
      return true;
    } catch (error) {
      const conflict = error.response?.status === 409;
      setStatus({
        key: scopeKey,
        type: conflict ? "conflict" : "error",
        message: conflict ? "Not saved. Someone else changed these settings." : reason(error, "Not saved. Please try again."),
      });
      return false;
    }
  };

  const reload = () => {
    setStatus({ key: scopeKey, type: "", message: "" });
    load();
  };

  return {
    layout, change, save, reload, canEdit, saving,
    loading: scopeKey != null && !current,
    error: current?.error || "",
    saved: current?.saved === true,
    readOnly: current != null && !current.error && !current.canEdit,
    changed: Boolean(current && draft),
    status: shownStatus,
  };
}
