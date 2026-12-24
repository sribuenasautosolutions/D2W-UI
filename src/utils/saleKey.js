/**
 * One key per bill, sent as Idempotency-Key. If the reply to a save is lost, saving again with the same
 * key returns the first sale instead of creating a second one.
 */
export const newSaleKey = () => {
  // crypto.randomUUID exists only on https and localhost; getRandomValues works everywhere.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
};

/* Keys of POS carts already sold, newest first, shared by all tabs of this browser. */
const DONE = "cartSalesDone";
const doneKeys = () => {
  try {
    const keys = JSON.parse(localStorage.getItem(DONE) || "[]");
    return Array.isArray(keys) ? keys : [];
  } catch {
    return [];
  }
};
export const isSaleDone = (saleKey) => Boolean(saleKey) && doneKeys().includes(saleKey);
export const markSaleDone = (saleKey) => {
  if (saleKey && !isSaleDone(saleKey)) localStorage.setItem(DONE, JSON.stringify([saleKey, ...doneKeys()].slice(0, 50)));
};

/** Header config for a sale request; empty without a key. */
export const saleKeyConfig = (saleKey) =>
  saleKey ? { headers: { "Idempotency-Key": saleKey } } : undefined;

/** Message to show when the server refuses a key it already used for another bill; otherwise null. */
export const saleKeyErrorMessage = (error) =>
  String(error?.response?.data?.message || "").includes("Idempotency-Key")
    ? "This sale may already be saved. Check the sales list before saving again."
    : null;
