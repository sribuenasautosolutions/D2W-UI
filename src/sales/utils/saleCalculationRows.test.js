import test from "node:test";
import assert from "node:assert/strict";
import { saleCalculationRows } from "./saleCalculationRows.js";

const blankRow = (suffix = "1") => ({
    inventoryId: `row-${suffix}`,
    partNumber: "",
    itemName: "",
    quantity: 0,
    sellingPrice: 0,
});

const itemA = {
    inventoryId: 101,
    batchId: 1,
    partNumber: "PART-A",
    quantity: 2,
    mrp: 150,
    sellingPrice: 100,
};

const itemB = {
    inventoryId: 102,
    batchId: 2,
    partNumber: "PART-B",
    quantity: 1,
    mrp: 600,
    sellingPrice: 500,
};

const itemC = {
    inventoryId: 103,
    batchId: 3,
    partNumber: "PART-C",
    quantity: 3,
    mrp: 80,
    sellingPrice: 50,
};

const calcLine = (requestLineIndex, inventoryId, batchId, quantity, mrp, sellingPrice, taxableAmount, gstAmount, lineTotal) => ({
    requestLineIndex,
    inventoryId,
    batchId,
    quantity,
    mrp,
    sellingPrice,
    taxableAmount,
    gstAmount,
    lineTotal,
});

test("first row blank keeps remaining product rows aligned with requestLineIndex", () => {
    const items = [blankRow("1"), itemA, itemB];
    const calculation = {
        items: [
            calcLine(0, 101, 1, 2, 150, 100, 200, 36, 236),
            calcLine(1, 102, 2, 1, 600, 500, 500, 90, 590),
        ],
    };

    const rows = saleCalculationRows(items, calculation, false);

    assert.equal(rows[0].line, null);
    assert.equal(rows[1].line.taxableAmount, 200);
    assert.equal(rows[1].line.gstAmount, 36);
    assert.equal(rows[1].line.lineTotal, 236);
    assert.equal(rows[2].line.taxableAmount, 500);
    assert.equal(rows[2].line.gstAmount, 90);
    assert.equal(rows[2].line.lineTotal, 590);
});

test("middle row blank keeps remaining products aligned", () => {
    const items = [itemA, blankRow("mid"), itemB];
    const calculation = {
        items: [
            calcLine(0, 101, 1, 2, 150, 100, 200, 36, 236),
            calcLine(1, 102, 2, 1, 600, 500, 500, 90, 590),
        ],
    };

    const rows = saleCalculationRows(items, calculation, false);

    assert.equal(rows[0].line.lineTotal, 236);
    assert.equal(rows[1].line, null);
    assert.equal(rows[2].line.lineTotal, 590);
});

test("last row blank causes no display issue", () => {
    const items = [itemA, itemB, blankRow("end")];
    const calculation = {
        items: [
            calcLine(0, 101, 1, 2, 150, 100, 200, 36, 236),
            calcLine(1, 102, 2, 1, 600, 500, 500, 90, 590),
        ],
    };

    const rows = saleCalculationRows(items, calculation, false);

    assert.equal(rows[0].line.lineTotal, 236);
    assert.equal(rows[1].line.lineTotal, 590);
    assert.equal(rows[2].line, null);
});

test("multiple blank rows keep all valid products aligned", () => {
    const items = [blankRow("1"), blankRow("2"), itemA, blankRow("3"), itemB, itemC, blankRow("4")];
    const calculation = {
        items: [
            calcLine(0, 101, 1, 2, 150, 100, 200, 36, 236),
            calcLine(1, 102, 2, 1, 600, 500, 500, 90, 590),
            calcLine(2, 103, 3, 3, 80, 50, 150, 27, 177),
        ],
    };

    const rows = saleCalculationRows(items, calculation, false);

    assert.equal(rows[0].line, null);
    assert.equal(rows[1].line, null);
    assert.equal(rows[2].line.taxableAmount, 200);
    assert.equal(rows[3].line, null);
    assert.equal(rows[4].line.taxableAmount, 500);
    assert.equal(rows[5].line.taxableAmount, 150);
    assert.equal(rows[6].line, null);
});

test("all rows blank returns null lines", () => {
    const rows = saleCalculationRows([blankRow("1"), blankRow("2")], null, false);
    assert.equal(rows.length, 2);
    assert.equal(rows[0].line, null);
    assert.equal(rows[1].line, null);
});

test("multi-batch allocation sums only allocations belonging to its own requestLineIndex", () => {
    const items = [blankRow("1"), itemA, itemB];
    const calculation = {
        items: [
            calcLine(0, 101, 1, 1, 150, 100, 100, 18, 118),
            calcLine(0, 101, 9, 1, 160, 100, 100, 18, 118),
            calcLine(1, 102, 2, 1, 600, 500, 500, 90, 590),
        ],
    };

    const rows = saleCalculationRows(items, calculation, false);

    assert.equal(rows[0].line, null);
    assert.equal(rows[1].line.quantity, 2);
    assert.equal(rows[1].line.taxableAmount, 200);
    assert.equal(rows[1].line.gstAmount, 36);
    assert.equal(rows[1].line.lineTotal, 236);
    assert.equal(rows[2].line.taxableAmount, 500);
});

test("normal sale with no blank rows preserves existing behaviour", () => {
    const items = [itemA, itemB];
    const calculation = {
        items: [
            calcLine(0, 101, 1, 2, 150, 100, 200, 36, 236),
            calcLine(1, 102, 2, 1, 600, 500, 500, 90, 590),
        ],
    };

    const rows = saleCalculationRows(items, calculation, false);

    assert.equal(rows[0].line.lineTotal, 236);
    assert.equal(rows[1].line.lineTotal, 590);
});

test("real inventory row with zero quantity above valid row stays aligned with buildCalculationRequest", () => {
    const zeroQtyItem = { ...itemA, quantity: 0 };
    const items = [zeroQtyItem, itemB];
    // buildCalculationRequest still sends zeroQtyItem at index 0 and itemB at index 1
    const calculation = {
        items: [
            calcLine(0, 101, 1, 0, 150, 100, 0, 0, 0),
            calcLine(1, 102, 2, 1, 600, 500, 500, 90, 590),
        ],
    };

    const rows = saleCalculationRows(items, calculation, false);

    assert.equal(rows[0].line, null);
    assert.equal(rows[1].line.taxableAmount, 500);
    assert.equal(rows[1].line.gstAmount, 90);
    assert.equal(rows[1].line.lineTotal, 590);
});

test("invoice edit mode aligns by filtered request index when blank rows exist", () => {
    const items = [blankRow("1"), itemA, itemB];
    const calculation = {
        items: [
            { inventoryId: 101, batchId: 1, quantity: 2, mrp: 150, sellingPrice: 100, taxableAmount: 200, gstAmount: 36, lineTotal: 236 },
            { inventoryId: 102, batchId: 2, quantity: 1, mrp: 600, sellingPrice: 500, taxableAmount: 500, gstAmount: 90, lineTotal: 590 },
        ],
    };

    const rows = saleCalculationRows(items, calculation, true);

    assert.equal(rows[0].line, null);
    assert.equal(rows[1].line.lineTotal, 236);
    assert.equal(rows[2].line.lineTotal, 590);
});
