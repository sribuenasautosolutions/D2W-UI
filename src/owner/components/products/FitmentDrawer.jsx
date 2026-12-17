import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, X, Loader2, Trash2, CheckCircle2 } from "lucide-react";
import toast from "react-hot-toast";

import {
    getVehicleMakes,
    getModelsByMake,
    getYearsByModel,
    getVariants,
} from "../../../services/productFitmentService";
import { fetchFitments, saveFitmentChanges } from "../../../services/fitmentservices";

import "./FitmentDrawer.css";

/*
 * Vehicle fitment for one part, opened from the Items list.
 * Fitment is stored per vehicle variant: pick Make → Model → Year → Variant.
 * Saving sends only the changes: variants added and existing fitments removed.
 */
function FitmentDrawer({ part, onClose, onSaved }) {
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    const [makes, setMakes] = useState([]);
    const [models, setModels] = useState([]);
    const [years, setYears] = useState([]);
    const [variants, setVariants] = useState([]);

    const [selectedMake, setSelectedMake] = useState("");
    const [selectedModel, setSelectedModel] = useState("");
    const [selectedYear, setSelectedYear] = useState("");
    const [selectedVariant, setSelectedVariant] = useState("");

    const [loadingModels, setLoadingModels] = useState(false);
    const [loadingYears, setLoadingYears] = useState(false);
    const [loadingVariants, setLoadingVariants] = useState(false);

    // Saved fitments still on the part, plus drafts added in this session.
    const [fits, setFits] = useState([]);
    const [removedFitmentIds, setRemovedFitmentIds] = useState([]);

    const productId = part?.id;
    const partNumber = part?.partNumber || "";

    /* ---------------- load initial data ---------------- */
    useEffect(() => {
        let cancelled = false;
        if (!productId) {
            setLoading(false);
            return;
        }

        (async () => {
            try {
                const [makesRes, fitsRes] = await Promise.all([
                    getVehicleMakes(),
                    fetchFitments(productId),
                ]);
                if (cancelled) return;
                setMakes(Array.isArray(makesRes) ? makesRes : []);
                setFits(fitsRes.map((f) => ({
                    key: `saved-${f.fitmentId}`,
                    fitmentId: f.fitmentId,
                    variantId: f.variantId,
                    label: [f.make, f.model, f.year, f.variantFullName].filter(Boolean).join(" · "),
                })));
            } catch (error) {
                console.error("Unable to load fitment data:", error);
                toast.error(error?.message || "Unable to load fitment data.");
                setMakes([]);
                setFits([]);
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [productId]);

    /* ---------------- dependent selects ---------------- */
    useEffect(() => {
        let cancelled = false;
        setModels([]);
        setSelectedModel("");
        if (!selectedMake) return;
        setLoadingModels(true);
        getModelsByMake(selectedMake)
            .then((res) => !cancelled && setModels(Array.isArray(res) ? res : []))
            .catch((error) => { console.error(error); if (!cancelled) setModels([]); })
            .finally(() => !cancelled && setLoadingModels(false));
        return () => { cancelled = true; };
    }, [selectedMake]);

    useEffect(() => {
        let cancelled = false;
        setYears([]);
        setSelectedYear("");
        if (!selectedModel) return;
        setLoadingYears(true);
        getYearsByModel(selectedModel)
            .then((res) => !cancelled && setYears(Array.isArray(res) ? res : []))
            .catch((error) => { console.error(error); if (!cancelled) setYears([]); })
            .finally(() => !cancelled && setLoadingYears(false));
        return () => { cancelled = true; };
    }, [selectedModel]);

    useEffect(() => {
        let cancelled = false;
        setVariants([]);
        setSelectedVariant("");
        if (!selectedModel || !selectedYear) return;
        setLoadingVariants(true);
        getVariants(selectedModel, selectedYear)
            .then((res) => !cancelled && setVariants(Array.isArray(res) ? res : []))
            .catch((error) => { console.error(error); if (!cancelled) setVariants([]); })
            .finally(() => !cancelled && setLoadingVariants(false));
        return () => { cancelled = true; };
    }, [selectedModel, selectedYear]);

    /* ---------------- derived ---------------- */
    const fittedVariantIds = useMemo(
        () => new Set(fits.map((f) => String(f.variantId))),
        [fits]
    );
    const isDuplicate = selectedVariant && fittedVariantIds.has(String(selectedVariant));
    const canAdd = selectedVariant && !isDuplicate;
    const hasChanges = removedFitmentIds.length > 0 || fits.some((f) => !f.fitmentId);

    /* ---------------- handlers ---------------- */
    const handleAdd = () => {
        if (!canAdd) return;
        const makeName = makes.find((m) => String(m.id) === String(selectedMake))?.makeName || "";
        const modelName = models.find((m) => String(m.id) === String(selectedModel))?.modelName || "";
        const variant = variants.find((v) => String(v.id) === String(selectedVariant));
        const variantName = variant?.variantFullName || variant?.vehicleFullName || "";

        setFits((current) => [...current, {
            key: `draft-${selectedVariant}`,
            fitmentId: null,
            variantId: Number(selectedVariant),
            label: [makeName, modelName, selectedYear, variantName].filter(Boolean).join(" · "),
        }]);
        setSelectedVariant("");
    };

    const handleRemove = (fit) => {
        if (fit.fitmentId) setRemovedFitmentIds((current) => [...current, fit.fitmentId]);
        setFits((current) => current.filter((f) => f.key !== fit.key));
    };

    const handleSave = async () => {
        setSaving(true);
        try {
            const addVariantIds = fits.filter((f) => !f.fitmentId).map((f) => f.variantId);
            await saveFitmentChanges(productId, addVariantIds, removedFitmentIds);
            toast.success("Fitments saved.");
            onSaved?.();
            onClose?.();
        } catch (error) {
            console.error(error);
            toast.error(error?.response?.data?.message || "Unable to save fitments.");
        } finally {
            setSaving(false);
        }
    };

    /* ---------------- render ---------------- */
    return createPortal(
        <div className="fitment-drawer-backdrop" onClick={onClose}>
            <aside
                className="fitment-drawer"
                onClick={(e) => e.stopPropagation()}
            >
                {/* HEADER */}
                <header className="fitment-drawer-header">
                    <div>
                        <div className="fitment-drawer-eyebrow">
                            FITMENT
                        </div>
                        <h2>Vehicle Fitment</h2>
                    </div>
                    <button
                        type="button"
                        className="fitment-drawer-close"
                        onClick={onClose}
                        aria-label="Close"
                    >
                        <X size={17} />
                    </button>
                </header>

                {/* STICKY PART NUMBER */}
                <div className="fitment-part-sticky">
                    <label>
                        Part Number
                        <input
                            type="text"
                            value={partNumber}
                            readOnly
                            placeholder="—"
                        />
                    </label>
                </div>

                {/* BODY */}
                <div className="fitment-drawer-body">
                    {loading ? (
                        <div className="fitment-loading">
                            <Loader2 size={16} className="spin" />
                            Loading fitment data...
                        </div>
                    ) : (
                        <>
                            {/* SELECTOR */}
                            <section className="fitment-selector">
                                <h3 className="fitment-section-title">
                                    Add Vehicle Variant
                                </h3>

                                <div className="fitment-selector-grid">
                                    <label className="fitment-field">
                                        <span>Make</span>
                                        <select
                                            value={selectedMake}
                                            onChange={(e) => setSelectedMake(e.target.value)}
                                        >
                                            <option value="">Select make</option>
                                            {makes.map((m) => (
                                                <option key={m.id} value={m.id}>
                                                    {m.makeName}
                                                </option>
                                            ))}
                                        </select>
                                    </label>

                                    <label className="fitment-field">
                                        <span>Model</span>
                                        <select
                                            value={selectedModel}
                                            onChange={(e) => setSelectedModel(e.target.value)}
                                            disabled={!selectedMake || loadingModels}
                                        >
                                            <option value="">
                                                {loadingModels ? "Loading..." : "Select model"}
                                            </option>
                                            {models.map((m) => (
                                                <option key={m.id} value={m.id}>
                                                    {m.modelName}
                                                </option>
                                            ))}
                                        </select>
                                    </label>

                                    <label className="fitment-field">
                                        <span>Year</span>
                                        <select
                                            value={selectedYear}
                                            onChange={(e) => setSelectedYear(e.target.value)}
                                            disabled={!selectedModel || loadingYears}
                                        >
                                            <option value="">
                                                {loadingYears ? "Loading..." : "Select year"}
                                            </option>
                                            {years.map((y) => (
                                                <option key={y} value={y}>
                                                    {y}
                                                </option>
                                            ))}
                                        </select>
                                    </label>

                                    <label className="fitment-field">
                                        <span>Variant</span>
                                        <select
                                            value={selectedVariant}
                                            onChange={(e) => setSelectedVariant(e.target.value)}
                                            disabled={!selectedYear || loadingVariants}
                                        >
                                            <option value="">
                                                {loadingVariants ? "Loading..." : "Select variant"}
                                            </option>
                                            {variants.map((v) => (
                                                <option key={v.id} value={v.id}>
                                                    {v.variantFullName || v.vehicleFullName}
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                </div>

                                <div className="fitment-add-row">
                                    <button
                                        type="button"
                                        className="fitment-add-btn"
                                        onClick={handleAdd}
                                        disabled={!canAdd}
                                    >
                                        <Plus size={14} />
                                        Add
                                    </button>
                                    {isDuplicate && (
                                        <span className="fitment-hint-error">
                                            This variant is already added.
                                        </span>
                                    )}
                                </div>
                            </section>

                            {/* VEHICLE FITS */}
                            <section className="fitment-fits">
                                <h3 className="fitment-section-title">
                                    Vehicle Fits
                                    <span className="fitment-fits-count">
                                        {fits.length}
                                    </span>
                                </h3>

                                {fits.length === 0 ? (
                                    <div className="fitment-empty">
                                        No vehicles added yet. Pick make,
                                        model, year and variant above.
                                    </div>
                                ) : (
                                    <ul className="fitment-fits-list">
                                        {fits.map((fit) => (
                                            <li key={fit.key} className="fitment-chip">
                                                <span className="fitment-chip-icon">
                                                    <CheckCircle2 size={13} />
                                                </span>
                                                <span className="fitment-chip-text">
                                                    {fit.label}
                                                </span>
                                                <button
                                                    type="button"
                                                    className="fitment-chip-remove"
                                                    onClick={() => handleRemove(fit)}
                                                    aria-label="Remove"
                                                >
                                                    <Trash2 size={12} />
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </section>
                        </>
                    )}
                </div>

                {/* FOOTER */}
                <footer className="fitment-drawer-footer">
                    <button
                        type="button"
                        className="fitment-btn-secondary"
                        onClick={onClose}
                        disabled={saving}
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        className="fitment-btn-primary"
                        onClick={handleSave}
                        disabled={saving || loading || !hasChanges}
                    >
                        {saving ? "Saving..." : "Save Fitment"}
                    </button>
                </footer>
            </aside>
        </div>,
        document.body
    );
}

export default FitmentDrawer;
