import api from "./api";

const same = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

/**
 * The id of the model's generation without a name that has exactly these details, created when there is none. It is used
 * for vehicles whose generation is not known. details: generationNumber, bodyType, productionStartYear,
 * productionEndYear and facelift, all optional.
 */
export async function findOrCreateUnnamedGeneration(modelId, details = {}) {
    const wanted = { ...details, facelift: Boolean(details.facelift) };
    const response = await api.get(`/vehicle-generations/by-model/${modelId}`);
    const found = (response.data?.data ?? []).find((g) =>
        !String(g.generationName ?? "").trim()
        && same(g.generationNumber, wanted.generationNumber)
        && same(g.bodyType, wanted.bodyType)
        && same(g.productionStartYear ?? g.gproductionStartYear ?? g.generationStartYear, wanted.productionStartYear)
        && same(g.productionEndYear ?? g.gproductionEndYear ?? g.generationEndYear, wanted.productionEndYear)
        && Boolean(g.facelift) === wanted.facelift);
    if (found) return found.id;

    const created = await api.post("/vehicle-generations", { ...wanted, vehicleModel: { id: String(modelId) } });
    return created.data?.data?.id ?? created.data?.id;
}
