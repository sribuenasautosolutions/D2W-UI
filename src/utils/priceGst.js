/**
 * What a displayed selling price says about GST. Selling prices are saved before GST; a price equal
 * to the MRP already includes it (same rule as MrpLimit on the server).
 */
export function priceGstNote({ sellingPrice, mrp, gstPercentage } = {}) {
  if (Number(mrp) > 0 && Number(sellingPrice) === Number(mrp)) return "incl. GST";
  return gstPercentage != null && gstPercentage !== "" && Number(gstPercentage) > 0 ? `+ ${Number(gstPercentage)}% GST` : "+ GST";
}
