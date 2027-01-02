import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import api from "../services/api";

const AuthContext = createContext(null);

function readStoredUser() {
    try {
        return JSON.parse(localStorage.getItem("user") || "null");
    } catch {
        return null;
    }
}

function normalizePermissions(list) {
    if (!list) return [];
    const items = Array.isArray(list)
        ? list
        : Array.isArray(list?.permissions)
        ? list.permissions
        : [];
    const normalized = items
        .map((p) => {
            if (typeof p === "string") return p.trim();
            if (p && typeof p === "object") {
                return (p.code || p.permissionCode || p.name || "").trim();
            }
            return "";
        })
        .filter(Boolean);
    return [...new Set(normalized)];
}

function writeStoredPermissions(nextPermissions) {
    const currentStored = readStoredUser();
    if (currentStored) {
        localStorage.setItem(
            "user",
            JSON.stringify({ ...currentStored, permissions: nextPermissions })
        );
    }
}

export function AuthProvider({ children }) {
    const [user, setUser] = useState(() => readStoredUser());
    const [activeStoreId, setActiveStoreId] = useState(() => {
        // P3 (M4): restore the previously selected store regardless of the legacy users.store_id;
        // validateSelectedStore() clears it once accessibleStores load if it is no longer authorized.
        if (!readStoredUser()) return null;
        const storedStoreId = localStorage.getItem("activeStoreId");
        return storedStoreId ? Number(storedStoreId) : null;
    });
    const [permissions, setPermissions] = useState(() =>
        normalizePermissions(readStoredUser()?.permissions)
    );
    const [permissionsLoading, setPermissionsLoading] = useState(false);
    const [platformScope, setPlatformScope] = useState(null);
    const [scopeLoading, setScopeLoading] = useState(() => {
        const initialUser = readStoredUser();
        return Boolean(initialUser && initialUser.platformOwner !== true);
    });
    const [accessibleStores, setAccessibleStores] = useState([]);
    const [storesLoading, setStoresLoading] = useState(() => Boolean(readStoredUser()));
    // Use refs for request versions to prevent stale async responses
    const refreshRequestId = useRef(0);
    const scopeRequestId = useRef(0);
    const storesRequestId = useRef(0);
    const activeStoreIdRef = useRef(activeStoreId);
    useEffect(() => {
        activeStoreIdRef.current = activeStoreId;
    }, [activeStoreId]);

    const logoutSession = useCallback(() => {
        // Revoke the refresh token on the server; signing out here never waits for the answer.
        const refreshToken = readStoredUser()?.refreshToken;
        if (refreshToken) {
            api.post("/users/logout", { refreshToken }).catch(() => {});
        }
        localStorage.removeItem("token");
        localStorage.removeItem("user");
        localStorage.removeItem("activeStoreId");
        setUser(null);
        setPermissions([]);
        setPermissionsLoading(false);
        setPlatformScope(null);
        setScopeLoading(false);
        setAccessibleStores([]);
        setStoresLoading(false);
        setActiveStoreId(null);
        activeStoreIdRef.current = null;
        refreshRequestId.current += 1;
        scopeRequestId.current += 1;
        storesRequestId.current += 1;
    }, []);

    useEffect(() => {
        const handleForcedLogout = () => {
            logoutSession();
        };
        window.addEventListener("auth:logout", handleForcedLogout);
        return () => window.removeEventListener("auth:logout", handleForcedLogout);
    }, [logoutSession]);

    const loginSession = useCallback((loginResponse) => {
        const nextPermissions = normalizePermissions(loginResponse?.permissions);
        const nextUser = {
            ...loginResponse,
            permissions: nextPermissions,
        };
        // P3 (M4): the legacy login storeId never selects the active store; the selection is
        // made from backend-authorized accessibleStores (auto-selected when exactly one exists).
        const nextStoreId = null;

        localStorage.setItem("user", JSON.stringify(nextUser));
        if (loginResponse?.token) {
            localStorage.setItem("token", loginResponse.token);
        }
        if (nextStoreId != null) {
            localStorage.setItem("activeStoreId", String(nextStoreId));
        } else {
            localStorage.removeItem("activeStoreId");
        }

        setUser(nextUser);
        setPermissions(nextPermissions);
        setPermissionsLoading(false);
        setPlatformScope(null);
        setScopeLoading(nextUser.platformOwner !== true);
        setAccessibleStores([]);
        setStoresLoading(true);
        setActiveStoreId(nextStoreId);
        activeStoreIdRef.current = nextStoreId;
        // Increment request IDs to invalidate any in-flight requests from previous session
        refreshRequestId.current += 1;
        scopeRequestId.current += 1;
        storesRequestId.current += 1;
    }, []);

    const refreshPermissions = useCallback(async (storeIdOverride, showLoading = false) => {
        if (!localStorage.getItem("user")) {
            setPermissions([]);
            setPermissionsLoading(false);
            return [];
        }

        // Capture a unique monotonic request ID and identity context
        const currentRequestId = ++refreshRequestId.current;
        const currentUser = readStoredUser();
        const currentStoreId = storeIdOverride !== undefined ? storeIdOverride : activeStoreIdRef.current;

        if (showLoading || !(currentUser?.permissions?.length > 0)) {
            setPermissionsLoading(true);
        }

        const targetStoreId = currentStoreId;
        try {
            const response = await api.get("/users/me/permissions", {
                params: targetStoreId != null ? { storeId: targetStoreId } : {},
            });
            // Only update state if this request is still the current one
            // and user identity and store context still match
            if (
                refreshRequestId.current === currentRequestId &&
                readStoredUser()?.userId === currentUser?.userId &&
                activeStoreIdRef.current === currentStoreId
            ) {
                const nextPermissions = normalizePermissions(response.data);
                setPermissions(nextPermissions);
                writeStoredPermissions(nextPermissions);
                return nextPermissions;
            }
            // Stale request - discard response
            return [];
        } catch (error) {
            // Only clear permissions if this request is still the current one
            // AND we don't have valid permissions from login
            if (refreshRequestId.current === currentRequestId) {
                const storedUser = readStoredUser();
                if (!storedUser?.permissions?.length) {
                    setPermissions([]);
                    writeStoredPermissions([]);
                }
            }
            throw error;
        } finally {
            if (refreshRequestId.current === currentRequestId) {
                setPermissionsLoading(false);
            }
        }
    }, []);

    useEffect(() => {
        if (user) {
            refreshPermissions().catch(() => {});
        }
    }, [user, refreshPermissions]);

    // After a store is added or switched on or off, so it can be opened without signing in again.
    // A Platform Admin's stores come from their scope instead.
    const reloadAccessibleStores = useCallback(async () => {
        if (platformScope?.authorized === true) return;
        const currentRequest = ++storesRequestId.current;
        try {
            const response = await api.get("/access-control/stores");
            if (storesRequestId.current === currentRequest && Array.isArray(response.data)) setAccessibleStores(response.data);
        } catch {
            // Keep the stores already known; the server still checks every request.
        }
    }, [platformScope]);

    const switchActiveStore = useCallback(async (storeId) => {
        const nextStoreId = storeId != null && storeId !== "" ? Number(storeId) : null;
        const currentUser = readStoredUser();
        const isPlatformAdminUser =
            currentUser?.platformOwner !== true && platformScope?.authorized === true;
        const authorizedStores = isPlatformAdminUser
            ? (platformScope?.stores || [])
            : accessibleStores;

        if (nextStoreId != null) {
            const isAuthorizedTarget = authorizedStores.some(
                (s) => Number(s.id) === nextStoreId
            );
            const canSwitchAnyStore =
                currentUser?.platformOwner === true &&
                (permissions.includes("STORES.UPDATE") || permissions.includes("STORES.VIEW"));
            if (!isAuthorizedTarget && !canSwitchAnyStore) {
                return permissions;
            }
        }

        setPermissionsLoading(true);
        setPermissions([]);
        writeStoredPermissions([]);
        setActiveStoreId(nextStoreId);
        activeStoreIdRef.current = nextStoreId;

        if (nextStoreId != null) {
            localStorage.setItem("activeStoreId", String(nextStoreId));
        } else {
            localStorage.removeItem("activeStoreId");
        }

        // The role names come with the stores: load them again together with the permissions.
        if (currentUser?.platformOwner !== true) reloadAccessibleStores();

        return refreshPermissions(nextStoreId, true);
    }, [accessibleStores, permissions, platformScope, refreshPermissions, reloadAccessibleStores]);

    const hasPermission = useCallback(
        (code) => Boolean(code) && permissions.includes(code),
        [permissions]
    );

    const hasAnyPermission = useCallback(
        (codes) => Array.isArray(codes) && codes.some((code) => permissions.includes(code)),
        [permissions]
    );

    const hasGlobalStoreManagementAuthority = useCallback(() => {
        return Boolean(user && (user.platformOwner === true || permissions.includes("STORES.UPDATE")));
    }, [user, permissions]);

    // P1 11.5: load Platform Admin scope (GET /platform-admins/me/scope) and backend-authorized
    // accessibleStores in a single coordinated effect so stale activeStoreId is cleared and
    // Platform Admins never rely on GET /access-control/stores (which may require ROLES.VIEW).
    useEffect(() => {
        if (!user) {
            setPlatformScope(null);
            setScopeLoading(false);
            setAccessibleStores([]);
            setStoresLoading(false);
            return undefined;
        }

        const currentScopeReq = ++scopeRequestId.current;
        const currentStoresReq = ++storesRequestId.current;
        const targetUserId = user.userId;
        let cancelled = false;

        const validateSelectedStore = (validList) => {
            const currentId = activeStoreIdRef.current;
            if (currentId != null && !validList.some((s) => Number(s.id) === Number(currentId))) {
                setActiveStoreId(null);
                activeStoreIdRef.current = null;
                localStorage.removeItem("activeStoreId");
                refreshPermissions(null, true).catch(() => {});
                return;
            }
            // P3 (M4): with no selection and exactly one authorized store, select it explicitly.
            if (currentId == null && validList.length === 1 && validList[0]?.id != null) {
                const onlyId = Number(validList[0].id);
                setActiveStoreId(onlyId);
                activeStoreIdRef.current = onlyId;
                localStorage.setItem("activeStoreId", String(onlyId));
                refreshPermissions(onlyId, true).catch(() => {});
            }
        };

        const fetchAuthorizedStores = async () => {
            setStoresLoading(true);
            try {
                const res = await api.get("/access-control/stores");
                if (cancelled || storesRequestId.current !== currentStoresReq || readStoredUser()?.userId !== targetUserId) {
                    return;
                }
                const list = Array.isArray(res.data) ? res.data : [];
                setAccessibleStores(list);
                validateSelectedStore(list);
            } catch {
                if (cancelled || storesRequestId.current !== currentStoresReq) {
                    return;
                }
                // 403 or empty failure never grants store access
                setAccessibleStores([]);
                validateSelectedStore([]);
            } finally {
                if (!cancelled && storesRequestId.current === currentStoresReq) {
                    setStoresLoading(false);
                }
            }
        };

        if (user.platformOwner === true) {
            setPlatformScope(null);
            setScopeLoading(false);
            fetchAuthorizedStores();
            return () => { cancelled = true; };
        }

        setScopeLoading(true);
        setStoresLoading(true);
        let scopeAuthorized = false;

        // Fire /access-control/stores in parallel with /platform-admins/me/scope
        // so store users don't pay a sequential round-trip on every page load.
        const parallelStoresPromise = api.get("/access-control/stores")
            .then((res) => {
                if (cancelled || scopeAuthorized || storesRequestId.current !== currentStoresReq || readStoredUser()?.userId !== targetUserId) {
                    return;
                }
                const list = Array.isArray(res.data) ? res.data : [];
                setAccessibleStores(list);
                validateSelectedStore(list);
                setStoresLoading(false);
            })
            .catch(() => {
                if (cancelled || scopeAuthorized || storesRequestId.current !== currentStoresReq) {
                    return;
                }
                setAccessibleStores([]);
                validateSelectedStore([]);
                setStoresLoading(false);
            });

        api.get("/platform-admins/me/scope")
            .then((response) => {
                if (cancelled || scopeRequestId.current !== currentScopeReq || readStoredUser()?.userId !== targetUserId) {
                    return;
                }
                const scopeData = response?.data || { authorized: false, organizations: [], stores: [] };
                setPlatformScope(scopeData);
                setScopeLoading(false);

                if (scopeData.authorized === true) {
                    scopeAuthorized = true;
                    const mappedStores = (scopeData.stores || []).map((s) => ({
                        id: s.id,
                        storeName: s.name,
                        storeCode: s.code,
                    }));
                    setAccessibleStores(mappedStores);
                    setStoresLoading(false);
                    validateSelectedStore(mappedStores);
                }
            })
            .catch(() => {
                void parallelStoresPromise;
                if (cancelled || scopeRequestId.current !== currentScopeReq || readStoredUser()?.userId !== targetUserId) {
                    return;
                }
                setPlatformScope(null);
                setScopeLoading(false);
            });

        return () => { cancelled = true; };
    }, [user, refreshPermissions]);

    const hasPlatformStoreReach = (platformScope?.stores?.length || 0) > 0;

    const value = useMemo(
        () => ({
            user,
            permissions,
            permissionsLoading,
            activeStoreId,
            hasPermission,
            hasAnyPermission,
            hasGlobalStoreManagementAuthority,
            platformScope,
            scopeLoading,
            accessibleStores,
            storesLoading,
            hasPlatformStoreReach,
            loginSession,
            logoutSession,
            refreshPermissions,
            switchActiveStore,
            reloadAccessibleStores,
        }),
        [
            user,
            permissions,
            permissionsLoading,
            activeStoreId,
            hasPermission,
            hasAnyPermission,
            hasGlobalStoreManagementAuthority,
            platformScope,
            scopeLoading,
            accessibleStores,
            storesLoading,
            hasPlatformStoreReach,
            loginSession,
            logoutSession,
            refreshPermissions,
            switchActiveStore,
            reloadAccessibleStores,
        ]
    );

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error("useAuth must be used within an AuthProvider");
    }
    return context;
}

export function useAuthState() {
    return useAuth();
}
