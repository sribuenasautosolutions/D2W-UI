/** The one status shown for a vendor bill, in the list, the bill and its print. */
export function displayBillStatus(bill) {
  return bill?.status === "DRAFT" ? "DRAFT" : (bill?.paymentStatus || "UNPAID");
}

export function billStatusTone(status) {
  const s = String(status || "").toUpperCase();
  if (s.includes("UNPAID") || s.includes("DUE") || s.includes("CANCEL")) return "danger";
  if (s.includes("DRAFT") || s.includes("PARTIAL") || s.includes("PENDING")) return "warn";
  if (s.includes("PAID") || s.includes("COMPLETE")) return "ok";
  return "neutral";
}
