/* Pieces of store management used by both the Stores page and the organization drawer. */

export const STORE_FORM_CSS = `
                .create-role-btn {
                    min-width: 9.5em;
                    padding: 0 1.4em;
                    height: 2.9em;
                    border-radius: 30em;
                    font-size: 13.5px;
                    font-family: inherit;
                    border: none !important;
                    outline: none !important;
                    background: linear-gradient(to right, #002d74 0%, #2563eb 100%) !important;
                    color: #ffffff !important;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    gap: 7px;
                    font-weight: 600;
                    cursor: pointer;
                    box-shadow: 0 4px 14px -1px rgba(37, 99, 235, 0.4), 0 2px 6px -1px rgba(0, 45, 116, 0.2) !important;
                    transition: all 0.25s ease !important;
                    white-space: nowrap;
                }

                .create-role-btn:hover {
                    background: linear-gradient(to right, #001f52 0%, #1d4ed8 100%) !important;
                    box-shadow: 0 6px 20px -2px rgba(37, 99, 235, 0.5), 0 3px 8px -1px rgba(0, 45, 116, 0.3) !important;
                    transform: translateY(-1px);
                    color: #ffffff !important;
                }

                .create-role-btn:active {
                    transform: translateY(0);
                    box-shadow: 0 2px 8px -1px rgba(37, 99, 235, 0.3) !important;
                }

                .create-role-btn-secondary {
                    min-width: 7.5em;
                    padding: 0 1.25em;
                    height: 3em;
                    border-radius: 30em;
                    font-size: 14px;
                    font-family: inherit;
                    border: none !important;
                    outline: none !important;
                    background: #f1f5f9;
                    color: #475569;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    gap: 6px;
                    font-weight: 600;
                    cursor: pointer;
                    box-shadow: 4px 4px 10px #e2e8f0, -4px -4px 10px #ffffff;
                    transition: all 0.3s ease;
                    white-space: nowrap;
                }

                .create-role-btn-secondary:hover {
                    background: #e2e8f0;
                    color: #1e293b;
                }

                /* INPUT STYLING: SOFT LIGHT BORDER (NO HARSH BLACK BORDER), CLEAN FOCUS */
                .store-input {
                    border: 1px solid #e2e8f0 !important;
                    background-color: #ffffff !important;
                    outline: none !important;
                    outline-offset: 0 !important;
                    box-shadow: none !important;
                    transition: border-color 0.15s ease, box-shadow 0.15s ease !important;
                }

                .store-input:hover {
                    border-color: #cbd5e1 !important;
                }

                .store-input:focus,
                .store-input:focus-visible {
                    outline: none !important;
                    outline-offset: 0 !important;
                    box-shadow: 0 0 0 2px rgba(147, 197, 253, 0.25) !important;
                    border-color: #93c5fd !important;
                }

                .store-input.border-rose-500,
                .store-input[class*="border-rose-500"] {
                    border-color: #f43f5e !important;
                }

                /* DRAWER CLOSE CROSS MARK: RED HOVER HIGHLIGHT */
                .drawer-close-btn {
                    width: 32px !important;
                    height: 32px !important;
                    border-radius: 8px !important;
                    border: none !important;
                    outline: none !important;
                    background: #f1f5f9 !important;
                    color: #64748b !important;
                    display: flex !important;
                    align-items: center !important;
                    justify-content: center !important;
                    cursor: pointer !important;
                    transition: all 0.2s ease !important;
                }

                .drawer-close-btn:hover {
                    background: #ffe4e6 !important;
                    color: #e11d48 !important;
                }

`;

export const deleteStoreQuestion = (store) => ({
    title: "Delete store permanently",
    message: `Permanently delete ${store.storeName} (${store.storeCode}) and all data owned by this store? This includes invoices, payments, inventory and transactions, local products, customers, users, suppliers, purchasing, leads, requests, and store communications. This cannot be undone.`,
    confirmLabel: "Delete store",
    danger: true,
    requireText: store.storeName,
});
