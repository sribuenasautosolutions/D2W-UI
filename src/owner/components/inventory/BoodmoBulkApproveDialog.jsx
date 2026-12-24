import { useEffect, useState } from "react";
import Button from "../../../components/ui/Button";
import Dialog from "../../../components/ui/Dialog";
import FormField from "../../../components/ui/FormField";
import { count } from "../../../utils/count";
import { getAllMakes, getModelsByMake } from "../../../services/vehicleService";
import {
  approveReviewItem,
  getGenerationsByModel,
  getVariantsByGeneration,
  reviewErrorMessage,
} from "../../../services/boodmoReviewService";
import { differencesOf, findCandidates, findExactVariant } from "./boodmoMatching";

const vehicleName = (variant) => variant.vehicleFullName || variant.variantFullName || variant.variantName;

/** One request per list, however many rows need it. */
function cachedLoaders() {
  const cache = new Map();
  const once = (name, load) => (id) => {
    const key = `${name}:${id ?? ""}`;
    if (!cache.has(key)) cache.set(key, load(id));
    return cache.get(key);
  };
  return {
    makes: once("makes", () => getAllMakes()),
    models: once("models", getModelsByMake),
    generations: once("generations", getGenerationsByModel),
    variants: once("variants", getVariantsByGeneration),
  };
}

/**
 * Approves several Boodmo rows at once. A row that names exactly one existing vehicle has it filled in, by the same rules
 * as the single approval. For any other row the reviewer chooses the vehicle, sees what differs, and ticks it. A row with
 * any difference starts unticked, so a person decides on it.
 */
export default function BoodmoBulkApproveDialog({ storeId, items, onClose, onDone }) {
  // [{ item, variant, differences, candidates }]; candidates only when the reviewer has to choose the vehicle.
  const [rows, setRows] = useState(null);
  const [unmatched, setUnmatched] = useState([]); // [{ item, reason }]: the make or model is not in our list
  const [ticked, setTicked] = useState(() => new Set());
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null); // { approved, failures }

  useEffect(() => {
    let current = true;
    const loaders = cachedLoaders();
    Promise.all(items.map(async (item) => {
      const { match } = await findExactVariant(item.suggestion, loaders);
      if (match) return { item, variant: match, differences: differencesOf(item.suggestion, match) };
      return { item, variant: null, differences: [], ...(await findCandidates(item.suggestion, loaders)) };
    }))
      .then((all) => {
        if (!current) return;
        const exact = all.filter((row) => row.variant);
        setRows([...exact, ...all.filter((row) => row.candidates)]);
        setUnmatched(all.filter((row) => !row.variant && !row.candidates));
        setTicked(new Set(exact.filter((row) => row.differences.length === 0).map((row) => row.item.id)));
      })
      .catch((e) => current && setLoadError(reviewErrorMessage(e, "Unable to load the vehicle list.")));
    return () => { current = false; };
  }, [items]);

  const toggle = (id) => setTicked((before) => {
    const next = new Set(before);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  // A new choice is always unticked: the reviewer confirms it after seeing the differences.
  const choose = (id, variantId) => {
    setRows((before) => before.map((row) => {
      if (row.item.id !== id) return row;
      const picked = row.candidates.find((entry) => String(entry.variant.id) === variantId);
      return { ...row, variant: picked?.variant ?? null, differences: picked?.differences ?? [] };
    }));
    setTicked((before) => { const next = new Set(before); next.delete(id); return next; });
  };

  const close = () => {
    if (saving) return;
    if (result) onDone(result.approved);
    else onClose();
  };

  const approve = async () => {
    const chosen = rows.filter((row) => row.variant && ticked.has(row.item.id));
    if (saving || chosen.length === 0) return;
    setSaving(true);
    const failures = [];
    let approved = 0;
    // One at a time, so one refused row does not stop the others.
    for (const { item, variant } of chosen) {
      try {
        await approveReviewItem(storeId, item.id, variant.id, item.version);
        approved += 1;
      } catch (e) {
        failures.push({ item, message: reviewErrorMessage(e, "Unable to approve this row.") });
      }
    }
    if (failures.length === 0) {
      onDone(approved);
      return;
    }
    setResult({ approved, failures });
    setSaving(false);
  };

  const exactCount = rows ? rows.filter((row) => !row.candidates).length : 0;

  return (
    <Dialog
      wide
      title="Approve several matches"
      onClose={close}
      footer={result ? (
        <Button onClick={close}>Close</Button>
      ) : (
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={approve} loading={saving} loadingText="Approving…" disabled={ticked.size === 0}>
            {`Approve ${ticked.size}`}
          </Button>
        </>
      )}
    >
      {loadError && <div className="text-sm text-red-700" role="alert">{loadError}</div>}
      {!rows && !loadError && <div>Looking for matching vehicles…</div>}

      {result && (
        <>
          <div>{result.approved} approved, {result.failures.length} not approved.</div>
          <ul className="m-0 list-disc pl-5 text-sm">
            {result.failures.map(({ item, message }) => <li key={item.id}>{item.source?.model}: {message}</li>)}
          </ul>
        </>
      )}

      {rows && !result && (
        <>
          <div>
            {exactCount} of {items.length} rows on this page name exactly one vehicle in your list.
            {rows.length > exactCount && " For the others, choose the vehicle, check the differences, then tick the row."}
          </div>
          {rows.map(({ item, variant, differences, candidates }) => (
            <div key={item.id} className="flex items-start gap-3 rounded-lg border border-slate-200 p-3">
              <input type="checkbox" className="mt-1" aria-label={`Approve ${item.source?.model || "this row"}`} checked={ticked.has(item.id)}
                disabled={saving || !variant} onChange={() => toggle(item.id)} />
              <div className="min-w-0 flex-1 text-sm">
                <span className="block break-words text-xs text-slate-500">{item.partNumber} · {item.itemName}</span>
                <span className="block break-words font-semibold text-slate-900">{item.source?.model}</span>
                {candidates ? (
                  <FormField label="Vehicle" as="select" value={variant ? String(variant.id) : ""} disabled={saving}
                    onChange={(event) => choose(item.id, event.target.value)}>
                    <option value="">Not exact. Choose the vehicle</option>
                    {candidates.map((entry) => (
                      <option key={entry.variant.id} value={String(entry.variant.id)}>
                        {vehicleName(entry.variant)} ({count(entry.differences.length, "difference")})
                      </option>
                    ))}
                  </FormField>
                ) : (
                  <span className="block break-words text-slate-700">Vehicle: {vehicleName(variant)}</span>
                )}
                {differences.map((line) => (
                  <span key={line.key} className="block text-amber-800">
                    {line.label} differs: Boodmo {line.boodmo || "not provided"}, ours {line.d2w || "not provided"}
                  </span>
                ))}
              </div>
            </div>
          ))}
          {unmatched.length > 0 && (
            <div className="text-sm">
              Open these one by one:
              <ul className="m-0 list-disc pl-5">
                {unmatched.map(({ item, reason }) => <li key={item.id} className="break-words">{item.source?.model}: {reason}</li>)}
              </ul>
            </div>
          )}
          {rows.some((row) => row.differences.length > 0) && (
            <div className="text-xs text-slate-500">Rows with a difference are not ticked. Tick them only if the vehicle is right.</div>
          )}
        </>
      )}
    </Dialog>
  );
}
