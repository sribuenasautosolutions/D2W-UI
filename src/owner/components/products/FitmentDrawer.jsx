import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, X, Loader2, RefreshCw, Trash2, Pencil } from "lucide-react";
import toast from "react-hot-toast";

import {
    getVehicleMakes,
    getModelsByMake,
    getYearsByModel,
    getVariants,
} from "../../../services/productFitmentService";
import { fetchFitments, saveFitmentChanges } from "../../../services/fitmentservices";
import { CATALOGUE } from "../../../services/boodmoCompatibilityService";
import { useAuth } from "../../../auth/AuthContext";
import Button from "../../../components/ui/Button";
import Dialog from "../../../components/ui/Dialog";
import FormField from "../../../components/ui/FormField";
import BoodmoReviewSection from "../inventory/BoodmoReviewSection";
import { useCompatibilityFetch } from "../inventory/useCompatibilityFetch";

import "./FitmentDrawer.css";

const SAVED_STATUSES = ["COMPLETED", "COMPLETED_WITH_ISSUES", "EXISTING"];

const padMonth = (m) => (m == null || m === "" ? null : String(m).padStart(2, "0"));

const formatPeriod = (f) => {
    const startYear = f.year;
    const endYear = f.endYear;
    const startMonth = padMonth(f.startMonth);
    const endMonth = padMonth(f.endMonth);
    const start = startYear ? (startMonth ? `${startMonth}.${startYear}` : `${startYear}`) : "";
    const end = endYear ? (endMonth ? `${endMonth}.${endYear}` : `${endYear}`) : "";
    if (start && end) return `${start} - ${end}`;
    return start || end || "—";
};

const formatPower = (hp) => {
    if (hp == null || hp === "") return "—";
    const num = Number(hp);
    return Number.isFinite(num) ? `${Number(num.toFixed(2))} h.p.` : String(hp);
};

const FUEL_LABELS = {
    PETROL: "Petrol",
    DIESEL: "Diesel",
    CNG: "CNG",
    LPG: "LPG",
    HYBRID: "Hybrid",
    ELECTRIC: "Electric",
    EV: "EV",
};

const formatFuel = (fuel) => {
    if (!fuel) return "—";
    const key = String(fuel).toUpperCase();
    return FUEL_LABELS[key] || (key.charAt(0) + key.slice(1).toLowerCase());
};

const toSavedFit = (f) => ({
    key: `saved-${f.fitmentId}`,
    fitmentId: f.fitmentId,
    variantId: f.variantId,
    make: f.make || "Other",
    model: f.model || "",
    variantFullName: f.variantFullName || f.vehicleFullName || f.model || "—",
    year: f.year,
    startMonth: f.startMonth,
    endYear: f.endYear,
    endMonth: f.endMonth,
    engineCapacity: f.engineCapacity || "",
    enginePowerHp: f.enginePowerHp,
    fuelType: f.fuelType || "",
    engine: f.engine || "",
    transmission: f.transmission || "",
    label: [f.make, f.model, f.year, f.variantFullName].filter(Boolean).join(" · "),
});

const money = (value) => (value == null || value === "" ? "" : `₹${Number(value).toLocaleString("en-IN")}`);

/*
 * One part, opened from the Fitment button of the Items list: its details, its vehicle fitments and the Boodmo rows
 * that wait for review. The details come from the list row; nothing is loaded for them.
 * Fitment is stored per vehicle variant: pick Make → Model → Year → Variant.
 * Saving sends only the changes: variants added and existing fitments removed.
 * Fetch Compatibility is different: the backend saves what it finds on Boodmo itself, for every store.
 */
