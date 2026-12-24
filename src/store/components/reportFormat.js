export const rupees = (amount) => `₹${Number(amount ?? 0).toLocaleString("en-IN")}`;

export { formatDate as reportDate } from "../../utils/formatDate";

/** Stock words and colour, from what the server sends or from the quantity. */
export function stockState(status, quantity) {
    if (quantity === 0 || status === "OUT_OF_STOCK") return ["Out of stock", "amber"];
    if (status === "LOW_STOCK" || status === "Low Stock") return ["Low stock", "amber"];
    return ["In stock", "green"];
}
