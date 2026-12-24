/*
 * Same rule and wording as the server (MrpLimit.checkStockPrice): the selling price is saved before
 * GST and MRP includes GST. A price equal to the MRP is allowed: sales take GST out of it.
 */
export function stockPriceError(sellingPrice, gstPercentage, mrp) {
  const price = Number(sellingPrice);
  const limit = Number(mrp);
  const gst = Number(gstPercentage || 0);
  if (!(price > 0) || !(limit > 0) || price === limit) return "";
  const round = (value) => Math.round((value + 1e-9) * 100) / 100;
  const withGst = round(price * (1 + gst / 100));
  return withGst > round(limit + 0.01)
    ? `Selling price ₹${withGst.toFixed(2)} including ${gst}% GST cannot be more than the MRP ₹${limit.toFixed(2)}`
    : "";
}
