/* A vendor's phone can be a mobile or a landline, with or without the area code. VendorRequestDTO on the server has the same rule. */

export const VENDOR_PHONE_MAX = 15;
export const VENDOR_PHONE_ERROR = "Enter a phone number with 6 to 15 digits";

export const cleanVendorPhone = (value) => value.replace(/\D/g, "").slice(0, VENDOR_PHONE_MAX);
export const isValidVendorPhone = (phone) => /^\d{6,15}$/.test(phone);
