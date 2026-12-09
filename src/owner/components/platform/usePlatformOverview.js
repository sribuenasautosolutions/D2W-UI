import { useCallback, useEffect, useRef, useState } from "react";
import api from "../../../services/api";
import { listOrganizationsForScopes, listPlatformAdmins } from "../../../services/platformAdminService";

/**
 * Loads the Platform Owner overview from existing, Platform-Owner-authorized endpoints only:
 *   GET /access-control/organizations   organizations with quota limits and quota status
 *   GET /stores?size=1                  store totals (active, inactive, main stores, warehouses)
 *   GET /platform-admins?status=…&size=1  Platform Admin totals by status
 * Each source loads independently, so one failing endpoint shows its own error state instead of
 * blanking the page. Nothing here is computed from or substituted with sample data.
 */
const EMPTY = { status: "loading", data: null, error: "" };

const messageOf = (error, fallback) =>
    error?.response?.data?.message || (error?.response?.status === 403 ? "You do not have access to this data" : fallback);

export function usePlatformOverview() {
    const [organizations, setOrganizations] = useState(EMPTY);
    const [stores, setStores] = useState(EMPTY);
    const [admins, setAdmins] = useState(EMPTY);
    const requestSeq = useRef(0);

    const load = useCallback(() => {
        const seq = ++requestSeq.current;
        const current = () => seq === requestSeq.current;
        setOrganizations(EMPTY);
        setStores(EMPTY);
        setAdmins(EMPTY);

        listOrganizationsForScopes()
            .then((rows) => current() && setOrganizations({
                status: "ready",
                data: Array.isArray(rows) ? rows : [],
                error: "",
            }))
            .catch((error) => current() && setOrganizations({
                status: "error", data: null, error: messageOf(error, "Organizations could not be loaded"),
            }));

        api.get("/stores", { params: { page: 0, size: 1 } })
            .then((response) => {
                if (!current()) return;
                const page = response.data || {};
                setStores({
                    status: "ready",
                    data: {
                        total: Number(page.totalElements) || 0,
                        active: Number(page.activeStores) || 0,
                        inactive: Number(page.inactiveStores) || 0,
                        mainStores: Number(page.mainStores) || 0,
                        warehouses: Number(page.warehouses) || 0,
                    },
                    error: "",
                });
            })
            .catch((error) => current() && setStores({
                status: "error", data: null, error: messageOf(error, "Store totals could not be loaded"),
            }));

        Promise.all([
            listPlatformAdmins({ status: "ACTIVE", size: 1 }),
            listPlatformAdmins({ status: "SUSPENDED", size: 1 }),
        ])
            .then(([active, suspended]) => current() && setAdmins({
                status: "ready",
                data: {
                    active: Number(active?.totalElements) || 0,
                    suspended: Number(suspended?.totalElements) || 0,
                },
                error: "",
            }))
            .catch((error) => current() && setAdmins({
                status: "error", data: null, error: messageOf(error, "Platform Admins could not be loaded"),
            }));
    }, []);

    useEffect(() => {
        load();
        return () => {
            requestSeq.current += 1; // late responses after unmount are ignored
        };
    }, [load]);

    return { organizations, stores, admins, reload: load };
}

/** Quota usage for one organization (members counted as ACTIVE + SUSPENDED, stores as active). */
export const getOrganizationQuota = async (organizationId) =>
    (await api.get(`/access-control/organizations/${organizationId}/quotas`)).data;
