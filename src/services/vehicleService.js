import api from "./api";

/** Emission standards offered in the vehicle forms. `value` is the backend enum name. */
export const EMISSION_STANDARDS = [
    { value: "BS_III", label: "BS3" },
    { value: "BS_IV", label: "BS4" },
    { value: "BS_VI", label: "BS6" },
    { value: "BS_VI_PHASE_1", label: "BS6 Phase 1" },
    { value: "BS_VI_PHASE_2", label: "BS6 Phase 2" },
    { value: "EURO_5", label: "Euro 5" },
    { value: "EURO_6", label: "Euro 6" },
];

export const getAllMakes = async () => {
    const response = await api.get("/vehicle-makes");
    return response.data.data;
};

export const getModelsByMake = async (makeId) => {
    const response = await api.get(`/vehicle-models/by-make/${makeId}`);
    return response.data.data;
};
export const getYearsByModel = async (modelId) => {
    const response = await api.get(
        `/vehicle-generations/years?modelId=${modelId}`
    );
    return response.data.data;
};

export const getVariantsByModelAndYear = async (modelId, year) => {
    const response = await api.get(
        `/vehicle-generations/variants?modelId=${modelId}&year=${year}`
    );
    return response.data.data;
};

/** The similar variants of a "review required" answer, or null for any other error. */
export const getVariantReviewCandidates = (error) => {
    const { status, data } = error.response || {};
    const candidates = data?.details?.candidates;
    return status === 409 && data?.error === "Variant Review Required" && candidates?.length > 0
        ? candidates
        : null;
};

// export const getGenerationsByModel = async (modelId) => {
//     const response = await api.get(`/vehicle-generations/by-model/${modelId}`);
//     return response.data.data;
// };

// export const getVariantsByGeneration = async (generationId) => {
//     const response = await api.get(`/vehicle-variants/by-generation/${generationId}`);
//     return response.data.data;
// };