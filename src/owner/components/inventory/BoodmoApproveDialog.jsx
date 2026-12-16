import { useEffect, useMemo, useState } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import Button from "../../../components/ui/Button";
import Dialog from "../../../components/ui/Dialog";
import FormField from "../../../components/ui/FormField";
import { getAllMakes, getModelsByMake } from "../../../services/vehicleService";
import {
  approveReviewItem,
  getGenerationsByModel,
  getVariantById,
  getVariantsByGeneration,
  reviewErrorMessage,
} from "../../../services/boodmoReviewService";
import VehicleQuickAddDrawer from "../vehicles/VehicleQuickAddDrawer";
import { COMPARISON, compareVariant, preselectVariant, uniqueByName } from "./boodmoMatching";
import "../vehicles/styles/vehicle-management.css";

/** A value exactly as received, or "Not provided". Nothing is filled in. */
export function Value({ children }) {
  const empty = children === null || children === undefined || String(children).trim() === "";
  return empty ? <span className="italic text-slate-400">Not provided</span> : <span>{children}</span>;
}

export function Field({ label, children }) {
  return (
    <div className="min-w-0">
      <div className="text-xs font-semibold text-slate-500">{label}</div>
      <div className="break-words text-sm text-slate-800">{children}</div>
    </div>
  );
}

const isActive = (entry) => entry?.active !== false && entry?.isActive !== false;

/**
 * Loads a list for the selected parent; an empty list while nothing is selected. The third value is the parent whose
 * list has arrived, so a caller can tell "loaded and empty" from "not loaded yet".
 */