function FitmentDrawer({ part, unitLabel, canEdit = false, onEdit, onClose, onSaved }) {
    const [tab, setTab] = useState("fitments"); // "fitments" or "review"
    const [selectedMakeTab, setSelectedMakeTab] = useState("");
    const [addOpen, setAddOpen] = useState(false); // the Add Vehicle popup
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

    // Fitments saved in the database, and drafts added in this session.
    const [savedFits, setSavedFits] = useState([]);
    const [drafts, setDrafts] = useState([]);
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
                setSavedFits(fitsRes.map(toSavedFit));
            } catch (error) {
                console.error("Unable to load fitment data:", error);
                toast.error(error?.message || "Unable to load fitment data.");
                setMakes([]);
                setSavedFits([]);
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
    // What the part will have after saving. A draft that a fetch saved meanwhile is shown once.
    const fits = useMemo(() => {
        const kept = savedFits.filter((f) => !removedFitmentIds.includes(f.fitmentId));
        const keptVariantIds = new Set(kept.map((f) => String(f.variantId)));
        return [...kept, ...drafts.filter((f) => !keptVariantIds.has(String(f.variantId)))];
    }, [savedFits, drafts, removedFitmentIds]);
    const fittedVariantIds = useMemo(
        () => new Set(fits.map((f) => String(f.variantId))),
        [fits]
    );
    const isDuplicate = selectedVariant && fittedVariantIds.has(String(selectedVariant));
    const canAdd = selectedVariant && !isDuplicate;
    const hasChanges = removedFitmentIds.length > 0 || fits.some((f) => !f.fitmentId);

    // Group compatible vehicles by make (case-insensitive) like Boodmo tabs.
    const fitsByMake = useMemo(() => {
        const groups = new Map();
        for (const fit of fits) {
            const label = String(fit.make || "Other").trim().toUpperCase();
            if (!groups.has(label)) groups.set(label, []);
            groups.get(label).push(fit);
        }
        return Array.from(groups.entries()).map(([makeLabel, items]) => ({ makeLabel, items }));
    }, [fits]);

    const activeMakeGroup = fitsByMake.find((g) => g.makeLabel === selectedMakeTab) || fitsByMake[0] || null;

    /* ---------------- fetch compatibility (Boodmo) ---------------- */
    const { hasPermission } = useAuth();
    const canFetch = Boolean(productId) && hasPermission("VEHICLES.MANAGE");
    const [reviewCount, setReviewCount] = useState(0);
    const [reviewReload, setReviewReload] = useState(0);

    // Loads the saved fitments again. Unsaved additions and removals stay as they are.
    const reloadFits = useCallback(async () => {
        try {
            setSavedFits((await fetchFitments(productId)).map(toSavedFit));
        } catch (error) {
            console.error("Unable to reload fitments:", error);
        }
        setReviewReload((n) => n + 1);
        onSaved?.();
    }, [productId, onSaved]);

    const showResult = (message, run) => {
        if (SAVED_STATUSES.includes(run?.status)) toast.success(message.text);
        else if (message.tone === "error") toast.error(message.text);
        else toast(message.text);
    };

    const { busy: fetching, message: fetchMessage, start: startFetch } = useCompatibilityFetch({
        storeId: canFetch ? CATALOGUE : null,
        productItemId: productId,
        hasFitments: savedFits.length > 0,
        onFinished: reloadFits,
        onEnded: showResult,
    });

    /* ---------------- handlers ---------------- */
    const handleAdd = () => {
        if (!canAdd) return;
        const makeName = makes.find((m) => String(m.id) === String(selectedMake))?.makeName || "";
        const modelName = models.find((m) => String(m.id) === String(selectedModel))?.modelName || "";
        const variant = variants.find((v) => String(v.id) === String(selectedVariant));
        const variantName = variant?.variantFullName || variant?.vehicleFullName || "";

        setDrafts((current) => [...current, {
            key: `draft-${selectedVariant}`,
            fitmentId: null,
            variantId: Number(selectedVariant),
            make: makeName || "Other",
            model: modelName,
            variantFullName: variantName || modelName || "—",
            year: variant?.variantStartYear || selectedYear,
            startMonth: variant?.variantStartMonth ?? null,
            endYear: variant?.variantEndYear ?? variant?.varaintEndYear ?? null,
            endMonth: variant?.variantEndMonth ?? null,
            engineCapacity: variant?.engineCapacity || variant?.enginecapacity || "",
            enginePowerHp: variant?.enginePowerHp ?? null,
            fuelType: variant?.fuelType || "",
            engine: variant?.engineCode || "",
            transmission: variant?.transmission || "",
            label: [makeName, modelName, selectedYear, variantName].filter(Boolean).join(" · "),
        }]);
        setSelectedVariant("");
        setAddOpen(false);
    };

    // Make, model and year stay chosen, so the next variant of the same vehicle is quick to add.
    const closeAdd = () => {
        setSelectedVariant("");
        setAddOpen(false);
    };

    const handleRemove = (fit) => {
        if (fit.fitmentId) setRemovedFitmentIds((current) => [...current, fit.fitmentId]);
        else setDrafts((current) => current.filter((f) => f.key !== fit.key));
    };

    // Editing opens the product form instead of this drawer.
    const handleEdit = () => {
        if (hasChanges && !window.confirm("Your fitment changes are not saved. Discard them and edit the product?")) return;
        onEdit();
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
    const category = [part?.categoryName, part?.subcategoryName].filter(Boolean).join(" › ");
    // Always shown, with "—" when empty.
    const mainDetails = [
        ["Part number", partNumber],
        ["Part name", part?.itemName],
        ["Unit", unitLabel],
        ["Brand", part?.brandName],
        ["Category", category],
        ["Part class", part?.masterName],
    ];
    // Shown only when the product has them.
    const extraDetails = [
        ["OEM number", part?.oemNumber],
        ["EAN", part?.ean],
        ["HSN code", part?.hsnCode],
        ["Fitting position", part?.fittingPosition],
        ["MRP", money(part?.mrpPrice)],
        ["GST", part?.gstPercentage != null ? `${part.gstPercentage}%` : ""],
    ].filter(([, value]) => value);

    return createPortal(
        <div className="fitment-drawer-backdrop" onClick={onClose}>
            <aside
                className="fitment-drawer"
                onClick={(e) => e.stopPropagation()}
                aria-label={`Fitment for ${part?.itemName || partNumber}`}
            >
                {/* HEADER: which product this is */}
                <header className="fitment-drawer-header">
                    <div className="fitment-drawer-heading">
                        <div className="fitment-drawer-eyebrow">
                            Product Fitment
                        </div>
                        <h2>{part?.itemName || "Unnamed product"}</h2>
                        <div className="fitment-drawer-partno">
                            {partNumber || "No part number"}
                        </div>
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

                {/* BODY */}
                <div className="fitment-drawer-body">
                    {/* PRODUCT DETAILS */}
                    <section className="fitment-block">
                        <div className="fitment-block-head">
                            <h3 className="fitment-block-title">
                                Product Details
                            </h3>
                            {onEdit && (
                                <button
                                    type="button"
                                    className="fitment-btn-secondary fitment-edit-btn"
                                    onClick={handleEdit}
                                    disabled={!canEdit || saving}
                                    title={canEdit ? undefined : "You do not have permission to update products."}
                                >
                                    <Pencil size={13} />
                                    Edit
                                </button>
                            )}
                        </div>
                        <dl className="fitment-details">
                            {[...mainDetails, ...extraDetails].map(([label, value]) => (
                                <div key={label} className="fitment-detail">
                                    <dt>{label}</dt>
                                    <dd>{value || "—"}</dd>
                                </div>
                            ))}
                        </dl>
                        {part?.description && (
                            <p className="fitment-description">{part.description}</p>
                        )}
                    </section>

                    {/* TABS: fitments and review */}
                    <div className="fitment-tabs" role="tablist">
                        <button
                            type="button"
                            role="tab"
                            id="fitment-tab-fitments"
                            aria-selected={tab === "fitments"}
                            aria-controls="fitment-panel-fitments"
                            className={`fitment-tab${tab === "fitments" ? " is-active" : ""}`}
                            onClick={() => setTab("fitments")}
                        >
                            Fitments
                            {!loading && (
                                <span className="fitment-fits-count">
                                    {fits.length}
                                </span>
                            )}
                        </button>
                        <button
                            type="button"
                            role="tab"
                            id="fitment-tab-review"
                            aria-selected={tab === "review"}
                            aria-controls="fitment-panel-review"
                            className={`fitment-tab${tab === "review" ? " is-active" : ""}`}
                            onClick={() => setTab("review")}
                        >
                            Review Products
                            {canFetch && reviewCount > 0 && (
                                <span className="fitment-fits-count fitment-review-count">
                                    {reviewCount}
                                </span>
                            )}
                        </button>
                    </div>

                    {/* FITMENTS */}
                    <section
                        className="fitment-block"
                        role="tabpanel"
                        id="fitment-panel-fitments"
                        aria-labelledby="fitment-tab-fitments"
                        hidden={tab !== "fitments"}
                    >

                        {loading ? (
                            <div className="fitment-loading">
                                <Loader2 size={16} className="spin" />
                                Loading fitment data...
                            </div>
                        ) : (
                            <div className="fitment-block-body">
                                {/* VEHICLE FITS */}
                                <div className="fitment-fits">
                                    <div className="fitment-fits-toolbar">
                                        <h4 className="fitment-section-title">
                                            Compatible Vehicles
                                        </h4>
                                        <button
                                            type="button"
                                            className="fitment-btn-secondary fitment-edit-btn"
                                            onClick={() => setAddOpen(true)}
                                            disabled={saving}
                                        >
                                            <Plus size={14} />
                                            Add Vehicle
                                        </button>
                                    </div>
                                    {fits.length === 0 ? (
                                        <div className="fitment-empty">
                                            No compatible vehicles yet. Fetch them from Boodmo, or use
                                            Add Vehicle.
                                        </div>
                                    ) : (
                                        <div className="fitment-compat">
                                            <div className="fitment-make-tabs" role="tablist" aria-label="Vehicle makes">
                                                {fitsByMake.map((group) => {
                                                    const isActive = activeMakeGroup?.makeLabel === group.makeLabel;
                                                    return (
                                                        <button
                                                            key={group.makeLabel}
                                                            type="button"
                                                            role="tab"
                                                            aria-selected={isActive}
                                                            className={`fitment-make-tab${isActive ? " is-active" : ""}`}
                                                            onClick={() => setSelectedMakeTab(group.makeLabel)}
                                                        >
                                                            {group.makeLabel} ({group.items.length})
                                                        </button>
                                                    );
                                                })}
                                            </div>

                                            <div className="fitment-table-wrap">
                                                <table className="fitment-table">
                                                    <thead>
                                                        <tr>
                                                            <th>Model</th>
                                                            <th>Year</th>
                                                            <th>Engine</th>
                                                            <th>Power (hp)</th>
                                                            <th>Fuel type</th>
                                                            <th>Engine type</th>
                                                            <th aria-label="Actions" />
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {(activeMakeGroup?.items || []).map((fit) => (
                                                            <tr key={fit.key}>
                                                                <td className="fitment-col-model">
                                                                    {fit.variantFullName}
                                                                </td>
                                                                <td className="fitment-col-nowrap">
                                                                    {formatPeriod(fit)}
                                                                </td>
                                                                <td className="fitment-col-nowrap">
                                                                    {fit.engineCapacity || "—"}
                                                                </td>
                                                                <td className="fitment-col-nowrap">
                                                                    {formatPower(fit.enginePowerHp)}
                                                                </td>
                                                                <td className="fitment-col-nowrap">
                                                                    {formatFuel(fit.fuelType)}
                                                                </td>
                                                                <td className="fitment-col-nowrap">
                                                                    {fit.engine || "—"}
                                                                </td>
                                                                <td className="fitment-col-action">
                                                                    <button
                                                                        type="button"
                                                                        className="fitment-chip-remove"
                                                                        onClick={() => handleRemove(fit)}
                                                                        aria-label={`Remove ${fit.variantFullName}`}
                                                                    >
                                                                        <Trash2 size={12} />
                                                                    </button>
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </div>
                                    )}
                                </div>

                                {/* FETCH COMPATIBILITY */}
                                {canFetch && (
                                    <div className="fitment-fetch">
                                        <h4 className="fitment-section-title">
                                            Find Vehicles Automatically
                                        </h4>
                                        <button
                                            type="button"
                                            className="fitment-add-btn"
                                            onClick={startFetch}
                                            disabled={fetching || saving}
                                            aria-busy={fetching}
                                        >
                                            {fetching
                                                ? <Loader2 size={14} className="spin" />
                                                : <RefreshCw size={14} />}
                                            {fetching ? "Fetching..." : "Fetch Compatibility"}
                                        </button>
                                        <p
                                            className={`fitment-fetch-note${fetchMessage && !fetching ? ` fitment-fetch-note--${fetchMessage.tone}` : ""}`}
                                            role="status"
                                        >
                                            {fetchMessage
                                                ? fetchMessage.text
                                                : "Finds the vehicles on Boodmo and saves them to this part, for every store."}
                                        </p>
                                    </div>
                                )}
                            </div>
                        )}
                    </section>

                    {/* REVIEW PRODUCTS: stays loaded while hidden, so the tab shows the pending count */}
                    <section
                        className="fitment-block"
                        role="tabpanel"
                        id="fitment-panel-review"
                        aria-labelledby="fitment-tab-review"
                        hidden={tab !== "review"}
                    >
                        {canFetch ? (
                            <BoodmoReviewSection
                                storeId={CATALOGUE}
                                productItemId={productId}
                                reloadKey={reviewReload}
                                pendingOnly
                                onCountChange={(count) => setReviewCount(count ?? 0)}
                                onFitmentsChanged={reloadFits}
                            />
                        ) : (
                            <div className="fitment-empty">
                                Reviewing Boodmo rows needs the permission to manage vehicles.
                            </div>
                        )}
                    </section>
                </div>

                {/* ADD VEHICLE POPUP: the vehicle is added to the list, and saved with Save Fitment */}
                <Dialog
                    open={addOpen}
                    title="Add Vehicle"
                    onClose={closeAdd}
                    footer={
                        <>
                            <Button variant="secondary" onClick={closeAdd}>Cancel</Button>
                            <Button onClick={handleAdd} disabled={!canAdd}>
                                Add
                            </Button>
                        </>
                    }
                >
                    <FormField
                        label="Make"
                        as="select"
                        value={selectedMake}
                        onChange={(e) => setSelectedMake(e.target.value)}
                    >
                        <option value="">Select make</option>
                        {makes.map((m) => (
                            <option key={m.id} value={m.id}>{m.makeName}</option>
                        ))}
                    </FormField>
                    <FormField
                        label="Model"
                        as="select"
                        value={selectedModel}
                        onChange={(e) => setSelectedModel(e.target.value)}
                        disabled={!selectedMake || loadingModels}
                    >
                        <option value="">{loadingModels ? "Loading..." : "Select model"}</option>
                        {models.map((m) => (
                            <option key={m.id} value={m.id}>{m.modelName}</option>
                        ))}
                    </FormField>
                    <FormField
                        label="Year"
                        as="select"
                        value={selectedYear}
                        onChange={(e) => setSelectedYear(e.target.value)}
                        disabled={!selectedModel || loadingYears}
                    >
                        <option value="">{loadingYears ? "Loading..." : "Select year"}</option>
                        {years.map((y) => (
                            <option key={y} value={y}>{y}</option>
                        ))}
                    </FormField>
                    <FormField
                        label="Variant"
                        as="select"
                        value={selectedVariant}
                        onChange={(e) => setSelectedVariant(e.target.value)}
                        disabled={!selectedYear || loadingVariants}
                        error={isDuplicate ? "This variant is already added." : undefined}
                    >
                        <option value="">{loadingVariants ? "Loading..." : "Select variant"}</option>
                        {variants.map((v) => (
                            <option key={v.id} value={v.id}>{v.variantFullName || v.vehicleFullName}</option>
                        ))}
                    </FormField>
                </Dialog>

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
