const hasStockRecord = (item) => /^\d+$/.test(String(item.inventoryId ?? ""));

const itemLabel = (item) => item.partNumber || item.itemName || "Item";

/**
 * Items that stop a proforma from becoming a sale, each with what to do about it.
 * formItems: rows now on the sale form. proformaItems: rows of the saved proforma.
 * The server checks stock again when the sale is saved.
 */
export function conversionProblems(formItems, proformaItems) {
  const rows = new Map(
    (formItems || []).filter((item) => item.proformaItemId != null).map((item) => [String(item.proformaItemId), item]),
  );

  return (proformaItems || []).flatMap((saved) => {
    const id = String(saved.proformaItemId);
    const row = rows.get(id);
    const problem = (message) => [{ id, label: itemLabel(row || saved), message }];

    if (!row)
      return problem("Removed from this sale. Every proforma item must be in the sale. Edit the proforma to remove it there, then convert again.");

    if (!hasStockRecord(row))
      return saved.productId || saved.localProductId
        ? problem("No stock record in this store. Add stock for this part in Inventory, then open Convert to Sale again.")
        : problem("Typed item with no stock record. Search its part number in the row and pick the stock part. If it is not listed, add it to Inventory first.");

    // The sale would replace a price of 0 with the stock price.
    if (!(Number(saved.sellingPrice) > 0))
      return problem("The quoted unit price must be more than ₹0. Edit the proforma and correct the price, then convert again.");
    if (!(Number(row.sellingPrice) > 0)) return problem("Enter a unit price above ₹0.");

    const needed = Number(saved.quantity || 0);
    const available = row.availableQuantity == null ? needed : Number(row.availableQuantity);
    if (available < needed)
      return problem(`Only ${available} in stock, ${needed} needed. Add stock, or reduce the quantity in the proforma, then open Convert to Sale again.`);

    return [];
  });
}
