/* Same rule and wording as the server (WholeNumberDeserializer): stock is counted in whole units only. */
export const WHOLE_QUANTITY_MESSAGE = "Quantity must be a whole number. Decimals such as 1.5 are not allowed";

/** Message for a quantity that cannot be saved, or "" when it is fine. */
export function wholeQuantityError(value, minimum) {
  const text = String(value ?? "").trim();
  if (!text) return "Enter the quantity as a whole number";
  const quantity = Number(text);
  if (!Number.isInteger(quantity)) return WHOLE_QUANTITY_MESSAGE;
  if (quantity < minimum) return minimum > 0 ? "Quantity must be greater than zero" : "Quantity must be zero or greater";
  return "";
}

/** Message for the first sale line with a decimal quantity, or "". Blank lines are checked elsewhere. */
export function saleQuantityError(items) {
  const line = items.find((item) => String(item.quantity ?? "").trim() !== "" && !Number.isInteger(Number(item.quantity)));
  return line ? `${line.partNumber || line.itemName || "Item"}: ${WHOLE_QUANTITY_MESSAGE}` : "";
}
