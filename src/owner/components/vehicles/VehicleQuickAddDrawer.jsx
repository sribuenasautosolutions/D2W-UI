import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Loader2, Plus } from "lucide-react";
import api from "../../../services/api";
import VehicleDrawer from "./VehicleDrawer";
import { showToast } from "./VehicleToast";
import VariantReviewDialog from "./VariantReviewDialog";
import { EMISSION_STANDARDS, getVariantReviewCandidates } from "../../../services/vehicleService";
import { findOrCreateUnnamedGeneration } from "../../../services/unnamedGeneration";

/* ---- Option lists ---- */
// The backend reads "Petrol CNG" as PETROL_CNG: spaces become underscores. A slash would be kept and refused.
const FUEL_TYPES = ["Petrol", "Diesel", "CNG", "Electric", "Hybrid", "LPG", "Petrol CNG", "Petrol LPG"];
const FUEL_LABELS = { "Petrol CNG": "Petrol/CNG", "Petrol LPG": "Petrol/LPG" };
const TRANSMISSIONS = ["Manual", "Automatic", "AMT", "CVT", "DCT", "iMT"];
const REGIONS = ["India", "Global", "Europe", "Middle East", "USA"];
const DOOR_OPTIONS = [2, 3, 4, 5];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MIN_YEAR = 1900;
const MAX_YEAR = 2099;

/** The option whose backend enum name is `enumName` (e.g. PETROL_CNG, MANUAL), or "" when none matches. */
const optionFor = (options, enumName) =>
    (enumName && options.find((option) => option.toUpperCase().replace(/[ .-]/g, "_") === enumName)) || "";

/** Lower case, no outer spaces, single inner spaces. */
const normalName = (value) => (value == null ? "" : String(value).trim().replace(/\s+/g, " ").toLowerCase());

/**
 * The combo value for a name passed in initialValues: the one existing item with exactly that name, "Create new" when
 * none has it, or null when the name is missing or several items have it (the user then chooses).
 */
const prefillChoice = (items, name, accept = () => true) => {
    const wanted = normalName(name);
    if (!wanted) return null;
    const named = items.filter((item) => normalName(item.name) === wanted);
    const found = named.filter(accept);
    if (found.length === 1) return found[0];
    if (named.length === 0) return { id: "__new__", name: String(name).trim().replace(/\s+/g, " "), __new: true };
    return null;
};

const text = (value) => (value == null ? "" : String(value));

/** The id in a save answer, or null. */
const savedId = (response) => response?.data?.data?.id ?? response?.data?.id ?? null;

/* ------------------------------------------------------------------
   Combo — typeahead that picks an existing item OR creates a new one.
   ------------------------------------------------------------------ */
