import { useEffect, useState } from "react";
import Button from "../../../components/ui/Button";
import Dialog from "../../../components/ui/Dialog";
import api from "../../../services/api";
import { getAllBrands, getAllCategories, getAllProductMasters } from "../../../services/brandService";
import { approveLocalProduct, getApprovalReview } from "../../../services/localProductService";

const same = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

/**
 * Whether a product can be approved without opening it: { dto } or { reason }. Only products whose details are complete
 * and whose brand, category and part type already exist, so a spelling mistake never creates a new one.
 */
async function check(product, { brands, categories, masters }, requiredFieldsOf) {
    const review = await getApprovalReview(product.approvalRequestId);
    const p = review.localProduct;
    const s = review.boodmoSuggestion;
    if (!review.canCreate) return { reason: "This part number is already in the catalogue." };

    const itemName = String(p.productName || s?.productTitle || "").trim();
    const partNumber = String(p.partNumber || "").trim();
    const brandNameRaw = String(p.brand || s?.brandName || "").trim();
    const categoryNameRaw = String(p.category || s?.category || "").trim();
    const subcategoryNameRaw = s?.partType && s?.subcategory ? String(s.subcategory).trim() : "";
    const masterNameRaw = String(p.master || s?.partType || s?.subcategory || "").trim();
    const hsnCode = String(p.hsnCode || s?.defaultHsnCode || "").trim();

    const missing = [
        ["name", itemName],
        ["part number", partNumber],
        ["brand", brandNameRaw],
        ["category", categoryNameRaw],
        ["part class", masterNameRaw],
    ].filter(([, value]) => !value).map(([label]) => label);
    if (missing.length) return { reason: `Missing: ${missing.join(", ")}.` };
    if (hsnCode && !/^\d{4,8}$/.test(hsnCode)) return { reason: "The HSN code must be 4 to 8 digits." };

    // Reuse existing casing if already in the catalogue; otherwise backend auto-creates on approval.
    const brand = brands.find((b) => b.active !== false && same(b.brandName, brandNameRaw));
    const category = categories.find((c) => c.active !== false && !c.parentCategoryId && same(c.categoryName, categoryNameRaw));
    const types = category
        ? masters.filter((m) => m.active !== false && m.categoryId === category.id && same(m.masterName, masterNameRaw))
        : [];
    if (types.length > 1) return { reason: `More than one part class is named "${masterNameRaw}".` };
    const matchedMaster = types.length === 1 ? types[0] : null;
    if (matchedMaster && category) {
        const required = await requiredFieldsOf(matchedMaster.subcategoryId || category.id);
        if (required.length) return { reason: `Needs: ${required.join(", ")}.` };
    }

    return {
        dto: {
            itemName,
            partNumber,
            hsnCode: hsnCode || null,
            description: p.description,
            oemNumber: p.oemNumber,
            brandName: brand ? brand.brandName : brandNameRaw,
            categoryName: category ? category.categoryName : categoryNameRaw,
            subcategoryName: subcategoryNameRaw || undefined,
            masterName: matchedMaster ? matchedMaster.masterName : masterNameRaw,
            masterId: matchedMaster ? matchedMaster.id : undefined,
            specifications: [],
        },
    };
}

/** Approves several pending products as new catalogue products, after checking each. */
export default function BulkApproveDialog({ products, onClose, onDone }) {
    const [rows, setRows] = useState(null); // [{ product, dto?, reason? }]
    const [loadError, setLoadError] = useState("");
    const [saving, setSaving] = useState(false);
    const [result, setResult] = useState(null); // { approved, failures }

    useEffect(() => {
        let current = true;
        (async () => {
            try {
                const [brands, categories, masters] = await Promise.all([
                    getAllBrands(), getAllCategories(), getAllProductMasters(),
                ]);
                const cache = {};
                const requiredFieldsOf = (nodeId) => {
                    cache[nodeId] ??= api.get(`/product-attributes/category/${nodeId}/effective`).then(({ data }) =>
                        (data || []).filter((attribute) => attribute.required).map((attribute) => attribute.attributeName));
                    return cache[nodeId];
                };
                const checked = await Promise.all(products.map(async (product) => ({
                    product,
                    ...(await check(product, { brands, categories, masters }, requiredFieldsOf).catch((error) => ({
                        reason: error?.response?.data?.message || "Could not be checked.",
                    }))),
                })));
                // Two stores can send the same part: only the first can become a new product.
                const seen = new Set();
                checked.forEach((row) => {
                    if (!row.dto) return;
                    const key = row.dto.partNumber.toLowerCase();
                    if (seen.has(key)) {
                        row.dto = undefined;
                        row.reason = "The same part number is selected twice.";
                    }
                    seen.add(key);
                });
                if (current) setRows(checked);
            } catch (error) {
                if (current) setLoadError(error?.response?.data?.message || "The products could not be checked. Try again.");
            }
        })();
        return () => { current = false; };
    }, [products]);

    const ready = (rows || []).filter((row) => row.dto);
    const blocked = (rows || []).filter((row) => !row.dto);

    const close = () => {
        if (saving) return;
        if (result?.approved > 0) onDone(result.approved);
        else onClose();
    };

    const approve = async () => {
        if (saving || ready.length === 0) return;
        setSaving(true);
        const failures = [];
        let approved = 0;
        // One at a time, so one refused product does not stop the others.
        for (const { product, dto } of ready) {
            try {
                await approveLocalProduct(product.approvalRequestId, dto);
                approved += 1;
            } catch (error) {
                failures.push({ product, reason: error?.response?.data?.message || "Could not be approved." });
            }
        }
        if (failures.length === 0) {
            onDone(approved);
            return;
        }
        setResult({ approved, failures });
        setSaving(false);
    };

    const list = (items) => (
        <ul className="pa-bulk-list">
            {items.map(({ product, reason }) => (
                <li key={product.approvalRequestId}>
                    <strong>{product.partNumber}</strong> – {product.productName}
                    {reason && <div className="pa-bulk-reason">{reason}</div>}
                </li>
            ))}
        </ul>
    );

    return (
        <Dialog
            title="Approve selected products"
            onClose={close}
            footer={result ? (
                <Button onClick={close}>Close</Button>
            ) : (
                <>
                    <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
                    <Button onClick={approve} loading={saving} loadingText="Approving…" disabled={ready.length === 0}>
                        {`Approve ${ready.length}`}
                    </Button>
                </>
            )}
        >
            {loadError && <div className="pa-bulk-reason" role="alert">{loadError}</div>}
            {!rows && !loadError && <div>Checking the products…</div>}
            {result ? (
                <>
                    <div>{result.approved} approved, {result.failures.length} not approved.</div>
                    {list(result.failures)}
                </>
            ) : rows && (
                <>
                    {ready.length > 0 && (
                        <>
                            <div>{ready.length} ready. They will be added to the catalogue as new products.</div>
                            {list(ready)}
                        </>
                    )}
                    {blocked.length > 0 && (
                        <>
                            <div>{blocked.length} cannot be approved together. Open {blocked.length === 1 ? "it" : "each one"} to check it.</div>
                            {list(blocked)}
                        </>
                    )}
                </>
            )}
        </Dialog>
    );
}
