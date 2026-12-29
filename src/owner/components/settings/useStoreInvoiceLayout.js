import { useCallback, useEffect, useRef, useState } from "react";
import { cleanLayout, keepOldBrowserLayout, oldBrowserLayout } from "../../../components/invoiceLayout";
import { getInvoiceLayout, saveInvoiceLayout } from "../../../services/invoiceLayoutService";

const reason = (error, fallback) => error.response?.data?.message || fallback;

/**
 * The invoice layout of one store. Changes stay on this page until save() is called.
 * They are dropped when the store changes, so they can never be saved to another store. A save carries the
 * revision it is based on, so it can never replace a newer save of someone else.
 */
export default function useStoreInvoiceLayout(storeId) {
  const [loaded, setLoaded] = useState(null); // { storeId, canEdit, saved, revision, layout, error }
  const [draft, setDraft] = useState(null); // the unsaved layout
  const [status, setStatus] = useState({ storeId: null, type: "", message: "" });
  const visit = useRef(0); // changes with every load, so a late answer never shows under another store

  const load = useCallback(async () => {
    const thisVisit = ++visit.current;
    setLoaded(null);
    setDraft(null);
    if (storeId == null) return;
    try {
      const data = await getInvoiceLayout(storeId);
      if (visit.current !== thisVisit) return;
      setLoaded({
        storeId, canEdit: data.canEdit === true, saved: Boolean(data.layout), revision: data.revision,
        layout: data.layout ? cleanLayout(data.layout) : oldBrowserLayout(), error: "",
      });
    } catch (error) {
      if (visit.current !== thisVisit) return;
      setLoaded({ storeId, canEdit: false, saved: false, layout: null, error: reason(error, "Unable to load the invoice settings of this store.") });
    }
  }, [storeId]);

  useEffect(() => {
    load();
    return () => { visit.current += 1; };
  }, [load]);

  const current = loaded?.storeId === storeId ? loaded : null;
  const shownStatus = status.storeId === storeId ? status : { type: "", message: "" };
  const saving = shownStatus.type === "saving";
  const layout = (current && draft) || current?.layout || cleanLayout(null);
  const canEdit = current?.canEdit === true && !saving;

  const change = (patch) => {
    if (!canEdit) return;
    setDraft({ ...layout, ...patch });
    if (shownStatus.type !== "conflict") setStatus({ storeId, type: "", message: "" });
  };

  const save = async () => {
    if (!canEdit) return;
    const thisVisit = visit.current;
    setStatus({ storeId, type: "saving", message: "Saving…" });
    try {
      const data = await saveInvoiceLayout(storeId, current.revision, layout);
      keepOldBrowserLayout();
      if (visit.current === thisVisit) {
        setDraft(null);
        setLoaded({ ...current, saved: true, revision: data.revision, layout: cleanLayout(data.layout) });
      }
      setStatus({ storeId, type: "saved", message: "Saved for this store" });
      return true;
    } catch (error) {
      const conflict = error.response?.status === 409;
      setStatus({
        storeId, type: conflict ? "conflict" : "error",
        message: conflict ? "Not saved. Someone else changed these settings." : reason(error, "Not saved. Please try again."),
      });
      return false;
    }
  };

  const reload = () => {
    setStatus({ storeId, type: "", message: "" });
    load();
  };

  return {
    layout, change, save, reload, canEdit, saving,
    loading: storeId != null && !current,
    error: current?.error || "",
    saved: current?.saved === true,
    readOnly: current != null && !current.error && !current.canEdit,
    changed: Boolean(current && draft),
    status: shownStatus,
  };
}