function Combo({
    id,
    label,
    placeholder,
    value,
    onChange,
    items = [],
    loading = false,
    disabled = false,
    required = false,
    allowCreate = false,
    keepTyped = false, // leaving the field with an unpicked new name takes it as "Create new"
    emptyText = "No matches",
}) {
    const [query, setQuery] = useState("");
    const [open, setOpen] = useState(false);
    const [hi, setHi] = useState(0);
    const wrapRef = useRef(null);

    useEffect(() => {
        setQuery(value ? value.name : "");
    }, [value]);

    useEffect(() => {
        const onDocClick = (e) => {
            if (wrapRef.current && !wrapRef.current.contains(e.target)) {
                setOpen(false);
                if (!keepTyped) setQuery(value ? value.name : "");
            }
        };
        document.addEventListener("mousedown", onDocClick);
        return () => document.removeEventListener("mousedown", onDocClick);
    }, [value, keepTyped]);

    const trimmed = query.trim().toLowerCase();
    const selectedName = (value?.name || "").toLowerCase();
    const queryMatchesSelected = trimmed === selectedName;

    const matches = trimmed
        ? items.filter((it) => it.name.toLowerCase().includes(trimmed))
        : [];

    const exactMatch = items.find((it) => it.name.toLowerCase() === trimmed);
    const showCreate = allowCreate && trimmed.length > 0 && !exactMatch;

    const options = showCreate
        ? [...matches, { id: "__new__", name: query.trim(), __new: true }]
        : matches;

    const showMenu = open && !disabled && trimmed.length > 0 && !queryMatchesSelected;

    const pick = (item) => {
        onChange(item);
        setOpen(false);
    };

    const onKeyDown = (e) => {
        if (!showMenu) return;
        if (e.key === "ArrowDown") {
            e.preventDefault();
            setHi((h) => Math.min(h + 1, options.length - 1));
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setHi((h) => Math.max(h - 1, 0));
        } else if (e.key === "Enter") {
            e.preventDefault();
            const picked = options[hi];
            if (picked) pick(picked);
        } else if (e.key === "Escape") {
            setOpen(false);
        }
    };

    const onBlur = () => {
        if (keepTyped && !value && query.trim()) pick({ id: "__new__", name: query.trim(), __new: true });
    };

    const handleInput = (e) => {
        const text = e.target.value;
        setQuery(text);
        setOpen(true);
        setHi(0);

        const lower = text.trim().toLowerCase();
        if (!lower) {
            onChange(null);
            return;
        }
        const exact = items.find((it) => it.name.toLowerCase() === lower);
        if (exact) onChange(exact);
        else onChange(null);
    };

    return (
        <div className="vm-field vm-ac" ref={wrapRef}>
            <label className="vm-label" htmlFor={id}>
                {label} {required && <span className="vm-req">*</span>}
            </label>

            <div className="vm-ac__wrap">
                <input
                    id={id}
                    type="text"
                    autoComplete="off"
                    className="vm-input vm-ac__input"
                    placeholder={placeholder}
                    value={query}
                    disabled={disabled}
                    onChange={handleInput}
                    onFocus={() => setOpen(true)}
                    onKeyDown={onKeyDown}
                    onBlur={onBlur}
                />

                {loading ? (
                    <Loader2 size={14} className="vm-ac__spin" />
                ) : (
                    !disabled && <ChevronDown size={14} className="vm-ac__caret" />
                )}

                {showMenu && (
                    <div className="vm-ac__menu" role="listbox">
                        {loading ? (
                            <div className="vm-ac__empty">Loading…</div>
                        ) : options.length === 0 ? (
                            <div className="vm-ac__empty">{emptyText}</div>
                        ) : (
                            options.slice(0, 60).map((item, i) => (
                                <button
                                    key={`${item.id}_${i}`}
                                    type="button"
                                    role="option"
                                    aria-selected={i === hi}
                                    className={
                                        "vm-ac__item" +
                                        (i === hi ? " is-hi" : "") +
                                        (item.__new ? " is-new" : "")
                                    }
                                    onMouseEnter={() => setHi(i)}
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => pick(item)}
                                >
                                    {item.__new ? (
                                        <>
                                            <Plus size={12} />
                                            <span>Create new: "{item.name}"</span>
                                        </>
                                    ) : (
                                        <>
                                            <span>{item.name}</span>
                                            {value?.id === item.id && <Check size={13} />}
                                        </>
                                    )}
                                </button>
                            ))
                        )}
                    </div>
                )}
            </div>

            {value?.__new && (
                <span className="vm-ac__hint">New — will be created when you save</span>
            )}
        </div>
    );
}

/* ------------------------------------------------------------------
   Quick Add Vehicle drawer — full form, 3-column layout
   ------------------------------------------------------------------ */
/**
 * Optional, for the Boodmo review screen; other screens leave them out:
 * - initialValues prefills the form: { makeName, modelName, generationName, generationNumber, facelift, variantName,
 *   variantType, engineCapacity, engineCode, fuel, transmission, powerHp, startYear, startMonth, endYear, endMonth },
 *   with fuel and transmission as backend enum names. Missing values leave the field empty. A make, model or generation
 *   name selects the one existing entry with exactly that name (a generation also needs the same facelift flag), offers
 *   "Create new" when none has it, and stays empty when several do. Pass a stable object.
 * - onSaved(variantId) receives the new variant's id (null if the answer had none).
 * - onUseExistingVariant(variantId) adds "Use this variant" to the similar-variants dialog.
 */
