import { useState } from "react";
import { ProductUnitLabel } from "../../../components/ProductUnitFields";
import { mergeLocalProduct } from "../../../services/localProductService";
import "./styles/vehicle-management.css";
import "./styles/product-approval.css";

const text = (value) => String(value ?? "").trim();
const same = (a, b) => text(a).toLowerCase() === text(b).toLowerCase();
const sameUnit = (a, b) =>
    (a.stockUnit || "PCS") === (b.stockUnit || "PCS")
    && (a.contentsUnit || null) === (b.contentsUnit || null)
    && Number(a.packSize || 0) === Number(b.packSize || 0);

/** Links a store's product to the catalogue product that already has its part number. */
function MergeSection({ reviewData, selectedApproval, onMerged }) {
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    const local = reviewData?.localProduct;
    const existing = reviewData?.existingProduct;
    if (!local || !existing) return null;

    const unitMatches = sameUnit(local, existing);
    const rows = [
        ["Part name", local.productName, existing.itemName],
        ["Part number", local.partNumber, existing.partNumber],
        ["Brand", local.brand, existing.brandName],
        ["Category", local.category, existing.categoryName],
        ["Part class", local.master, existing.masterName],
        ["HSN code", local.hsnCode, existing.hsnCode],
    ].map(([label, a, b]) => ({ label, a: text(a) || "–", b: text(b) || "–", differs: !same(a, b) }));
    rows.push({
        label: "Unit",
        a: <ProductUnitLabel product={local} />,
        b: <ProductUnitLabel product={existing} />,
        differs: !unitMatches,
    });
    const hasDifferences = rows.some((row) => row.differs);

    const merge = async () => {
        if (saving || !unitMatches) return;
        setSaving(true);
        setError("");
        try {
            await mergeLocalProduct(selectedApproval.approvalRequestId, existing.id);
            onMerged();
        } catch (e) {
            setError(e?.response?.data?.message || "The product could not be merged. Try again.");
            setSaving(false);
        }
    };

    return (
        <div className="vm-panel">
            <div className="vm-panel-section pa-merge">
                <p className="pa-merge-text">
                    This part number is already in the catalogue. Check that both are the same part.
                </p>
                <table className="pa-merge-table">
                    <thead>
                        <tr>
                            <th scope="col">Detail</th>
                            <th scope="col">Store sent</th>
                            <th scope="col">Catalogue</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((row) => (
                            <tr key={row.label} className={row.differs ? "is-different" : undefined}>
                                <th scope="row">
                                    {row.label}
                                    {row.differs && <span className="pa-merge-flag">Different</span>}
                                </th>
                                <td>{row.a}</td>
                                <td>{row.b}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                <p className="pa-merge-text">
                    {unitMatches
                        ? `The store's stock moves to the catalogue product. The catalogue details stay as they are.${hasDifferences ? " If this is a different part, cancel and reject it." : ""} This cannot be undone.`
                        : "The unit or pack size is different, so these cannot be merged. Cancel and reject this product, or correct the unit first."}
                </p>
                {error && <p className="pa-merge-text pa-bulk-reason" role="alert">{error}</p>}
            </div>
            <div className="vm-panel-footer">
                <button type="button" className="vm-btn vm-btn-primary" onClick={merge} disabled={saving || !unitMatches}>
                    {saving ? "Merging…" : "Merge product"}
                </button>
            </div>
        </div>
    );
}

export default MergeSection;
