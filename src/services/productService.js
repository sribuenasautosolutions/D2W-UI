import api from "./api";

/*
|--------------------------------------------------------------------------
| GET PRODUCTS BY VEHICLE VARIANT
|--------------------------------------------------------------------------
*/
export const getProductsByVariant =
    async (variantId, storeId) => {

        const response =
            await api.get(
                "/fitment/products",
                {
                    params: {
                        storeId,
                        variantId
                    }
                }
            );

        return response.data;
    };


export const getAllProducts =
    async (page = 0, size = 9, storeId) => {

        const response =
           await api.get(
    `/store-inventory/store/${storeId}`, {
        params: {
            page,
            size
        }
    }
);

        return response.data;
    };

/*
|--------------------------------------------------------------------------
| GET PRODUCT DETAILS
|--------------------------------------------------------------------------
*/

export const getInventoryDetails = async (inventoryId, storeId) => {

    const response = await api.get(
        "/store-inventory/product-details",
        {
            params: {
                storeId,
                inventoryId
            }
        }
    );

    return response.data;
};

/*
|--------------------------------------------------------------------------
| SEARCH PRODUCTS
|--------------------------------------------------------------------------
*/

export const searchProducts = async (text, storeId, signal) => {
    const response = await api.get(
        `/store-inventory/store/${storeId}/paged`,
        { params: { search: text, page: 0, size: 50, onlyAvailable: true }, signal }
    );
    return response.data.content || [];
};

export const getCompatibleVehicles =
    async (productId) => {

        const response =
           await api.get(
    "/fitment/product",
            {
                params: {
                    productId
                }
            }
        );

        return response.data;
    };

/*
|--------------------------------------------------------------------------
| GET PRODUCT BATCHES
|--------------------------------------------------------------------------
*/

export const getProductBatches =
    async (inventoryId, storeId) => {

        const response =
           await api.get(
    "/store-inventory/product-batches",
            {
                params: {
                    storeId,
                    inventoryId
                }
            }
        );

        return response.data;
    };