function VehicleQuickAddDrawer({ open, onClose, onSaved, initialValues, onUseExistingVariant }) {
    const [makes, setMakes] = useState([]);
    const [models, setModels] = useState([]);
    const [generations, setGenerations] = useState([]);
    const [variants, setVariants] = useState([]);

    const [makesLoading, setMakesLoading] = useState(false);
    const [modelsLoading, setModelsLoading] = useState(false);
    const [generationsLoading, setGenerationsLoading] = useState(false);
    const [variantsLoading, setVariantsLoading] = useState(false);

    const [make, setMake] = useState(null);
    const [model, setModel] = useState(null);
    const [generation, setGeneration] = useState(null);

    // Generation details
    const [generationNumber, setGenerationNumber] = useState("");
    const [bodyType, setBodyType] = useState("");
    const [productionStartYear, setProductionStartYear] = useState("");
    const [productionEndYear, setProductionEndYear] = useState("");
    const [facelift, setFacelift] = useState(false);

    // Variant details
    const [variantName, setVariantName] = useState("");
    const [doors, setDoors] = useState("");
    const [variantStartYear, setVariantStartYear] = useState("");
    const [variantEndYear, setVariantEndYear] = useState("");
    const [fuelType, setFuelType] = useState("");
    const [transmission, setTransmission] = useState("");
    const [variantType, setVariantType] = useState("");
    const [startMonth, setStartMonth] = useState("");
    const [endMonth, setEndMonth] = useState("");
    const [enginePowerHp, setEnginePowerHp] = useState("");
    const [engineCode, setEngineCode] = useState("");
    const [engineCapacity, setEngineCapacity] = useState("");
    const [emissionStandard, setEmissionStandard] = useState("");
    const [chassisCode, setChassisCode] = useState("");
    const [vinPrefix, setVinPrefix] = useState("");
    const [region, setRegion] = useState("");
    // Names from initialValues still to be matched, level by level; cleared once the user picks by hand.
    const pendingNames = useRef({});

    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState("");
    const [review, setReview] = useState(null); // { payload, candidates } while similar variants need a decision

    /* ---------- Reset ---------- */
    useEffect(() => {
        if (!open) return;
        setMake(null);
        setModel(null);
        setGeneration(null);
        setModels([]);
        setGenerations([]);
        setVariants([]);
        setBodyType("");
        setProductionStartYear("");
        setProductionEndYear("");
        const start = initialValues || {};
        pendingNames.current = {
            make: start.makeName,
            model: start.modelName,
            generation: start.generationName,
            facelift: Boolean(start.facelift),
        };
        setGenerationNumber(text(start.generationNumber));
        setFacelift(Boolean(start.facelift));
        setVariantName(text(start.variantName));
        setDoors("");
        setVariantStartYear(start.startYear != null ? String(start.startYear) : "");
        setVariantEndYear(start.endYear != null ? String(start.endYear) : "");
        setFuelType(optionFor(FUEL_TYPES, start.fuel));
        setTransmission(optionFor(TRANSMISSIONS, start.transmission));
        setVariantType(text(start.variantType));
        setStartMonth(text(start.startMonth));
        setEndMonth(text(start.endMonth));
        setEnginePowerHp(text(start.powerHp));
        setEngineCode(start.engineCode || "");
        setEngineCapacity(start.engineCapacity || "");
        setEmissionStandard("");
        setChassisCode("");
        setVinPrefix("");
        setRegion("");
        setSaveError("");
        setReview(null);
    }, [open, initialValues]);

    /* ---------- Prefill from initialValues ---------- */
    // Each level is matched when its list arrives. A "Create new" level makes the levels below new as well, since they
    // cannot exist yet. A missing or ambiguous name stops the chain there.
    const newChoice = (name) => (normalName(name) ? { id: "__new__", name: String(name).trim().replace(/\s+/g, " "), __new: true } : null);

    const prefillGeneration = (list) => {
        const names = pendingNames.current;
        pendingNames.current = {};
        if (names.generation) setGeneration(prefillChoice(list, names.generation, (g) => g.facelift === names.facelift));
    };

    const prefillModel = (list) => {
        const names = pendingNames.current;
        if (!names.model) {
            pendingNames.current = {};
            return;
        }
        const choice = prefillChoice(list, names.model);
        setModel(choice);
        if (!choice) pendingNames.current = {};
        else if (choice.__new) {
            setGeneration(newChoice(names.generation));
            pendingNames.current = {};
        }
    };

    const prefillMake = (list) => {
        const names = pendingNames.current;
        if (!names.make) {
            pendingNames.current = {};
            return;
        }
        const choice = prefillChoice(list, names.make);
        setMake(choice);
        if (!choice) pendingNames.current = {};
        else if (choice.__new) {
            const model = newChoice(names.model);
            setModel(model);
            setGeneration(model ? newChoice(names.generation) : null);
            pendingNames.current = {};
        }
    };

    /* ---------- Loads ---------- */
    useEffect(() => {
        if (!open) return;
        setMakesLoading(true);
        api
            .get("/vehicle-makes")
            .then((r) => {
                const raw = r.data?.data ?? r.data?.content ?? r.data ?? [];
                const list = raw.map((m) => ({
                    id: m.id,
                    name: m.makeName ?? m.name ?? `Make ${m.id}`,
                }));
                setMakes(list);
                prefillMake(list);
            })
            .catch(() => showToast("Failed to load makes", "error"))
            .finally(() => setMakesLoading(false));
    }, [open]);

    useEffect(() => {
        if (!make || make.__new) {
            setModels([]);
            return;
        }
        setModelsLoading(true);
        api
            .get(`/vehicle-models/by-make/${make.id}`)
            .then((r) => {
                const raw = r.data?.data ?? r.data?.content ?? r.data ?? [];
                const list = raw.map((m) => ({
                    id: m.id,
                    name: m.modelName ?? m.name ?? `Model ${m.id}`,
                }));
                setModels(list);
                prefillModel(list);
            })
            .catch(() => showToast("Failed to load models", "error"))
            .finally(() => setModelsLoading(false));
    }, [make]);

    useEffect(() => {
        if (!model || model.__new) {
            setGenerations([]);
            return;
        }
        setGenerationsLoading(true);
        api
            .get(`/vehicle-generations/by-model/${model.id}`)
            .then((r) => {
                const raw = r.data?.data ?? r.data?.content ?? r.data ?? [];
                // A generation without a name cannot be picked: leave the field empty for it.
                const list = raw.filter((g) => String(g.generationName ?? "").trim()).map((g) => ({
                    id: g.id,
                    name:
                        g.generationName ??
                        g.name ??
                        g.title ??
                        `Generation ${g.id}`,
                    facelift: Boolean(g.facelift),
                }));
                setGenerations(list);
                prefillGeneration(list);
            })
            .catch(() => showToast("Failed to load generations", "error"))
            .finally(() => setGenerationsLoading(false));
    }, [model]);

    useEffect(() => {
        if (!generation || generation.__new) {
            setVariants([]);
            return;
        }
        setVariantsLoading(true);
        api
            .get(`/vehicle-variants/by-generation/${generation.id}`)
            .then((r) => {
                const raw = r.data?.data ?? r.data?.content ?? r.data ?? [];
                setVariants(
                    raw.filter((v) => v.variantName).map((v) => ({
                        id: v.id,
                        name: v.variantName ?? v.name ?? `Variant ${v.id}`,
                    }))
                );
            })
            .catch(() => setVariants([]))
            .finally(() => setVariantsLoading(false));
    }, [generation]);

    // Without a generation, the details are saved in a generation without a name.
    const isNewGeneration = !generation || generation.__new === true;

    /* ---------- Save ---------- */
    const canSave = Boolean(make && model) && !saving;

    const finishSave = (variantId = null) => {
        setReview(null);
        showToast("Vehicle added", "success");
        onSaved?.(variantId);
        onClose();
    };

    const handleSave = async () => {
        if (!canSave) return;
        setSaving(true);
        setSaveError("");

        try {
            /* 1. Make */
            let makeId = make.id;
            if (make.__new) {
                const r = await api.post("/vehicle-makes", { makeName: make.name });
                makeId = r.data?.data?.id ?? r.data?.id;
            }

            /* 2. Model */
            let modelId = model.id;
            if (model.__new) {
                const r = await api.post("/vehicle-models", {
                    modelName: model.name,
                    vehicleMake: { id: String(makeId) },
                });
                modelId = r.data?.data?.id ?? r.data?.id;
            }

            /* 3. Generation */
            let generationId = generation?.id;
            if (!generation) {
                generationId = await findOrCreateUnnamedGeneration(modelId, {
                    generationNumber: generationNumber.trim() || null,
                    bodyType: bodyType.trim() || null,
                    productionStartYear: productionStartYear || null,
                    productionEndYear: productionEndYear || null,
                    facelift,
                });
            } else if (generation.__new) {
                const genPayload = {
                    generationName: generation.name,
                    vehicleModel: { id: String(modelId) },
                };
                if (generationNumber.trim()) genPayload.generationNumber = generationNumber.trim();
                if (bodyType.trim()) genPayload.bodyType = bodyType.trim();
                if (productionStartYear) genPayload.productionStartYear = String(productionStartYear);
                if (productionEndYear) genPayload.productionEndYear = String(productionEndYear);
                genPayload.facelift = facelift;

                const r = await api.post("/vehicle-generations", genPayload);
                generationId = r.data?.data?.id ?? r.data?.id;
            }

            /* 4. Variant */
            const variantPayload = {
                variantName: variantName.trim() || null,
                vehicleGeneration: { id: String(generationId) },
            };
            if (doors) variantPayload.doors = doors;
            if (variantStartYear) variantPayload.variantStartYear = String(variantStartYear);
            if (variantEndYear) variantPayload.variantEndYear = String(variantEndYear);
            if (fuelType) variantPayload.fuelType = fuelType;
            if (transmission) variantPayload.transmission = transmission;
            if (variantType.trim()) variantPayload.variantType = variantType.trim();
            if (startMonth) variantPayload.variantStartMonth = startMonth;
            if (endMonth) variantPayload.variantEndMonth = endMonth;
            if (enginePowerHp) variantPayload.enginePowerHp = enginePowerHp;
            if (engineCode.trim()) variantPayload.engineCode = engineCode.trim();
            if (engineCapacity.trim()) variantPayload.engineCapacity = engineCapacity.trim();
            variantPayload.emissionStandard = emissionStandard || null;
            if (chassisCode.trim()) variantPayload.chassisCode = chassisCode.trim();
            if (vinPrefix.trim()) variantPayload.vinPrefix = vinPrefix.trim();
            if (region) variantPayload.region = region;

            let created;
            try {
                created = await api.post("/vehicle-variants", variantPayload);
            } catch (error) {
                const candidates = getVariantReviewCandidates(error);
                if (!candidates) throw error;
                // Make, model and generation are saved by now; the review saves only the variant.
                setReview({ payload: variantPayload, candidates });
                return;
            }

            finishSave(savedId(created));
        } catch (error) {
            const message =
                error.response?.data?.errors?.join(", ") ||
                error.response?.data?.message ||
                error.message ||
                "Error adding vehicle";
            setSaveError(message);
            showToast(message, "error");
        } finally {
            setSaving(false);
        }
    };

    return (
        <>
        <VehicleDrawer
            open={open}
            size="wide"
            eyebrow="Quick Add"
            onClose={onClose}
            title="Add Vehicle"
            description="Only make and model are required. Fill in what you know."
            footer={
                <>
                    <button
                        className="vm-btn vm-btn-secondary"
                        onClick={onClose}
                        disabled={saving}
                    >
                        Cancel
                    </button>
                    <button
                        className="vm-btn vm-btn-primary"
                        onClick={handleSave}
                        disabled={!canSave}
                    >
                        {saving ? "Adding…" : "Add Vehicle"}
                    </button>
                </>
            }
        >
            <div className="vm-grid-1">

                {/* ================= HIERARCHY ================= */}
                <div className="vm-divider">Vehicle hierarchy</div>

                <div className="vm-grid-3">
                    <Combo
                        id="quick-make"
                        label="Make"
                        required
                        allowCreate
                        placeholder="Type or create…"
                        value={make}
                        onChange={(v) => {
                            pendingNames.current = {};
                            setMake(v);
                            setModel(null);
                            setGeneration(null);
                        }}
                        items={makes}
                        loading={makesLoading}
                        emptyText="No makes"
                    />

                    <Combo
                        id="quick-model"
                        label="Model"
                        required
                        allowCreate
                        placeholder={make ? "Type or create…" : "Pick make first"}
                        value={model}
                        onChange={(v) => {
                            pendingNames.current = {};
                            setModel(v);
                            setGeneration(null);
                        }}
                        items={models}
                        loading={modelsLoading}
                        disabled={!make}
                        emptyText="No models"
                    />

                    <Combo
                        id="quick-generation"
                        label="Generation"
                        allowCreate
                        keepTyped
                        placeholder={model ? "Type or create…" : "Pick model first"}
                        value={generation}
                        onChange={(v) => {
                            pendingNames.current = {};
                            setGeneration(v);
                            setVariantName("");
                        }}
                        items={generations}
                        loading={generationsLoading}
                        disabled={!model}
                        emptyText="No generations"
                    />
                </div>

                {/* ================= GENERATION DETAILS ================= */}
                <div className="vm-divider">
                    Generation details
                    {generation && !isNewGeneration && (
                        <span className="vm-divider__note">— editing existing</span>
                    )}
                </div>

                <div className="vm-grid-3">
                    <div className="vm-field">
                        <label className="vm-label" htmlFor="gen-number">
                            Generation number
                        </label>
                        <input
                            id="gen-number"
                            type="text"
                            className="vm-input vm-mono"
                            placeholder="e.g. 5"
                            value={generationNumber}
                            onChange={(e) => setGenerationNumber(e.target.value)}
                            disabled={!isNewGeneration}
                        />
                    </div>

                    <div className="vm-field">
                        <label className="vm-label" htmlFor="gen-body">
                            Body type
                        </label>
                        <input
                            id="gen-body"
                            type="text"
                            className="vm-input"
                            placeholder="e.g. Hatchback"
                            value={bodyType}
                            onChange={(e) => setBodyType(e.target.value)}
                            disabled={!isNewGeneration}
                        />
                    </div>

                    <div className="vm-field">
                        <label className="vm-label" htmlFor="gen-facelift">
                            Facelift
                        </label>
                        <label className="vm-checkbox-row vm-checkbox-row--inline">
                            <input
                                id="gen-facelift"
                                type="checkbox"
                                checked={facelift}
                                onChange={(e) => setFacelift(e.target.checked)}
                                disabled={!isNewGeneration}
                            />
                            Facelift version
                        </label>
                    </div>
                </div>

                <div className="vm-grid-3">
                    <div className="vm-field">
                        <label className="vm-label" htmlFor="gen-start">
                            Production start year
                        </label>
                        <input
                            id="gen-start"
                            type="number"
                            min={MIN_YEAR}
                            max={MAX_YEAR}
                            className="vm-input vm-mono"
                            placeholder="e.g. 2020"
                            value={productionStartYear}
                            onChange={(e) => setProductionStartYear(e.target.value)}
                            disabled={!isNewGeneration}
                        />
                    </div>

                    <div className="vm-field">
                        <label className="vm-label" htmlFor="gen-end">
                            Production end year
                        </label>
                        <input
                            id="gen-end"
                            type="number"
                            min={MIN_YEAR}
                            max={MAX_YEAR}
                            className="vm-input vm-mono"
                            placeholder="e.g. 2024"
                            value={productionEndYear}
                            onChange={(e) => setProductionEndYear(e.target.value)}
                            disabled={!isNewGeneration}
                        />
                    </div>

                    <div />
                </div>

                {/* ================= VARIANT DETAILS ================= */}
                <div className="vm-divider">Variant details</div>

                <div className="vm-grid-3">
                    <div className="vm-field vm-ac">
                        <label className="vm-label" htmlFor="variant-name">
                            Variant name
                        </label>
                        <input
                            id="variant-name"
                            type="text"
                            className="vm-input"
                            placeholder="e.g. ZXI+ AMT"
                            value={variantName}
                            onChange={(e) => setVariantName(e.target.value)}
                        />
                        {generation && variants.length > 0 && (
                            <div className="vm-ac__chips">
                                {variants.slice(0, 6).map((v) => (
                                    <button
                                        key={v.id}
                                        type="button"
                                        className="vm-ac__chip"
                                        onClick={() => setVariantName(v.name)}
                                    >
                                        {v.name}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="vm-field">
                        <label className="vm-label" htmlFor="doors">Doors</label>
                        <select
                            id="doors"
                            className="vm-select"
                            value={doors}
                            onChange={(e) => setDoors(e.target.value)}
                        >
                            <option value="">Select</option>
                            {DOOR_OPTIONS.map((d) => (
                                <option key={d} value={d}>{d} doors</option>
                            ))}
                        </select>
                    </div>

                    <div className="vm-field">
                        <label className="vm-label" htmlFor="region">Region</label>
                        <select
                            id="region"
                            className="vm-select"
                            value={region}
                            onChange={(e) => setRegion(e.target.value)}
                        >
                            <option value="">Select</option>
                            {REGIONS.map((r) => (
                                <option key={r} value={r}>{r}</option>
                            ))}
                        </select>
                    </div>
                </div>

                <div className="vm-grid-3">
                    <div className="vm-field">
                        <label className="vm-label" htmlFor="variant-start">
                            Start year
                        </label>
                        <input
                            id="variant-start"
                            type="number"
                            min={MIN_YEAR}
                            max={MAX_YEAR}
                            className="vm-input vm-mono"
                            placeholder="e.g. 2021"
                            value={variantStartYear}
                            onChange={(e) => setVariantStartYear(e.target.value)}
                        />
                    </div>

                    <div className="vm-field">
                        <label className="vm-label" htmlFor="variant-end">
                            End year
                        </label>
                        <input
                            id="variant-end"
                            type="number"
                            min={MIN_YEAR}
                            max={MAX_YEAR}
                            className="vm-input vm-mono"
                            placeholder="e.g. 2024"
                            value={variantEndYear}
                            onChange={(e) => setVariantEndYear(e.target.value)}
                        />
                    </div>

                    <div className="vm-field">
                        <label className="vm-label" htmlFor="fuel">Fuel type</label>
                        <select
                            id="fuel"
                            className="vm-select"
                            value={fuelType}
                            onChange={(e) => setFuelType(e.target.value)}
                        >
                            <option value="">Select</option>
                            {FUEL_TYPES.map((f) => (
                                <option key={f} value={f}>{FUEL_LABELS[f] || f}</option>
                            ))}
                        </select>
                    </div>
                </div>

                <div className="vm-grid-3">
                    <div className="vm-field">
                        <label className="vm-label" htmlFor="variant-start-month">Start month</label>
                        <select id="variant-start-month" className="vm-select" value={startMonth} onChange={(e) => setStartMonth(e.target.value)}>
                            <option value="">Select</option>
                            {MONTHS.map((name, index) => (
                                <option key={name} value={index + 1}>{name}</option>
                            ))}
                        </select>
                    </div>

                    <div className="vm-field">
                        <label className="vm-label" htmlFor="variant-end-month">End month</label>
                        <select id="variant-end-month" className="vm-select" value={endMonth} onChange={(e) => setEndMonth(e.target.value)}>
                            <option value="">Select</option>
                            {MONTHS.map((name, index) => (
                                <option key={name} value={index + 1}>{name}</option>
                            ))}
                        </select>
                    </div>

                    <div className="vm-field">
                        <label className="vm-label" htmlFor="variant-power">Engine power (HP)</label>
                        <input
                            id="variant-power"
                            type="number"
                            min="0"
                            step="0.01"
                            className="vm-input vm-mono"
                            placeholder="e.g. 74"
                            value={enginePowerHp}
                            onChange={(e) => setEnginePowerHp(e.target.value)}
                        />
                    </div>
                </div>

                <div className="vm-grid-3">
                    <div className="vm-field">
                        <label className="vm-label" htmlFor="transmission">Transmission</label>
                        <select
                            id="transmission"
                            className="vm-select"
                            value={transmission}
                            onChange={(e) => setTransmission(e.target.value)}
                        >
                            <option value="">Select</option>
                            {TRANSMISSIONS.map((t) => (
                                <option key={t} value={t}>{t}</option>
                            ))}
                        </select>
                    </div>

                    <div className="vm-field">
                        <label className="vm-label" htmlFor="variant-type">Variant type</label>
                        <input
                            id="variant-type"
                            type="text"
                            maxLength={50}
                            className="vm-input"
                            placeholder="e.g. TYPE 1"
                            value={variantType}
                            onChange={(e) => setVariantType(e.target.value)}
                        />
                    </div>

                    <div className="vm-field">
                        <label className="vm-label" htmlFor="engine-code">Engine code</label>
                        <input
                            id="engine-code"
                            type="text"
                            className="vm-input vm-mono"
                            placeholder="e.g. K12N"
                            value={engineCode}
                            onChange={(e) => setEngineCode(e.target.value)}
                        />
                    </div>
                </div>

                <div className="vm-grid-3">
                    <div className="vm-field">
                        <label className="vm-label" htmlFor="engine-capacity">Engine capacity</label>
                        <input
                            id="engine-capacity"
                            type="text"
                            className="vm-input vm-mono"
                            placeholder="e.g. 1197cc"
                            value={engineCapacity}
                            onChange={(e) => setEngineCapacity(e.target.value)}
                        />
                    </div>

                    <div className="vm-field">
                        <label className="vm-label" htmlFor="emission">Emission standard</label>
                        <select
                            id="emission"
                            className="vm-select"
                            value={emissionStandard}
                            onChange={(e) => setEmissionStandard(e.target.value)}
                        >
                            <option value="">Select</option>
                            {EMISSION_STANDARDS.map(({ value, label }) => (
                                <option key={value} value={value}>{label}</option>
                            ))}
                        </select>
                    </div>

                    <div className="vm-field">
                        <label className="vm-label" htmlFor="chassis">Chassis code</label>
                        <input
                            id="chassis"
                            type="text"
                            className="vm-input vm-mono"
                            placeholder="e.g. E210-AABDKW"
                            value={chassisCode}
                            onChange={(e) => setChassisCode(e.target.value)}
                        />
                    </div>
                </div>

                <div className="vm-grid-3">
                    <div className="vm-field">
                        <label className="vm-label" htmlFor="vin">VIN prefix</label>
                        <input
                            id="vin"
                            type="text"
                            className="vm-input vm-mono"
                            placeholder="e.g. MA3EJKD1S"
                            value={vinPrefix}
                            onChange={(e) => setVinPrefix(e.target.value)}
                        />
                    </div>

                    <div />
                    <div />
                </div>

            </div>

            {saveError && (
                <div className="vm-alert vm-alert-error" style={{ margin: "12px 0 0" }}>
                    <span className="vm-alert-icon"><span>!</span></span>
                    <span>{saveError}</span>
                </div>
            )}
        </VehicleDrawer>

        {review && (
            <VariantReviewDialog
                payload={review.payload}
                candidates={review.candidates}
                onClose={() => setReview(null)}
                onSaved={(response) => finishSave(savedId(response))}
                onUseExisting={
                    onUseExistingVariant
                        ? (variantId) => {
                              setReview(null);
                              onUseExistingVariant(variantId);
                              onClose();
                          }
                        : undefined
                }
            />
        )}
        </>
    );
}

export default VehicleQuickAddDrawer;