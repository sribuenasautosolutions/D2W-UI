import { useCallback, useEffect, useRef, useState } from "react";
import {
  CATALOGUE,
  getActiveCompatibilityRun,
  getCompatibilityRun,
  startCompatibilityFetch,
} from "../../../services/boodmoCompatibilityService";

const POLL_MS = 3000;
// The backend stops a scrape after 5 minutes; stop following a little later.
const MAX_POLL_MS = 7 * 60 * 1000;

function errorMessage(error, fallback, storeId) {
  if (error?.response?.status === 403)
    return `You do not have permission to fetch compatibility${storeId === CATALOGUE ? "" : " in this store"}.`;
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

/**
 * Starts a Boodmo compatibility fetch for one global product of a store and follows it until it ends. The backend saves
 * the fitments itself. message is { tone, text }. onFinished(run) is called when a run has ended, so the fitments can be
 * loaded again. storeId can be CATALOGUE; onEnded(message, run) is called exactly once for every end, also for a fetch that could not start.
 */
export function useCompatibilityFetch({ storeId, productItemId, hasFitments, onFinished, onEnded }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const timer = useRef(null);
  const onFinishedRef = useRef(onFinished);
  useEffect(() => { onFinishedRef.current = onFinished; }, [onFinished]);
  const onEndedRef = useRef(onEnded);
  useEffect(() => { onEndedRef.current = onEnded; }, [onEnded]);
  const follow = useRef(0); // changes whenever the product changes or the panel closes, so old polls stop

  const stopPolling = useCallback(() => {
    follow.current += 1;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  // The fetch is over for this page: the last message, and the run when there is one.
  const end = useCallback((lastMessage, run = null) => {
    setBusy(false);
    setMessage(lastMessage);
    onEndedRef.current?.(lastMessage, run);
  }, []);

  const showRun = useCallback((run, alreadyRunning = false) => {
    const waiting = run.status === "QUEUED" ? "Waiting to start" : "Fetching compatibility from Boodmo";
    setMessage({
      tone: "info",
      text: `${alreadyRunning ? "A fetch for this product was already running. " : ""}${waiting}… This can take a minute or two.`,
    });
  }, []);

  const pollRun = useCallback((runId, alreadyRunning = false) => {
    const token = follow.current;
    const startedAt = Date.now();
    setBusy(true);
    const tick = async () => {
      try {
        const run = await getCompatibilityRun(storeId, runId);
        if (token !== follow.current) return;
        if (!run.active) {
          end(outcomeOf(run), run);
          onFinishedRef.current?.(run);
          return;
        }
        showRun(run, alreadyRunning);
        if (Date.now() - startedAt > MAX_POLL_MS) {
          end({ tone: "warning", text: "The fetch is taking longer than expected. Check again in a few minutes." });
          return;
        }
      } catch (error) {
        if (token !== follow.current) return;
        // A failed status check does not stop the fetch on the server; try again.
        if (Date.now() - startedAt > MAX_POLL_MS) {
          end({ tone: "error", text: errorMessage(error, "Unable to check the fetch status.", storeId) });
          return;
        }
      }
      timer.current = setTimeout(tick, POLL_MS);
    };
    tick();
  }, [storeId, showRun, end]);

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
        end({ tone: "success", text: `This product already has ${plural(run.fitments?.length || 0, "fitment")}.` }, run);
        onFinishedRef.current?.(run);
        return;
      }
      if (run.active) showRun(run, run.alreadyRunning === true);
      pollRun(run.runId, run?.alreadyRunning === true);
    } catch (error) {
      end({ tone: "error", text: errorMessage(error, "Unable to start the compatibility fetch.", storeId) });
    }
  };

  return { busy, message, start };
}
