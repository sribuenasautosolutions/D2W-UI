/*
 * Recovery for failed lazy-chunk loads. An open tab that requests file names replaced by a newer
 * deploy (or loses the connection mid-load) gets a rejected dynamic import; one reload fetches the
 * current index.html and chunk names. A short-lived sessionStorage marker prevents reload loops.
 */
const RELOAD_MARKER = "d2w:chunk-reload-at";
const RELOAD_WINDOW_MS = 30000;

export const isChunkLoadError = (error) =>
    /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|ChunkLoadError|Unable to preload CSS/i.test(
        String(error?.message || error || "")
    );

/**
 * Reloads the page at most once per RELOAD_WINDOW_MS. Returns false when it did not reload.
 * The marker must be written before reloading: when storage is unavailable the attempt cannot be
 * recorded, so it does not reload at all (the error screen offers a manual Reload instead),
 * otherwise a permanently failing chunk would reload forever.
 */
export function reloadOnceForStaleChunks() {
    try {
        const last = Number(sessionStorage.getItem(RELOAD_MARKER) || 0);
        if (Date.now() - last < RELOAD_WINDOW_MS) {
            return false;
        }
        sessionStorage.setItem(RELOAD_MARKER, String(Date.now()));
    } catch {
        return false;
    }
    window.location.reload();
    return true;
}
