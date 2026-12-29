// Each cart item is one displayed row. Batch allocation remains a stock concern.
const isRealInventoryItem = (item) =>
    Boolean(item?.inventoryId) &&
    !String(item.inventoryId).startsWith("row-") &&
    !String(item.inventoryId).startsWith("item-");

const hasPositiveQtyAndPrice = (item) =>
    Number(item?.quantity) > 0 && Number(item?.sellingPrice) > 0;

/** A row sent to the proforma calculation. Saved and typed rows have no stock record. */
export const isProformaLine = (item) =>
    Boolean(item?.partNumber?.trim() || item?.itemName?.trim() ||
        Number(item?.sellingPrice) > 0 || Number(item?.mrp) > 0) &&
    Number(item?.quantity) > 0;

export function saleCalculationRows(items, calculation, isInvoiceEdit = false, isProforma = false) {
    const lines = calculation?.items || [];
    const used = new Set();

    const isSent = isProforma ? isProformaLine : isRealInventoryItem;

    // Matches the exact filtering used by buildCalculationRequest / buildAmendmentRequest /
    // buildProformaCalculationRequest
    // in NewSalePage.jsx so requestIdx always equals the backend's requestLineIndex.
    const requestIndices = items
        .map((it, idx) => ({ it, idx }))
        .filter(({ it }) => isSent(it) && (!isInvoiceEdit || hasPositiveQtyAndPrice(it)))
        .map(({ idx }) => idx);

    return items.map((item, itemIndex) => {
        if (!isSent(item) || !hasPositiveQtyAndPrice(item)) {
            return { item, itemIndex, line: null };
        }
        const allocations = [];
        let quantity = 0;
        const requestIdx = requestIndices.indexOf(itemIndex);
        for (let index = 0; index < lines.length; index++) {
            const line = lines[index];
            if (used.has(index)) continue;
            const matches = isInvoiceEdit
                ? (requestIdx !== -1 && index === requestIdx)
                : line.requestLineIndex != null
                    ? (requestIdx !== -1 && line.requestLineIndex === requestIdx)
                    : (!isProforma && line.inventoryId != null && !String(item.inventoryId).startsWith("manual-"))
                        ? String(line.inventoryId) === String(item.inventoryId)
                            && (item.batchId == null || String(line.batchId) === String(item.batchId))
                        : (requestIdx !== -1 && index === requestIdx);
            if (!matches) continue;
            used.add(index);
            allocations.push(line);
            quantity += Number(line.quantity);
            if (isInvoiceEdit || quantity >= Number(item.quantity)) break;
        }
        if (!allocations.length) return { item, itemIndex, line: null };
        const sum = field => Math.round(allocations.reduce((total, row) => total + Number(row[field] || 0), 0) * 100) / 100;
        const prices = field => allocations.map(row => Number(row[field] ?? item[field] ?? 0));
        return { item, itemIndex, line: {
            ...allocations[0], quantity,
            taxableAmount: sum('taxableAmount'), gstAmount: sum('gstAmount'), lineTotal: sum('lineTotal'),
            mrp: Math.min(...prices('mrp')), maxMrp: Math.max(...prices('mrp')),
            sellingPrice: Math.min(...prices('sellingPrice')), maxSellingPrice: Math.max(...prices('sellingPrice')),
            totalMrp: allocations.reduce((total, row) => total + Number(row.mrp ?? item.mrp ?? 0) * Number(row.quantity), 0),
        } };
    });
}
