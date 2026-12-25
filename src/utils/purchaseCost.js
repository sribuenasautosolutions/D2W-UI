/* A purchase price left blank is stored as zero, so zero means the cost is not known, never "free". */
export const hasCost = (value) => Number(value) > 0;

/** The cost written with the screen's own money format, or "Unknown". */
export const costText = (value, money) => (hasCost(value) ? money(value) : "Unknown");
