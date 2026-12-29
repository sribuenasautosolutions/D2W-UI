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

/** GST state codes: the first two digits of a GSTIN. */
export const GST_STATES = {
    "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand",
    "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", 10: "Bihar", 11: "Sikkim",
    12: "Arunachal Pradesh", 13: "Nagaland", 14: "Manipur", 15: "Mizoram", 16: "Tripura", 17: "Meghalaya", 18: "Assam",
    19: "West Bengal", 20: "Jharkhand", 21: "Odisha", 22: "Chhattisgarh", 23: "Madhya Pradesh", 24: "Gujarat",
    26: "Dadra and Nagar Haveli and Daman and Diu", 27: "Maharashtra", 29: "Karnataka", 30: "Goa", 31: "Lakshadweep",
    32: "Kerala", 33: "Tamil Nadu", 34: "Puducherry", 35: "Andaman and Nicobar Islands", 36: "Telangana",
    37: "Andhra Pradesh", 38: "Ladakh",
};

export const STATE_NAMES = Object.values(GST_STATES).sort();
