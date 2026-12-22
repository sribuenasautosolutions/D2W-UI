import api from "./api";

export const createLead = async (lead) => {
    const response = await api.post("/api/leads", lead);
    return response.data;
};

export const getLeads = async (
    page = 0,
    size = 10,
    sortBy = "createdAt",
    direction = "DESC",
    storeId = null
) => {
    const response = await api.get("/api/leads", {
        params: {
            page,
            size,
            sortBy,
            direction,
            ...(storeId ? { storeId } : {}),
        },
    });

    return response.data;
};

export const getLeadById = async (leadId) => {
    const response = await api.get(`/api/leads/${leadId}`);
    return response.data;
};

export const updateLead = async (leadId, leadData) => {
    const response = await api.put(
        `/api/leads/${leadId}`,
        leadData
    );

    return response.data;
};


/* ============================================================
   ACTIVE PROCUREMENT - LEAD ITEM APIs
   ============================================================ */

export const addProcurementItem = async (
    leadId,
    partNumber
) =>
    (
        await api.post(
            `/api/leads/${leadId}/items`,
            { partNumber }
        )
    ).data;

export const deleteLeadProcurementItem = async (
    leadId,
    itemId
) =>
    (
        await api.delete(
            `/api/leads/${leadId}/items/${itemId}`
        )
    ).data;

export const lookupLeadItemProduct = async (
    leadId,
    itemId,
    partNumber
) =>
    (
        await api.get(
            `/api/leads/${leadId}/items/${itemId}/product-lookup`,
            {
                params: {
                    partNumber,
                },
            }
        )
    ).data;

export const saveLeadItemProcurement = async (
    leadId,
    itemId,
    payload
) =>
    (
        await api.put(
            `/api/leads/${leadId}/items/${itemId}/procurement`,
            payload
        )
    ).data;


/* ============================================================
   LEGACY PROCUREMENT ROW APIs
   ============================================================ */

export const lookupProcurementProduct = async (
    leadId,
    partNumber
) =>
    (
        await api.get(
            `/api/leads/${leadId}/procurement/product-lookup`,
            {
                params: {
                    partNumber,
                },
            }
        )
    ).data;

export const saveProcurementRow = async (
    leadId,
    payload,
    rowId = null
) => {

    const url =
        `/api/leads/${leadId}/procurement/rows`;

    if (rowId == null) {
        return (
            await api.post(
                url,
                payload
            )
        ).data;
    }

    return (
        await api.put(
            `${url}/${rowId}`,
            payload
        )
    ).data;
};

/* ============================================================
   COMPLETE PROCUREMENT
   ============================================================ */

export const completeLeadProcurement = async (
    leadId
) => {

    const response = await api.put(
        `/api/leads/${leadId}/complete-procurement`
    );

    return response.data;
};


/* ============================================================
   PROCUREMENT TABLE
   ============================================================ */

export const saveLeadProcurementTable = async (
    leadId,
    payload
) => {

    const response = await api.put(
        `/api/leads/${leadId}/procurement`,
        payload
    );

    return response.data;
};

export const saveProcurementTable =
    saveLeadProcurementTable;


/* ============================================================
   PROFORMA
   ============================================================ */

/* ============================================================
   REOPEN PROCUREMENT
   ============================================================ */

export const reopenLeadProcurement = async (
    leadId
) => {

    const response = await api.put(
        `/api/leads/${leadId}/status`,
        null,
        {
            params: {
                status: "NEW",
            },
        }
    );

    return response.data;
};


/* ============================================================
   MARK LOST
   ============================================================ */

export const markLeadLost = async (
    leadId,
    reason
) => {

    const response = await api.put(
        `/api/leads/${leadId}/status`,
        null,
        {
            params: {
                status: "LOST",
                lostReason: reason,
            },
        }
    );

    return response.data;
};


/* ============================================================
   FOLLOW-UP ACTIVITIES
   ============================================================ */

export const createLeadFollowUpActivity = async (
    leadId,
    {
        customerResponseReason,
        nextFollowUpAt,
        activityType = "NOTE"
    }
) => {

    const response = await api.post(
        `/api/leads/${leadId}/follow-ups`,
        {
            customerResponseReason,
            nextFollowUpAt,
            activityType
        }
    );

    return response.data;
};

export const getLeadHistory = async leadId =>
    (await api.get(`/api/leads/${leadId}/history`)).data;

export const getLeadFollowUpActivities = async (
    leadId
) => {

    const response = await api.get(
        `/api/leads/${leadId}/follow-ups`
    );

    return response.data;
};


/* ============================================================
   LEAD STATUS - WON / LOST
   ============================================================ */

export const updateLeadStatus = async (
    leadId,
    status,
    lostReason = null
) => {

    const response = await api.put(
        `/api/leads/${leadId}/status`,
        null,
        {
            params: {
                status,
                ...(lostReason
                    ? {
                        lostReason,
                    }
                    : {}),
            },
        }
    );

    return response.data;
};


/* ============================================================
   CUSTOMER CHANGES
   ============================================================ */

export const submitLeadCustomerChanges = async (
    leadId,
    payload
) =>
    (
        await api.post(
            `/api/leads/${leadId}/customer-changes`,
            payload
        )
    ).data;

export const identifyCustomerRequirement = async (
    leadId,
    changeId,
    payload
) =>
    (
        await api.put(
            `/api/leads/${leadId}/customer-changes/${changeId}/procurement`,
            payload
        )
    ).data;


/* ============================================================
   ESTIMATION
   ============================================================ */

export const previewLeadEstimation = async (
    leadId,
    payload
) =>
    (
        await api.post(
            `/api/leads/${leadId}/estimations/preview`,
            payload
        )
    ).data;

export const createLeadEstimation = async (
    leadId,
    payload
) =>
    (
        await api.post(
            `/api/leads/${leadId}/estimations`,
            payload
        )
    ).data;

export const downloadLeadEstimation = async (
    leadId,
    estimationId
) => {

    try {

        return (
            await api.get(
                `/api/leads/${leadId}/estimations/${estimationId}/pdf`,
                {
                    responseType: "blob",
                }
            )
        ).data;

    } catch (error) {

        if (
            error.response?.data instanceof Blob
        ) {

            try {

                error.response.data =
                    JSON.parse(
                        await error.response.data.text()
                    );

            } catch {
                // Keep original error.
            }

        }

        throw error;
    }
};
export const previewLeadEstimationPdf = async (leadId, payload) => {
    try { return (await api.post(`/api/leads/${leadId}/estimations/preview/pdf`, payload, { responseType: "blob" })).data; }
    catch (error) {
        if (error.response?.data instanceof Blob) {
            try { error.response.data = JSON.parse(await error.response.data.text()); } catch { /* Keep original error. */ }
        }
        throw error;
    }
};

export const getLeadEstimations = async leadId => (await api.get(`/api/leads/${leadId}/estimations`)).data;
