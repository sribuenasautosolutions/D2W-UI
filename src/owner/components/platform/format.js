const numberFormat = new Intl.NumberFormat("en-IN");

/** One number format across the dashboard (Indian digit grouping, no decimals). */
export const formatCount = (value) => numberFormat.format(Number(value) || 0);
