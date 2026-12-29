// Company details at the top of the sales invoice: which ones show. Saved per store in the backend.
// The backend sends the same defaults (InvoiceCompanyDetailsDTO).
export const COMPANY_DETAILS = [
  { field: "showName", label: "Store / Company Name" },
  { field: "showAddress", label: "Address" },
  { field: "showPhone", label: "Phone Number" },
  { field: "showEmail", label: "Email" },
  { field: "showGstin", label: "GSTIN" },
  { field: "showState", label: "State" },
  { field: "showPincode", label: "Pincode" },
];

export const DEFAULT_COMPANY_DETAILS = {
  showName: true,
  showAddress: true,
  showPhone: true,
  showEmail: true,
  showGstin: true,
  showState: true,
  showPincode: false, // invoices never printed it before this setting
};

/** All seven choices. A missing or damaged value counts as the default. */
export const readCompanyDetails = (saved) =>
  Object.fromEntries(COMPANY_DETAILS.map(({ field }) =>
    [field, typeof saved?.[field] === "boolean" ? saved[field] : DEFAULT_COMPANY_DETAILS[field]]));

const joined = (parts) => parts.filter(Boolean).join("  |  ");

/** The store block of an invoice. `invoice` has the store* fields of GET /orders/{id}; `saved` is the store's choice. */
export function invoiceStoreBlock(invoice, saved) {
  const show = readCompanyDetails(saved);
  return {
    name: invoice.storeName || "-",
    hideName: !show.showName,
    lines: [
      show.showAddress && invoice.storeAddress,
      joined([
        show.showPhone && invoice.storePhone && `Phone: ${invoice.storePhone}`,
        show.showEmail && invoice.storeEmail && `Email: ${invoice.storeEmail}`,
      ]),
      show.showGstin && `GSTIN: ${invoice.storeGstno || "-"}`,
      joined([
        show.showState && invoice.storeState && `State: ${invoice.storeState}`,
        show.showPincode && invoice.storePincode && `Pincode: ${invoice.storePincode}`,
      ]),
    ].filter(Boolean),
  };
}