function useOptions(parentId, loader, onError) {
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadedFor, setLoadedFor] = useState(null);
  useEffect(() => {
    setOptions([]);
    setLoadedFor(null);
    if (!parentId) return undefined;
    let current = true;
    setLoading(true);
    loader(parentId)
      .then((list) => {
        if (!current) return;
        setOptions((list || []).filter(isActive));
        setLoadedFor(parentId);
      })
      .catch((e) => current && onError(reviewErrorMessage(e, "Unable to load the vehicle list.")))
      .finally(() => current && setLoading(false));
    return () => { current = false; };
    // loader and onError are module functions or state setters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parentId]);
  return [options, loading, loadedFor];
}

const loadMakes = () => getAllMakes();

const STATE_STYLES = {
  [COMPARISON.MATCH]: { label: "Same", className: "text-emerald-700" },
  [COMPARISON.DIFFERS]: { label: "Differs", className: "font-semibold text-amber-800" },
  [COMPARISON.UNCONFIRMED]: { label: "Not confirmed", className: "text-slate-500" },
};

/**
 * Approves one Boodmo row by linking it to an existing D2W variant. Make, model, generation and variant are preselected
 * only where the row names exactly one active entry (see boodmoMatching.js); the walk stops at the first level that is
 * missing, unknown or ambiguous, and the reviewer chooses from there. Nothing is approved until the reviewer presses
 * Approve. Quick Add can create a missing vehicle; the new variant is then selected, and still needs Approve.
 */
export default function BoodmoApproveDialog({ storeId, item, onClose, onApproved, onStale }) {
  const [makeId, setMakeId] = useState("");
  const [modelId, setModelId] = useState("");
  const [generationId, setGenerationId] = useState("");
  const [variantId, setVariantId] = useState("");
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [stale, setStale] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [makesReload, setMakesReload] = useState(0);
  // Automatic preselection: the level it looks at next ("make" … "variant"), "done", or "off" once the reviewer
  // chooses by hand. note: where and why it stopped.
  const [autoStep, setAutoStep] = useState("make");
  const [autoNote, setAutoNote] = useState(null); // { complete: boolean, text }

  const makesKey = `all-${makesReload}`;
  const [makes, makesLoading, makesFor] = useOptions(makesKey, loadMakes, setLoadError);
  const [models, modelsLoading, modelsFor] = useOptions(makeId, getModelsByMake, setLoadError);
  const [generations, generationsLoading, generationsFor] = useOptions(modelId, getGenerationsByModel, setLoadError);
  const [variants, variantsLoading, variantsFor] = useOptions(generationId, getVariantsByGeneration, setLoadError);
  const suggestion = item.suggestion;

  // One level per list that arrives. Every check is exact and unique; otherwise the walk stops and says why.
  useEffect(() => {
    const stop = (text) => { setAutoStep("done"); setAutoNote({ complete: false, text }); };
    if (autoStep === "make" && makesFor === makesKey) {
      const { match, reason } = uniqueByName(makes, suggestion?.make, (m) => m.makeName ?? m.name, "make");
      if (!match) return stop(`Nothing was preselected. ${reason}`);
      setMakeId(String(match.id));
      setAutoStep("model");
    } else if (autoStep === "model" && makeId && modelsFor === makeId) {
      const { match, reason } = uniqueByName(models, suggestion?.model, (m) => m.modelName ?? m.name, "model");
      if (!match) return stop(`Only the make was preselected. ${reason}`);
      setModelId(String(match.id));
      setAutoStep("generation");
    } else if (autoStep === "generation" && modelId && generationsFor === modelId) {
      const facelift = Boolean(suggestion?.facelift);
      const { match, reason } = uniqueByName(generations, suggestion?.generationName, (g) => g.generationName,
        facelift ? "facelift generation" : "generation", (g) => Boolean(g.facelift) === facelift);
      if (!match) return stop(`Make and model were preselected. ${reason}`);
      setGenerationId(String(match.id));
      setAutoStep("variant");
    } else if (autoStep === "variant" && generationId && variantsFor === generationId) {
      const { match, reason } = preselectVariant(suggestion, variants);
      if (!match) return stop(`Make, model and generation were preselected. ${reason}`);
      setVariantId(String(match.id));
      setAutoStep("done");
      setAutoNote({ complete: true, text: "Make, model, generation and variant were preselected because each is the only exact match. Check the comparison below before you approve." });
    }
    return undefined;
  }, [autoStep, suggestion, makesKey, makes, makesFor, makeId, models, modelsFor, modelId, generations, generationsFor,
    generationId, variants, variantsFor]);

  const variant = variants.find((v) => String(v.id) === String(variantId)) || null;
  const source = item.source || {};
  const comparison = useMemo(() => (variant ? compareVariant(suggestion, variant) : []), [suggestion, variant]);

  // Only values that Boodmo gave or the title states. Every other Quick Add field starts empty.
  const prefill = useMemo(() => {
    const s = item.suggestion || {};
    return {
      makeName: s.make,
      modelName: s.model,
      generationName: s.generationName,
      generationNumber: s.generationNumber,
      facelift: s.facelift,
      variantName: s.variantName,
      variantType: s.variantType,
      engineCapacity: s.engineCapacity,
      engineCode: s.engineCode,
      fuel: s.fuel,
      transmission: s.transmission,
      powerHp: s.powerHp,
      startYear: s.startYear,
      startMonth: s.startMonth,
      endYear: s.endYear,
      endMonth: s.endMonth,
    };
  }, [item]);

  const choose = (setter, ...children) => (event) => {
    setAutoStep("off");
    setter(event.target.value);
    children.forEach((clear) => clear(""));
    setSaveError("");
  };

  /** Selects a variant by id, with its make, model and generation. */
  const selectVariant = async (id) => {
    setQuickAddOpen(false);
    setAutoStep("off");
    setAutoNote(null);
    if (!id) {
      setLoadError("The vehicle was saved. Select it in the lists below.");
      setMakesReload((n) => n + 1);
      return;
    }
    try {
      const saved = await getVariantById(id);
      setMakesReload((n) => n + 1); // Quick Add may have created a make
      setMakeId(String(saved.makeId));
      setModelId(String(saved.modelId));
      setGenerationId(String(saved.generationId));
      setVariantId(String(saved.id));
      setLoadError("");
    } catch (e) {
      setLoadError(reviewErrorMessage(e, "The vehicle was saved, but it could not be loaded. Select it in the lists below."));
    }
  };

  const approve = async () => {
    if (!variant || saving || stale) return;
    setSaving(true);
    setSaveError("");
    try {
      onApproved(await approveReviewItem(storeId, item.id, variant.id, item.version));
    } catch (e) {
      const status = e?.response?.status;
      setSaveError(reviewErrorMessage(e, "Unable to approve this row."));
      if (status === 409 || status === 404) {
        setStale(true);
        onStale?.();
      }
      setSaving(false);
    }
  };

  return (
    <>
      <Dialog
        open={!quickAddOpen}
        wide
        title={`Approve Boodmo row ${item.rowNo}`}
        onClose={() => !saving && onClose()}
        footer={
          <>
            <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button variant="secondary" onClick={() => setQuickAddOpen(true)} disabled={saving || stale}>
              Add a new vehicle
            </Button>
            <Button onClick={approve} loading={saving} loadingText="Approving…" disabled={!variant || stale}>
              Approve
            </Button>
          </>
        }
      >
        <div className="rounded-lg border border-slate-200 p-3">
          <div className="text-xs font-semibold text-slate-500">Boodmo row</div>
          <div className="break-words font-mono text-sm font-semibold"><Value>{source.model}</Value></div>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="Make"><Value>{source.maker}</Value></Field>
            <Field label="Years"><Value>{source.year}</Value></Field>
            <Field label="Engine"><Value>{source.engine}</Value></Field>
            <Field label="Engine code"><Value>{source.engine_code}</Value></Field>
            <Field label="Fuel"><Value>{source.fuel}</Value></Field>
            <Field label="Horsepower"><Value>{source.power_hp}</Value></Field>
          </div>
        </div>

        <div>Choose the D2W vehicle this row describes. If it does not exist, add it first.</div>

        {autoNote && (
          <div
            className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${autoNote.complete ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}
            role="status"
          >
            {autoNote.complete ? <CircleCheck size={16} className="mt-0.5 shrink-0" /> : <CircleAlert size={16} className="mt-0.5 shrink-0" />}
            <span>{autoNote.text}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormField label="Make" as="select" value={makeId} disabled={saving || makesLoading}
            onChange={choose(setMakeId, setModelId, setGenerationId, setVariantId)}>
            <option value="">{makesLoading ? "Loading…" : "Select a make"}</option>
            {makes.map((m) => <option key={m.id} value={m.id}>{m.makeName ?? m.name}</option>)}
          </FormField>
          <FormField label="Model" as="select" value={modelId} disabled={saving || !makeId || modelsLoading}
            onChange={choose(setModelId, setGenerationId, setVariantId)}>
            <option value="">{modelsLoading ? "Loading…" : "Select a model"}</option>
            {models.map((m) => <option key={m.id} value={m.id}>{m.modelName ?? m.name}</option>)}
          </FormField>
          <FormField label="Generation" as="select" value={generationId} disabled={saving || !modelId || generationsLoading}
            onChange={choose(setGenerationId, setVariantId)}>
            <option value="">{generationsLoading ? "Loading…" : "Select a generation"}</option>
            {generations.map((g) => (
              <option key={g.id} value={g.id}>
                {g.generationName}{g.facelift ? " (facelift)" : ""}
                {g.generationStartYear || g.generationEndYear ? ` · ${g.generationStartYear || "?"}–${g.generationEndYear || "now"}` : ""}
              </option>
            ))}
          </FormField>
          <FormField label="Variant" as="select" value={variantId} disabled={saving || !generationId || variantsLoading}
            onChange={choose(setVariantId)}>
            <option value="">{variantsLoading ? "Loading…" : generationId && variants.length === 0 ? "No active variants" : "Select a variant"}</option>
            {variants.map((v) => <option key={v.id} value={v.id}>{v.variantFullName || v.variantName}</option>)}
          </FormField>
        </div>

        {variant && (
          <div className="rounded-lg border border-slate-200 p-3">
            <div className="text-xs font-semibold text-slate-500">Selected D2W variant (ID {variant.id})</div>
            <div className="break-words text-sm font-semibold"><Value>{variant.vehicleFullName || variant.variantFullName}</Value></div>
            <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Field label="Variant"><Value>{[variant.variantName, variant.variantType].filter(Boolean).join(" · ")}</Value></Field>
              <Field label="Years">
                <Value>{variant.variantStartYear || variant.variantEndYear ? `${variant.variantStartYear || "?"} – ${variant.variantEndYear || "now"}` : ""}</Value>
              </Field>
              <Field label="Fuel"><Value>{variant.fuelType}</Value></Field>
              <Field label="Transmission"><Value>{variant.transmission}</Value></Field>
              <Field label="Engine capacity"><Value>{variant.engineCapacity}</Value></Field>
              <Field label="Engine code"><Value>{variant.engineCode}</Value></Field>
              <Field label="Horsepower"><Value>{variant.enginePowerHp}</Value></Field>
              <Field label="Region"><Value>{variant.region}</Value></Field>
            </div>
            <ComparisonTable lines={comparison} />
          </div>
        )}

        {loadError && <div className="text-sm text-amber-800" role="status">{loadError}</div>}
        {saveError && <div className="text-sm text-red-700" role="alert">{saveError}</div>}
      </Dialog>

      <VehicleQuickAddDrawer
        open={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        onSaved={selectVariant}
        onUseExistingVariant={selectVariant}
        initialValues={prefill}
      />
    </>
  );
}

/** The parsed Boodmo values next to the selected variant's. Nothing is changed on either side. */
function ComparisonTable({ lines }) {
  if (!lines.length) return null;
  const differences = lines.filter((line) => line.state === COMPARISON.DIFFERS).length;
  return (
    <div className="mt-3">
      <div className="text-xs font-semibold text-slate-500">
        Boodmo row compared with this variant
        {differences > 0 ? ` · ${differences} difference${differences === 1 ? "" : "s"}` : ""}
      </div>
      <table className="mt-1 w-full border-collapse text-sm">
        <thead>
          <tr className="text-left text-xs text-slate-500">
            <th className="py-1 pr-3 font-semibold">Value</th>
            <th className="py-1 pr-3 font-semibold">Read from Boodmo</th>
            <th className="py-1 pr-3 font-semibold">D2W variant</th>
            <th className="py-1 font-semibold">Result</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => {
            const style = STATE_STYLES[line.state];
            return (
              <tr key={line.key} className={`border-t border-slate-100 ${line.state === COMPARISON.DIFFERS ? "bg-amber-50" : ""}`}>
                <td className="py-1 pr-3 text-slate-600">{line.label}</td>
                <td className="py-1 pr-3"><Value>{line.boodmo}</Value></td>
                <td className="py-1 pr-3"><Value>{line.d2w}</Value></td>
                <td className={`py-1 ${style.className}`}>{style.label}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="mt-1 text-xs text-slate-500">
        Differences are shown only. Approving links the row to this variant and changes none of its data.
      </div>
    </div>
  );
}
