import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { useAuth } from "../auth/AuthContext";
import api from "../services/api";

/*
 * Platform Owner "Platform mode" and "Store mode".
 * Opening a store only selects it in AuthContext (switchActiveStore), which reloads the
 * permissions the backend grants in that store. Nothing here grants access: a store page still
 * needs its own permission, and the backend checks every request.
 */

// Organization names change rarely; keep the last list so the bar and sidebar do not flicker.
let organizationCache = { userId: null, list: [] };
const listeners = new Set();

/** Organization names for the Platform Owner (GET /access-control/organizations is owner-only). */
export function useOwnerOrganizations() {
    const { user } = useAuth();
    const isPlatformOwner = user?.platformOwner === true;
    const [list, setList] = useState(() => (organizationCache.userId === user?.userId ? organizationCache.list : []));

    useEffect(() => {
        if (!isPlatformOwner) return undefined;
        listeners.add(setList);
        api.get("/access-control/organizations")
            .then((response) => {
                const next = Array.isArray(response.data) ? response.data : [];
                organizationCache = { userId: user.userId, list: next };
                listeners.forEach((set) => set(next));
            })
            .catch(() => {
                // Stores are still listed, under their organization number.
            });
        return () => {
            listeners.delete(setList);
        };
    }, [isPlatformOwner, user?.userId]);

    return isPlatformOwner ? list : [];
}

// Same order as the store menu; every path's route guard asks for the permission next to it.
const STORE_HOMES = [
    ["DASHBOARD.VIEW", "/owner/dashboard"],
    ["INVENTORY.VIEW", "/owner/inventory"],
    ["SALES.VIEW", "/owner/sales"],
    ["PURCHASE_ORDERS.VIEW", "/owner/purchases"],
    ["VENDORS.VIEW", "/owner/purchases"],
    ["CUSTOMERS.VIEW", "/owner/customers"],
    ["REPORTS.VIEW", "/owner/reports"],
];

export function storeHomePath(permissions = []) {
    return STORE_HOMES.find(([code]) => permissions.includes(code))?.[1] || null;
}

/** openStore(storeId) and backToPlatform(organizationId) for the Platform Owner. */
export function useOwnerStoreSwitch() {
    const { switchActiveStore } = useAuth();
    const navigate = useNavigate();

    const openStore = useCallback(
        async (storeId) => {
            try {
                const granted = await switchActiveStore(Number(storeId));
                const path = storeHomePath(Array.isArray(granted) ? granted : []);
                if (path) navigate(path);
                else toast("This store is open, but your account has no daily-work permission in it.");
            } catch {
                toast.error("Could not load your permissions for that store.");
            }
        },
        [switchActiveStore, navigate]
    );

    const backToPlatform = useCallback(
        async (organizationId) => {
            navigate(organizationId != null ? `/owner/organizations/${organizationId}/stores` : "/owner/platform-dashboard");
            try {
                await switchActiveStore(null);
            } catch {
                // The platform pages do not depend on store permissions.
            }
        },
        [switchActiveStore, navigate]
    );

    return { openStore, backToPlatform };
}
