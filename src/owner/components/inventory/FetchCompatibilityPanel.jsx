import { useCallback, useEffect, useRef, useState } from "react";
import { CircleAlert, CircleCheck, Loader2, RefreshCw, TriangleAlert } from "lucide-react";
import {
  getActiveCompatibilityRun,
  getCompatibilityRun,
  startCompatibilityFetch,
} from "../../../services/boodmoCompatibilityService";
import { TOOLBAR_BUTTON } from "./CurrentStockSection";

const POLL_MS = 3000;
// The backend stops a scrape after 5 minutes; stop following a little later.
const MAX_POLL_MS = 7 * 60 * 1000;

function errorMessage(error, fallback) {
  if (error?.response?.status === 403) return "You do not have permission to fetch compatibility in this store.";
  return error?.response?.data?.message || fallback;
}

function plural(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** What a finished run means, in words: { tone, text }. */
function outcomeOf(run) {
  const c = run.counts || {};
  const saved = `${plural(c.addedFitments || 0, "fitment")} added, ${plural(c.createdVariants || 0, "new vehicle")} created`;
  switch (run.status) {
    case "COMPLETED":
      return { tone: "success", text: `Compatibility fetched: ${saved}.` };
    case "COMPLETED_WITH_ISSUES":
      return {
        tone: "warning",
        text: `Compatibility fetched: ${saved}. ${plural(c.unresolvedRows || 0, "row")} could not be matched automatically and need manual review.`,
      };
    case "NO_DATA":
      return { tone: "warning", text: run.failureMessage || "Boodmo has no compatibility data for this part. No fitments were saved." };
    case "REJECTED":
    case "FAILED":
      return { tone: "error", text: run.failureMessage || "The compatibility fetch failed. No fitments were saved." };
    default:
      return { tone: "warning", text: `Fetch finished with status ${run.status}.` };
  }
}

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
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const timer = useRef(null);
  const onFinishedRef = useRef(onFinished);
  useEffect(() => { onFinishedRef.current = onFinished; }, [onFinished]);
  const follow = useRef(0); // changes whenever the product changes or the panel closes, so old polls stop

  const stopPolling = useCallback(() => {
    follow.current += 1;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const showRun = useCallback((run, alreadyRunning = false) => {
    if (run.active) {
      const waiting = run.status === "QUEUED" ? "Waiting to start" : "Fetching compatibility from Boodmo";
      setMessage({
        tone: "info",
        text: `${alreadyRunning ? "A fetch for this product was already running. " : ""}${waiting}… This can take a minute or two.`,
      });
    } else {
      setMessage(outcomeOf(run));
    }
  }, []);

  const pollRun = useCallback((runId, alreadyRunning = false) => {
    const token = follow.current;
    const startedAt = Date.now();
    setBusy(true);
    const tick = async () => {
      try {
        const run = await getCompatibilityRun(storeId, runId);
        if (token !== follow.current) return;
        showRun(run, alreadyRunning);
        if (!run.active) {
          setBusy(false);
          onFinishedRef.current?.(run);
          return;
        }
        if (Date.now() - startedAt > MAX_POLL_MS) {
          setBusy(false);
          setMessage({ tone: "warning", text: "The fetch is taking longer than expected. Check again in a few minutes." });
          return;
        }
      } catch (error) {
        if (token !== follow.current) return;
        // A failed status check does not stop the fetch on the server; try again.
        if (Date.now() - startedAt > MAX_POLL_MS) {
          setBusy(false);
          setMessage({ tone: "error", text: errorMessage(error, "Unable to check the fetch status.") });
          return;
        }
      }
      timer.current = setTimeout(tick, POLL_MS);
    };
    tick();
  }, [storeId, showRun]);

  // A reloaded page picks up a fetch that is still queued or running.
  useEffect(() => {
    stopPolling();
    setBusy(false);
    setMessage(null);
    if (!storeId || !productItemId) return undefined;
    const token = follow.current;
    getActiveCompatibilityRun(storeId, productItemId)
      .then((run) => {
        if (token === follow.current && run?.runId) pollRun(run.runId, true);
      })
      .catch(() => {}); // no active fetch to follow; the button still works
    return stopPolling;
  }, [storeId, productItemId, pollRun, stopPolling]);

  const start = async () => {
    if (busy || !storeId || !productItemId) return;
    stopPolling();
    setBusy(true);
    setMessage({ tone: "info", text: "Starting the compatibility fetch…" });
    try {
      const run = await startCompatibilityFetch(storeId, productItemId, hasFitments);
      if (run?.status === "EXISTING") {
        setBusy(false);
        setMessage({ tone: "success", text: `This product already has ${plural(run.fitments?.length || 0, "fitment")}.` });
        onFinishedRef.current?.(run);
        return;
      }
      showRun(run, run?.alreadyRunning === true);
      pollRun(run.runId, run?.alreadyRunning === true);
    } catch (error) {
      setBusy(false);
      setMessage({ tone: "error", text: errorMessage(error, "Unable to start the compatibility fetch.") });
    }
  };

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
