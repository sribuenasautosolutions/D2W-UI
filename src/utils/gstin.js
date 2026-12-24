const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export const GSTIN_ERROR = "This GST number is not valid. Check it on the GST certificate";

/** Same rule as com.util.ValidGstin: state code, PAN, entity code, Z and a matching check digit. */
export function isValidGstin(value) {
    const gstin = String(value || "").trim().toUpperCase();
    if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) return false;
    let sum = 0;
    for (let i = 0; i < 14; i += 1) {
        const product = DIGITS.indexOf(gstin[i]) * (i % 2 ? 2 : 1);
        sum += Math.floor(product / 36) + (product % 36);
    }
    return gstin[14] === DIGITS[(36 - (sum % 36)) % 36];
}
