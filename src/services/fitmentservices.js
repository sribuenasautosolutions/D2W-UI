import apiclient from "./apiclient";

/*
 * Item Fitment drawer. Fitment is stored per vehicle variant (product × variant).
 * Makes, models, years and variants come from productFitmentService
 * (/vehicle-makes, /vehicle-models, /vehicle-generations).
 */

/* Existing fits for a part: [{ fitmentId, variantId, make, model, year, variantFullName, ... }] */
export const fetchFitments = async (productId) => {
    const { data } = await apiclient.get("/fitment/product", {
        params: { productId },
    });
    return Array.isArray(data) ? data : [];
};

/* Apply drawer changes: add these variants, remove these existing fitments. */
export const saveFitmentChanges = async (productId, addVariantIds, removeFitmentIds) => {
    await apiclient.put(`/product-fitment/product/${productId}`, {
        addVariantIds,
        removeFitmentIds,
    });
};
