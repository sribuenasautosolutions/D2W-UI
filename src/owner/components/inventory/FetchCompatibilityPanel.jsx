import { CircleAlert, CircleCheck, Loader2, RefreshCw, TriangleAlert } from "lucide-react";
import { useCompatibilityFetch } from "./useCompatibilityFetch";
import { TOOLBAR_BUTTON } from "./CurrentStockSection";

const TONES = {
  info: { className: "border-sky-200 bg-sky-50 text-sky-800", Icon: Loader2, spin: true },
  success: { className: "border-emerald-200 bg-emerald-50 text-emerald-800", Icon: CircleCheck },
  warning: { className: "border-amber-200 bg-amber-50 text-amber-800", Icon: TriangleAlert },
  error: { className: "border-red-200 bg-red-50 text-red-700", Icon: CircleAlert },
};

/**
 * Fetch Compatibility for one global product of the store. The backend fetches Boodmo, matches the vehicles and saves
 * the fitments; this only starts the fetch, follows it, and calls onFinished so the fitment list is loaded again.
 */
export default function FetchCompatibilityPanel({ storeId, productItemId, hasFitments, onFinished }) {
  const { busy, message, start } = useCompatibilityFetch({ storeId, productItemId, hasFitments, onFinished });

  const tone = message ? TONES[message.tone] : null;

  return (
    <div className="mb-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="m-0 text-xs text-slate-500">
          {hasFitments
            ? "Fetch again to add vehicles that Boodmo lists but this product does not have yet. Existing fitments are kept."
            : "Find the vehicles this part fits on Boodmo. Matching vehicles are saved automatically."}
        </p>
        <button type="button" className={TOOLBAR_BUTTON} onClick={start} disabled={busy} aria-busy={busy}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
          {busy ? "Fetching…" : hasFitments ? "Fetch again" : "Fetch compatibility"}
        </button>
      </div>
      {message && (
        <div className={`flex items-start gap-2 rounded-lg border px-4 py-3 text-sm ${tone.className}`} role="status">
          <tone.Icon size={17} className={`mt-0.5 shrink-0 ${tone.spin ? "animate-spin" : ""}`} />
          <span>{message.text}</span>
        </div>
      )}
    </div>
  );
}
