import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { useAuth } from "../auth/AuthContext";
import { OWNER_PLATFORM_SECTIONS } from "../config/navigationConfig";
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

const PLATFORM_PATHS = OWNER_PLATFORM_SECTIONS.flatMap((section) => section.items.map((item) => item.to));
const under = (pathname, path) => pathname === path || pathname.startsWith(`${path}/`);

/** Home, Organizations, Platform team, …: pages about the platform, even while a store is still selected. */
export const isPlatformPath = (pathname) => PLATFORM_PATHS.some((path) => under(pathname, path));

/** Fired with the store as detail when the owner has no daily work in it; OpenStoreDialog answers. */
export const NEEDS_ROLE_EVENT = "store:needs-role";

// Where "Back to Platform" returns to: the platform page the store was opened from.
const RETURN_KEY = "owner-store-return";
const rememberReturn = (path) => {
    try {
        if (path) sessionStorage.setItem(RETURN_KEY, path);
        else sessionStorage.removeItem(RETURN_KEY);
    } catch {
        // Without storage, Back to Platform goes to the organization's stores.
    }
};
const readReturn = () => {
    try {
        return sessionStorage.getItem(RETURN_KEY);
    } catch {
        return null;
    }
};

/** openStore(storeId), also for organization admins, and backToPlatform(organizationId) for the Platform Owner. */
export function useOwnerStoreSwitch() {
    const { user, switchActiveStore, accessibleStores } = useAuth();
    const isPlatformOwner = user?.platformOwner === true;
    const navigate = useNavigate();
    const { pathname, search } = useLocation();

    // The permissions are read before anything switches, so a store without daily work is never left open.
    const openStore = useCallback(
        async (storeId, { askForRole = true, store: storeHint = null } = {}) => {
            const id = Number(storeId);
            try {
                const response = await api.get("/users/me/permissions", { params: { storeId: id } });
                const list = Array.isArray(response.data) ? response.data : response.data?.permissions || [];
                const granted = list.map((p) => (typeof p === "string" ? p : p?.code)).filter(Boolean);
                // Switching from one store to another keeps the kind of page that is open, if allowed there.
                const samePage = STORE_HOMES.find(([code, path]) => under(pathname, path) && granted.includes(code))?.[1];
                const target = samePage || storeHomePath(granted);
                if (!target) {
                    if (askForRole && !isPlatformOwner) {
                        toast.error("You have no daily work in this store yet. Ask for a store role first.");
                    } else if (askForRole) {
                        const fromCache = (accessibleStores || []).find((s) => Number(s.id) === id);
                        const store = fromCache || (storeHint ? { ...storeHint, id } : { id });
                        window.dispatchEvent(new CustomEvent(NEEDS_ROLE_EVENT, { detail: store }));
                    }
                    return false;
                }
                if (isPlatformPath(pathname)) rememberReturn(pathname + search);
                await switchActiveStore(id);
                navigate(target);
                return true;
            } catch {
                toast.error("Could not load your permissions for that store.");
                return false;
            }
        },
        [isPlatformOwner, switchActiveStore, accessibleStores, navigate, pathname, search]
    );

    const backToPlatform = useCallback(
        async (organizationId) => {
            const stores = organizationId != null ? `/owner/organizations/${organizationId}/stores` : "/owner/platform-dashboard";
            navigate(readReturn() || stores);
            rememberReturn(null);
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
