import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import {
    Building2,
    ChevronLeft,
    ChevronRight,
    Eye,
    EyeOff,
    KeyRound,
    Mail,
    Pencil,
    Phone,
    Plus,
    Search,
    ShieldCheck,
    UserRound,
    Users,
    X,
    CheckCircle2,
    XCircle,
    Check,
    LoaderCircle,
    Power,
    MoreVertical,
    Lock,
    Trash2,
    UsersRound,
} from "lucide-react";
import api from "../../services/api";
import { useAuth } from "../../auth/AuthContext";
import { getActiveStoresCached } from "../../services/storeService";
import toast from "react-hot-toast";

const emptyForm = {
    name: "",
    email: "",
    confirmEmail: "",
    phone: "",
    password: "",
    roleId: "",
    storeId: "",
};

function apiErrorMessage(error, fallback) {
    const data = error.response?.data;
    if (typeof data === "string" && data.trim()) return data;
    if (data?.message) return data.message;
    if (Array.isArray(data?.errors) && data.errors.length) {
        return data.errors[0];
    }
    return fallback;
}

function apiFieldErrors(error) {
    const fieldErrors = error.response?.data?.fieldErrors;
    return fieldErrors && typeof fieldErrors === "object" ? fieldErrors : {};
}

function initials(name = "") {
    return (
        name
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((part) => part[0]?.toUpperCase())
            .join("") || "U"
    );
}

// Role display utilities - using configurable RBAC role names directly
function getRoleBadge(roleName = "") {
    const name = (roleName || "").toLowerCase();
    if (name.includes("super admin")) {
        return "bg-purple-50 text-purple-700 border-purple-200/80";
    }
    if (name.includes("manager") || name.includes("owner")) {
        return "bg-amber-50 text-amber-700 border-amber-200/80";
    }
    if (name.includes("cashier") || name.includes("billing") || name.includes("staff")) {
        return "bg-blue-50 text-blue-700 border-blue-200/80";
    }
    if (name.includes("sales")) {
        return "bg-emerald-50 text-emerald-700 border-emerald-200/80";
    }
    if (name.includes("procurement") || name.includes("inventory")) {
        return "bg-indigo-50 text-indigo-700 border-indigo-200/80";
    }
    return "bg-slate-100 text-slate-700 border-slate-200/80";
}

function getAvatarStyle(roleName = "") {
    const name = (roleName || "").toLowerCase();
    if (name.includes("super admin")) {
        return "bg-gradient-to-tr from-purple-600 to-indigo-600 text-white shadow-xs";
    }
    if (name.includes("manager") || name.includes("owner")) {
        return "bg-gradient-to-tr from-amber-500 to-orange-500 text-white shadow-xs";
    }
    if (name.includes("cashier") || name.includes("billing") || name.includes("staff")) {
        return "bg-gradient-to-tr from-blue-600 to-cyan-500 text-white shadow-xs";
    }
    if (name.includes("sales")) {
        return "bg-gradient-to-tr from-emerald-600 to-teal-500 text-white shadow-xs";
    }
    if (name.includes("procurement") || name.includes("inventory")) {
        return "bg-gradient-to-tr from-indigo-600 to-violet-500 text-white shadow-xs";
    }
    return "bg-gradient-to-tr from-slate-600 to-slate-700 text-white shadow-xs";
}

function getRoleIcon(roleName = "") {
    const name = (roleName || "").toLowerCase();
    if (name.includes("super admin")) {
        return ShieldCheck;
    }
    if (name.includes("manager") || name.includes("owner") || name.includes("procurement")) {
        return Building2;
    }
    if (name.includes("cashier") || name.includes("billing") || name.includes("staff")) {
        return KeyRound;
    }
    if (name.includes("sales")) {
        return UserRound;
    }
    return UserRound;
}

function getRoleDisplay(roleName = "") {
    if (roleName && roleName.trim()) {
        return roleName.trim();
    }
    return "User";
}

function PlatformUsersPage() {
    const { user: currentUser, hasPermission, hasAnyPermission, permissionsLoading } = useAuth();
    const isPlatformOwner = currentUser?.platformOwner === true;
    const navigate = useNavigate();
    // P1: platform user administration is Platform Owner-only; no role-name identity.
    const isPlatformSuperAdmin = isPlatformOwner;

    // Only Super Admin can access platform user management
    const canView = isPlatformSuperAdmin && hasPermission?.("EMPLOYEES.VIEW");
    const canCreateUser = isPlatformSuperAdmin && hasPermission?.("EMPLOYEES.CREATE");
    const canUpdateUser = isPlatformSuperAdmin && hasPermission?.("EMPLOYEES.UPDATE");
    const canManageRoles = isPlatformSuperAdmin && hasPermission?.("ROLES.ASSIGN");
    const canManageStoreAccess = isPlatformSuperAdmin && hasPermission?.("STORE_ACCESS.MANAGE");

    const [users, setUsers] = useState([]);
    const [selectedId, setSelectedId] = useState(null);
    const [detailsDrawerOpen, setDetailsDrawerOpen] = useState(false);
    const [actionMenuUserId, setActionMenuUserId] = useState(null);

    const [form, setForm] = useState({
        name: "",
        email: "",
        confirmEmail: "",
        phone: "",
        password: "",
        roleId: "",
        storeId: "",
    });
    const [editForm, setEditForm] = useState(null);
    const [editUser, setEditUser] = useState(null);

    const [search, setSearch] = useState("");
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(5);
    const [roleFilter, setRoleFilter] = useState("ALL");
    const [statusFilter, setStatusFilter] = useState("ALL");

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    const [createOpen, setCreateOpen] = useState(false);
    const [createError, setCreateError] = useState("");
    const [createFieldErrors, setCreateFieldErrors] = useState({});

    const [editError, setEditError] = useState("");
    const [editFieldErrors, setEditFieldErrors] = useState({});

    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const [changePassword, setChangePassword] = useState(false);
    const [showCreatePassword, setShowCreatePassword] = useState(false);
    const [showNewPassword, setShowNewPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);

    // Configurable role assignments
    const [assignOpen, setAssignOpen] = useState(false);
    const [assignUser, setAssignUser] = useState(null);
    const [assignments, setAssignments] = useState([]);
    const [allRoles, setAllRoles] = useState([]);
    const [availableRoles, setAvailableRoles] = useState([]);
    const [assignUserStores, setAssignUserStores] = useState([]);
    const [selectedRoleId, setSelectedRoleId] = useState("");
    const [selectedAssignStoreId, setSelectedAssignStoreId] = useState("");
    const [assignLoading, setAssignLoading] = useState(false);
    const [assignSaving, setAssignSaving] = useState(false);
    const [assignError, setAssignError] = useState("");
    const [assignSuccess, setAssignSuccess] = useState("");

    // Close 3-dots menu on window click
    useEffect(() => {
        const handleOutsideClick = () => setActionMenuUserId(null);
        window.addEventListener("click", handleOutsideClick);
        return () => window.removeEventListener("click", handleOutsideClick);
    }, []);

    const updateField = (field, value) => {
        setForm((current) => ({
            ...current,
            [field]: value,
        }));

        setCreateFieldErrors((current) => {
            if (!current[field]) return current;
            const next = { ...current };
            delete next[field];
            return next;
        });
    };

    const loadUsers = async () => {
        const response = await api.get("/users");
        const data = Array.isArray(response.data) ? response.data : [];
        // Filter for platform-level users (SYSTEM-scope roles or no store)
        const platformUsers = data.filter(user => {
            // Platform users have SYSTEM-scope roles (storeId is null)
            return user.storeId === null;
        });
        setUsers(platformUsers);
        setSelectedId((current) =>
            platformUsers.some((user) => user.id === current) ? current : null
        );
        return platformUsers;
    };

    const loadConfigurableRoles = async () => {
        try {
            const res = await api.get("/access-control/roles");
            const fetchedRoles = Array.isArray(res.data) ? res.data : [];
            setAllRoles(fetchedRoles);
            // For platform users, we only need SYSTEM-scope roles
            const systemRoles = fetchedRoles.filter(
                (r) => r.active && r.scope === "SYSTEM"
            );
            setAvailableRoles(systemRoles);
        } catch (err) {
            console.error("Failed to load configurable roles:", err);
            setError("Unable to load configurable roles from catalogue. Please ensure RBAC migration V28 is applied.");
        }
    };

    const loadPage = async () => {
        setLoading(true);
        setError("");

        try {
            await Promise.all([loadUsers(), loadConfigurableRoles()]);
        } catch (requestError) {
            setError(
                apiErrorMessage(
                    requestError,
                    "Unable to load platform users"
                )
            );
        } finally {
            setLoading(false);
        }
    };

    // Load only once the caller is authorized to view platform users (Platform Owner + EMPLOYEES.VIEW).
    useEffect(() => {
        if (canView) loadPage();
    }, [canView]);

    const filteredUsers = useMemo(() => {
        const query = search.trim().toLowerCase();

        return users.filter((user) => {
            const searchableValues = [
                user.name,
                user.email,
                user.phone,
                user.roleName,
            ];

            const matchesSearch =
                !query ||
                searchableValues
                    .filter(Boolean)
                    .some((value) =>
                        String(value).toLowerCase().includes(query)
                    );

            const matchesRole =
                roleFilter === "ALL" || (user.roleName && user.roleName.toLowerCase().includes(roleFilter.toLowerCase()));

            const matchesStatus =
                statusFilter === "ALL" ||
                (statusFilter === "ACTIVE" ? user.active : !user.active);

            return (
                matchesSearch &&
                matchesRole &&
                matchesStatus
            );
        });
    }, [users, search, roleFilter, statusFilter]);

    const selectedUser = users.find((user) => user.id === selectedId) || null;

    const activeUsers = users.filter((user) => user.active).length;

    const totalPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize));
    const currentPage = Math.min(page, totalPages);

    const visibleUsers = filteredUsers.slice(
        (currentPage - 1) * pageSize,
        currentPage * pageSize
    );

    const openDetails = (user) => {
        setSelectedId(user.id);
        setDetailsDrawerOpen(true);
    };

    const openCreate = () => {
        const defaultRole = availableRoles[0];
        setForm({
            name: "",
            email: "",
            confirmEmail: "",
            phone: "",
            password: "",
            roleId: defaultRole ? String(defaultRole.id) : "",
        });
        setCreateError("");
        setCreateFieldErrors({});
        setSuccess("");
        setShowCreatePassword(false);
        setCreateOpen(true);
    };

    const closeCreate = () => {
        if (saving) return;
        setCreateOpen(false);
        setCreateError("");
        setCreateFieldErrors({});
    };

    const saveUser = async (event) => {
        event.preventDefault();

        setCreateError("");
        setCreateFieldErrors({});
        setSuccess("");

        if (
            form.email.trim().toLowerCase() !==
            form.confirmEmail.trim().toLowerCase()
        ) {
            setCreateError("Email and confirm email must match");
            return;
        }

        const payload = {
            name: form.name.trim(),
            email: form.email.trim(),
            phone: form.phone,
            password: form.password,
        };

        // P1 11.3: no SYSTEM role at creation. The Platform Owner authorizes the new user under
        // Platform Admins first; SYSTEM roles are assigned there afterwards.
        // Platform users have no store
        payload.storeId = null;

        setSaving(true);

        try {
            const created = (await api.post("/users", payload))?.data;

            setForm({
                name: "",
                email: "",
                confirmEmail: "",
                phone: "",
                password: "",
                roleId: "",
                storeId: "",
            });
            setCreateOpen(false);

            toast.success("User created. Next: authorize them as a Platform Admin.");

            // P1 11.3: continue straight into the authorize step for this user. SYSTEM roles and
            // scopes are assigned on the Platform Admin page after authorization.
            if (isPlatformOwner && created?.id) {
                navigate("/owner/platform-admins", {
                    state: { authorizeUser: { userId: created.id, name: created.name, email: created.email } },
                });
                return;
            }

            setSuccess("Platform user created successfully");
            await loadUsers();
        } catch (requestError) {
            setCreateFieldErrors(apiFieldErrors(requestError));
            const msg = apiErrorMessage(requestError, "Unable to create user");
            setCreateError(msg);
            toast.error(msg);
        } finally {
            setSaving(false);
        }
    };

    const openEdit = (user) => {
        setEditUser(user);

        const matchingRole = availableRoles.find((r) => String(r.id) === String(user.roleId));
        setEditForm({
            name: user.name || "",
            email: user.email || "",
            confirmEmail: user.email || "",
            phone: user.phone || "",
            roleId: user.roleId ? String(user.roleId) : (matchingRole ? String(matchingRole.id) : ""),
            storeId: "",
            newPassword: "",
            confirmPassword: "",
        });

        setChangePassword(false);
        setShowNewPassword(false);
        setShowConfirmPassword(false);
        setEditError("");
        setEditFieldErrors({});
    };

    const closeEdit = () => {
        if (saving) return;
        setEditUser(null);
        setEditForm(null);
        setEditError("");
        setEditFieldErrors({});
        setChangePassword(false);
    };

    const saveEdit = async (event) => {
        event.preventDefault();
        if (!editUser || !editForm) return;

        setEditError("");
        setEditFieldErrors({});

        if (
            editForm.email.trim().toLowerCase() !==
            editForm.confirmEmail.trim().toLowerCase()
        ) {
            setEditError("Email and confirm email must match");
            return;
        }

        if (
            changePassword &&
            editForm.newPassword !== editForm.confirmPassword
        ) {
            setEditError("New password and confirm password must match");
            return;
        }

        const payload = {
            name: editForm.name.trim(),
            email: editForm.email.trim(),
            phone: editForm.phone,
        };

        if (changePassword) {
            payload.newPassword = editForm.newPassword;
        }

        // Platform users have no store
        payload.storeId = null;

        setSaving(true);

        try {
            await api.put(`/users/${editUser.id}`, payload);

            setEditUser(null);
            setEditForm(null);
            setSuccess("User updated successfully");
            toast.success("User updated successfully");

            await loadUsers();
        } catch (requestError) {
            setEditFieldErrors(apiFieldErrors(requestError));
            const msg = apiErrorMessage(requestError, "Unable to update user");
            setEditError(msg);
            toast.error(msg);
        } finally {
            setSaving(false);
        }
    };

    const changeUserStatus = async (user) => {
        const active = !user.active;
        const confirmed = window.confirm(
            `${active ? "Activate" : "Deactivate"} ${user.name}?`
        );
        if (!confirmed) return;

        try {
            await api.patch(`/users/${user.id}/status`, { active });
            const msg = `${user.name} ${active ? "activated" : "deactivated"} successfully`;
            toast.success(msg);
            await loadUsers();
        } catch (requestError) {
            const msg = apiErrorMessage(requestError, "Unable to update user status");
            toast.error(msg);
        }
    };

    // Configurable role assignments
    const loadRoleAssignmentData = async (userId) => {
        setAssignLoading(true);
        setAssignError("");

        try {
            const [assignmentRes, rolesRes] = await Promise.all([
                api.get(`/access-control/users/${userId}/assignments`),
                api.get("/access-control/roles"),
            ]);

            setAssignments(Array.isArray(assignmentRes.data) ? assignmentRes.data : []);
            const fetchedRoles = Array.isArray(rolesRes.data) ? rolesRes.data : [];
            setAllRoles(fetchedRoles);
            setAvailableRoles(
                fetchedRoles.filter((r) => r.active && r.scope === "SYSTEM")
            );
        } catch (requestError) {
            setAssignError(apiErrorMessage(requestError, "Unable to load role assignments"));
        } finally {
            setAssignLoading(false);
        }
    };

    const openRoleAssignments = async (user) => {
        if (!canManageRoles) return;
        setAssignUser(user);
        setAssignOpen(true);
        setSelectedRoleId("");
        setAssignments([]);
        setAvailableRoles([]);
        setAssignError("");
        setAssignSuccess("");
        await loadRoleAssignmentData(user.id);
    };

    const closeRoleAssignments = () => {
        if (assignSaving) return;
        setAssignOpen(false);
        setAssignUser(null);
        setAssignments([]);
        setSelectedRoleId("");
        setAssignError("");
        setAssignSuccess("");
    };

    const selectedRoleObj = useMemo(
        () => availableRoles.find((r) => String(r.id) === String(selectedRoleId)) || null,
        [availableRoles, selectedRoleId]
    );

    const handleRoleSelectChange = (roleIdValue) => {
        setSelectedRoleId(roleIdValue);
        setAssignError("");
        setAssignSuccess("");
    };

    const activeAssignedRoleIds = useMemo(
        () =>
            new Set(
                assignments
                    .filter((a) => a.active)
                    .map((a) => String(a.roleId))
            ),
        [assignments]
    );

    const assignableRoles = useMemo(() => {
        return availableRoles.filter((role) => {
            if (activeAssignedRoleIds.has(String(role.id))) {
                return false;
            }
            // Allow multiple SYSTEM roles
            return true;
        });
    }, [availableRoles, activeAssignedRoleIds]);

    // P1 §11.4 (F5): SYSTEM roles of Platform Admins are managed only in the Platform Admin detail
    // view (/owner/platform-admins/:id). This page offers no SYSTEM role assignment controls.

    const roleMeta = (roleId) => {
        return allRoles.find((r) => String(r.id) === String(roleId)) || null;
    };

    // Close 3-dots menu on window click
    useEffect(() => {
        const handleOutsideClick = () => setActionMenuUserId(null);
        window.addEventListener("click", handleOutsideClick);
        return () => window.removeEventListener("click", handleOutsideClick);
    }, []);

    // Enforce view authorization (the backend still authorizes every call).
    if (!canView) {
        if (permissionsLoading) return null;
        return <Navigate to="/unauthorized" replace />;
    }

    return (
        <div className="w-full max-w-[1580px] mx-auto px-4 sm:px-6 py-6 font-sans text-slate-800 antialiased bg-white min-h-screen">
            {/* -------------------------------------------------
                TOP HEADER:
                - TOP LEFT: PLATFORM USERS HEADING
                - TOP RIGHT: ADD USER BUTTON
            ------------------------------------------------- */}
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
                <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block mb-0.5">
                        Platform Administration / Users
                    </span>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                        Platform Users
                    </h1>
                </div>

                {canCreateUser && (
                    <div className="shrink-0">
                        <button
                            type="button"
                            className="create-role-btn"
                            onClick={openCreate}
                        >
                            <Plus size={16} />
                            <span>Add Platform User</span>
                        </button>
                    </div>
                )}
            </header>

            {/* -------------------------------------------------
                FEEDBACK BANNER (IF ANY)
            ------------------------------------------------- */}
            {(error || success) && !createOpen && !editUser && (
                <div
                    className={`mb-4 px-4 py-3 rounded-xl border text-sm font-medium flex items-center justify-between ${
                        error
                            ? "bg-rose-50 text-rose-800 border-rose-200"
                            : "bg-emerald-50 text-emerald-800 border-emerald-200"
                    }`}
                >
                    <span>{error || success}</span>
                    <button
                        type="button"
                        onClick={() => {
                            setError("");
                            setSuccess("");
                        }}
                        className="text-slate-400 hover:text-slate-600 ml-3"
                    >
                        <X size={16} />
                    </button>
                </div>
            )}

            {/* -------------------------------------------------
                MAIN SECTION:
                - ROLE SEGMENTED TAB BAR
                - ALL USERS TOOLBAR
                - TABLE WITH BOLD BLACK HEADERS & MINIMAL LIGHT BORDERS
            ------------------------------------------------- */}
            <section className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
                {/* STATUS TABS */}
                <div
                    style={{ background: "#ffffff", backgroundColor: "#ffffff" }}
                    className="flex items-center gap-6 border-b border-slate-200 px-4 sm:px-6 overflow-x-auto"
                >
                    <button
                        type="button"
                        onClick={() => {
                            setStatusFilter("ALL");
                            setPage(1);
                        }}
                        style={{
                            background: "transparent",
                            backgroundColor: "transparent",
                            borderTop: "none",
                            borderLeft: "none",
                            borderRight: "none",
                            borderBottom: statusFilter === "ALL" ? "2px solid #4f46e5" : "2px solid transparent",
                            outline: "none",
                            boxShadow: "none",
                        }}
                        className={`user-tab-btn flex items-center gap-2 py-3 px-1 text-xs font-semibold -mb-px transition-all whitespace-nowrap cursor-pointer ${
                            statusFilter === "ALL"
                                ? "text-indigo-600 font-bold"
                                : "text-slate-500 hover:text-slate-800"
                        }`}
                    >
                        <span>All</span>
                        <span
                            style={{
                                backgroundColor: statusFilter === "ALL" ? "#eef2ff" : "#f1f5f9",
                                color: statusFilter === "ALL" ? "#4338ca" : "#64748b",
                            }}
                            className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                        >
                            {users.length}
                        </span>
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setStatusFilter("ACTIVE");
                            setPage(1);
                        }}
                        style={{
                            background: "transparent",
                            backgroundColor: "transparent",
                            borderTop: "none",
                            borderLeft: "none",
                            borderRight: "none",
                            borderBottom: statusFilter === "ACTIVE" ? "2px solid #4f46e5" : "2px solid transparent",
                            outline: "none",
                            boxShadow: "none",
                        }}
                        className={`user-tab-btn flex items-center gap-2 py-3 px-1 text-xs font-semibold -mb-px transition-all whitespace-nowrap cursor-pointer ${
                            statusFilter === "ACTIVE"
                                ? "text-indigo-600 font-bold"
                                : "text-slate-500 hover:text-slate-800"
                        }`}
                    >
                        <span>Active</span>
                        <span
                            style={{
                                backgroundColor: statusFilter === "ACTIVE" ? "#eef2ff" : "#f1f5f9",
                                color: statusFilter === "ACTIVE" ? "#4338ca" : "#64748b",
                            }}
                            className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                        >
                            {users.filter(u => u.active).length}
                        </span>
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setStatusFilter("INACTIVE");
                            setPage(1);
                        }}
                        style={{
                            background: "transparent",
                            backgroundColor: "transparent",
                            borderTop: "none",
                            borderLeft: "none",
                            borderRight: "none",
                            borderBottom: statusFilter === "INACTIVE" ? "2px solid #4f46e5" : "2px solid transparent",
                            outline: "none",
                            boxShadow: "none",
                        }}
                        className={`user-tab-btn flex items-center gap-2 py-3 px-1 text-xs font-semibold -mb-px transition-all whitespace-nowrap cursor-pointer ${
                            statusFilter === "INACTIVE"
                                ? "text-indigo-600 font-bold"
                                : "text-slate-500 hover:text-slate-800"
                        }`}
                    >
                        <span>Inactive</span>
                        <span
                            style={{
                                backgroundColor: statusFilter === "INACTIVE" ? "#eef2ff" : "#f1f5f9",
                                color: statusFilter === "INACTIVE" ? "#4338ca" : "#64748b",
                            }}
                            className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                        >
                            {users.filter(u => !u.active).length}
                        </span>
                    </button>
                </div>

                {/* TOOLBAR */}
                <div className="p-4 sm:px-6 sm:py-3.5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white">
                    <div className="flex items-center gap-2.5">
                        <h2 className="text-base font-semibold text-slate-900 tracking-tight">
                            All Platform Users
                        </h2>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200/70">
                            {filteredUsers.length} records
                        </span>
                    </div>

                    <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
                        {/* SEARCH BAR */}
                        <div className="relative w-full sm:w-72 md:w-80">
                            <Search
                                size={15}
                                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                            />
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => {
                                    setSearch(e.target.value);
                                    setPage(1);
                                }}
                                placeholder="Search by name, email, phone..."
                                className="w-full pl-9 pr-3.5 py-2 bg-white border border-slate-200 hover:border-slate-300 rounded-xl text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 transition-colors shadow-2xs"
                            />
                        </div>
                    </div>
                </div>

                {/* TABLE IN TABLE FORMAT */}
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="border-b-2 border-slate-200 bg-white text-black text-xs font-bold uppercase tracking-wider">
                                <th className="py-3 px-5 sm:px-6 text-black border-r border-slate-200/80">Team Member & Contact</th>
                                <th className="py-3 px-4 text-black border-r border-slate-200/80">Role & Scope</th>
                                <th className="py-3 px-4 text-black border-r border-slate-200/80">Account Status</th>
                                <th className="py-3 px-5 sm:px-6 text-black text-right">Action</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/70 text-sm">
                            {loading ? (
                                <tr>
                                    <td colSpan={4} className="py-12 text-center text-slate-400 text-sm font-medium">
                                        <div className="flex items-center justify-center gap-2">
                                            <svg className="animate-spin h-5 w-5 text-indigo-600" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"/></svg>
                                            <span>Loading platform users...</span>
                                        </div>
                                    </td>
                                </tr>
                            ) : visibleUsers.length === 0 ? (
                                <tr>
                                    <td colSpan={4} className="py-12 text-center text-slate-400 text-sm font-medium">
                                        No platform users found matching your criteria.
                                    </td>
                                </tr>
                            ) : (
                                visibleUsers.map((user) => {
                                    const isSelected = selectedId === user.id && detailsDrawerOpen;
                                    const isMenuOpen = actionMenuUserId === user.id;

                                    return (
                                        <tr
                                            key={user.id}
                                            onClick={() => openDetails(user)}
                                            className={`transition-colors cursor-pointer group ${
                                                isSelected ? "bg-slate-50" : "hover:bg-slate-50/80"
                                            }`}
                                        >
                                            {/* USER & CONTACT */}
                                            <td className="py-3.5 px-5 sm:px-6 border-r border-slate-200/60">
                                                <div className="flex items-center gap-3">
                                                    <div
                                                        className={`w-9 h-9 rounded-xl ${getAvatarStyle(
                                                            user.roleName
                                                        )} font-bold text-xs flex items-center justify-center shrink-0 tracking-wide`}
                                                    >
                                                        {initials(user.name)}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <div className="font-semibold text-slate-900 text-sm">
                                                            {user.name}
                                                        </div>
                                                        <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                                                            <span
                                                                title={user.email}
                                                                className="flex items-center gap-1.5 truncate max-w-[190px] sm:max-w-[240px]"
                                                            >
                                                                <Mail size={12} className="text-slate-400 shrink-0" />
                                                                <span className="truncate">{user.email}</span>
                                                            </span>
                                                            {user.phone && (
                                                                <>
                                                                    <span className="text-slate-300">·</span>
                                                                    <span className="font-mono text-[11px] text-slate-500 flex items-center gap-1 shrink-0">
                                                                        <Phone size={11} className="text-slate-400 shrink-0" />
                                                                        <span>{user.phone}</span>
                                                                    </span>
                                                                </>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            </td>

                                            {/* ROLE & SCOPE */}
                                            <td className="py-3.5 px-4 border-r border-slate-200/60">
                                                {(() => {
                                                    const RoleIcon = getRoleIcon(user.roleName);
                                                    const scopeBadge = user.storeId === null ? "SYSTEM" : "STORE";
                                                    return (
                                                        <div className="flex flex-col gap-1">
                                                            <span
                                                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border ${getRoleBadge(
                                                                    user.roleName
                                                                )}`}
                                                            >
                                                                <RoleIcon size={12} strokeWidth={2.4} />
                                                                <span>{getRoleDisplay(user.roleName)}</span>
                                                            </span>
                                                            <span
                                                                className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold ${
                                                                    user.storeId === null
                                                                        ? "bg-purple-50 text-purple-700 border border-purple-200/80"
                                                                        : "bg-blue-50 text-blue-700 border border-blue-200/80"
                                                                }`}
                                                            >
                                                                {user.storeId === null ? "SYSTEM" : "STORE"}
                                                            </span>
                                                        </div>
                                                    );
                                                })()}
                                            </td>

                                            {/* STATUS */}
                                            <td className="py-3.5 px-4 border-r border-slate-200/60">
                                                <span
                                                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${
                                                        user.active
                                                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200/80"
                                                            : "bg-slate-100 text-slate-600 border border-slate-200/80"
                                                    }`}
                                                >
                                                    <span
                                                        className={`w-1.5 h-1.5 rounded-full ${
                                                            user.active ? "bg-emerald-500" : "bg-slate-400"
                                                        }`}
                                                    />
                                                    {user.active ? "Active" : "Inactive"}
                                                </span>
                                            </td>

                                            {/* 3-DOTS ACTION MENU */}
                                            <td
                                                className="py-3.5 px-4 sm:px-6 text-right relative"
                                                onClick={(e) => e.stopPropagation()}
                                            >
                                                <button
                                                    type="button"
                                                    title="User options"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setActionMenuUserId((prev) =>
                                                            prev === user.id ? null : user.id
                                                        );
                                                    }}
                                                    className="w-8 h-8 rounded-lg border-0 bg-transparent hover:bg-slate-100 text-slate-500 hover:text-slate-800 inline-flex items-center justify-center transition-colors cursor-pointer"
                                                >
                                                    <MoreVertical size={16} />
                                                </button>

                                                {/* ACTION POPOVER MENU */}
                                                {isMenuOpen && (
                                                    <div
                                                        className="user-action-menu absolute right-4 top-11 z-30 text-left animate-in fade-in zoom-in-95 duration-150"
                                                        onClick={(e) => e.stopPropagation()}
                                                    >
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setActionMenuUserId(null);
                                                                openDetails(user);
                                                            }}
                                                            className="user-action-item text-slate-700"
                                                        >
                                                            <Eye size={15} className="text-slate-400" />
                                                            <span>View Details</span>
                                                        </button>

                                                        {canUpdateUser && (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setActionMenuUserId(null);
                                                                        openEdit(user);
                                                                    }}
                                                                    className="user-action-item text-blue-600 hover:text-blue-700"
                                                                >
                                                                    <Pencil size={15} />
                                                                    <span>Edit User</span>
                                                                </button>

                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setActionMenuUserId(null);
                                                                        changeUserStatus(user);
                                                                    }}
                                                                    className={`user-action-item ${
                                                                        user.active
                                                                            ? "text-amber-600 hover:text-amber-700"
                                                                            : "text-emerald-600 hover:text-emerald-700"
                                                                    }`}
                                                                >
                                                                    <Power size={15} />
                                                                    <span>{user.active ? "Deactivate" : "Activate"}</span>
                                                                </button>
                                                            </>
                                                        )}

                                                        {isPlatformOwner && (
                                                            <Link
                                                                to="/owner/platform-admins"
                                                                onClick={() => setActionMenuUserId(null)}
                                                                className="user-action-item text-purple-600 hover:text-purple-700"
                                                            >
                                                                <KeyRound size={15} />
                                                                <span>Platform Admin roles</span>
                                                            </Link>
                                                        )}
                                                    </div>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>

                {/* TABLE FOOTER / PAGINATION */}
                <div className="p-4 sm:px-6 border-t border-slate-200 bg-white flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
                    <div>
                        {filteredUsers.length
                            ? `${(currentPage - 1) * pageSize + 1}-${Math.min(
                                  currentPage * pageSize,
                                  filteredUsers.length
                              )} of ${filteredUsers.length} records`
                            : "0 records"}
                    </div>

                    <div className="flex items-center gap-3">
                        <select
                            aria-label="Rows per page"
                            value={pageSize}
                            onChange={(e) => {
                                setPageSize(Number(e.target.value));
                                setPage(1);
                            }}
                            className="bg-white border border-slate-200 hover:border-slate-300 rounded-lg px-2.5 py-1 text-xs text-slate-700 focus:outline-none focus:border-indigo-500 cursor-pointer shadow-2xs"
                        >
                            <option value={5}>5 / page</option>
                            <option value={10}>10 / page</option>
                            <option value={20}>20 / page</option>
                            <option value={50}>50 / page</option>
                        </select>

                        <div className="flex items-center gap-1">
                            <button
                                type="button"
                                disabled={currentPage === 1}
                                onClick={() => setPage((p) => Math.max(1, p - 1))}
                                className="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center text-slate-600 transition-colors cursor-pointer"
                            >
                                <ChevronLeft size={14} />
                            </button>
                            <span className="px-2 font-semibold text-slate-800">
                                {currentPage}
                            </span>
                            <button
                                type="button"
                                disabled={currentPage === totalPages}
                                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                                className="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center text-slate-600 transition-colors cursor-pointer"
                            >
                                <ChevronRight size={14} />
                            </button>
                        </div>
                    </div>
                </div>
            </section>

            {/* USER DETAILS DRAWER */}
            {detailsDrawerOpen && selectedUser && (
                <div
                    role="presentation"
                    onMouseDown={(e) => {
                        if (e.target === e.currentTarget) setDetailsDrawerOpen(false);
                    }}
                    className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs transition-opacity duration-300"
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        className="w-full max-w-xl lg:max-w-2xl h-full bg-white shadow-2xl flex flex-col border-l border-slate-200 transition-all duration-300"
                    >
                        {/* DRAWER HEADER */}
                        <header className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-white shrink-0">
                            <div className="flex items-center gap-3.5">
                                <div className="w-11 h-11 rounded-full bg-slate-100 border border-slate-200 text-slate-800 font-bold text-sm flex items-center justify-center shrink-0">
                                    {initials(selectedUser.name)}
                                </div>
                                <div>
                                    <div className="flex items-center gap-2.5">
                                        <h2 className="text-lg font-semibold text-slate-900">
                                            {selectedUser.name}
                                        </h2>
                                        <span
                                            className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                                                selectedUser.active ? "text-emerald-600" : "text-slate-500"
                                            }`}
                                        >
                                            <span
                                                className={`w-2 h-2 rounded-full ${
                                                    selectedUser.active ? "bg-emerald-500" : "bg-slate-400"
                                                }`}
                                            />
                                            {selectedUser.active ? "Active" : "Inactive"}
                                        </span>
                                    </div>
                                    <span className="text-xs text-slate-500 mt-0.5 block">
                                        {selectedUser.email}
                                    </span>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setDetailsDrawerOpen(false)}
                                className="drawer-close-btn"
                                aria-label="Close drawer"
                            >
                                <X size={18} />
                            </button>
                        </header>

                        {/* DRAWER CONTENT */}
                        <div className="flex-1 overflow-y-auto p-6 space-y-5 bg-white">
                            {/* OVERVIEW DETAILS GRID */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="p-4 rounded-xl border border-slate-200/90 bg-white shadow-2xs">
                                    <span className="text-[11px] uppercase tracking-wider text-slate-400 font-bold block mb-1">
                                        Email
                                    </span>
                                    <span className="text-sm font-semibold text-slate-900 block truncate">
                                        {selectedUser.email || "—"}
                                    </span>
                                </div>

                                <div className="p-4 rounded-xl border border-slate-200/90 bg-white shadow-2xs">
                                    <span className="text-[11px] uppercase tracking-wider text-slate-400 font-bold block mb-1">
                                        Phone Number
                                    </span>
                                    <span className="text-sm font-semibold font-mono text-slate-900 block">
                                        {selectedUser.phone || "—"}
                                    </span>
                                </div>

                                <div className="p-4 rounded-xl border border-slate-200/90 bg-white shadow-2xs">
                                    <span className="text-[11px] uppercase tracking-wider text-slate-400 font-bold block mb-1">
                                        Primary Role
                                    </span>
                                    <span className="text-sm font-semibold text-slate-900 block">
                                        {selectedUser.roleName || "—"}
                                    </span>
                                </div>

                                <div className="p-4 rounded-xl border border-slate-200/90 bg-white shadow-2xs">
                                    <span className="text-[11px] uppercase tracking-wider text-slate-400 font-bold block mb-1">
                                        Scope
                                    </span>
                                    <span className="text-sm font-semibold text-slate-900 block">
                                        {selectedUser.storeId === null ? "SYSTEM (Platform)" : "STORE"}
                                    </span>
                                </div>
                            </div>

                            {/* USER ACTIONS SECTION */}
                            <div className="p-5 rounded-2xl border border-slate-200/90 bg-white space-y-3">
                                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                                    Management Actions
                                </h3>
                                <div className="flex flex-wrap gap-2.5">
                                    {canUpdateUser && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setDetailsDrawerOpen(false);
                                                openEdit(selectedUser);
                                            }}
                                            className="create-role-btn-secondary"
                                        >
                                            <Pencil size={15} />
                                            <span>Edit Information</span>
                                        </button>
                                    )}

                                    <button
                                        type="button"
                                        onClick={() => changeUserStatus(selectedUser)}
                                        className={`px-4 py-2 rounded-full text-xs font-semibold border transition-colors ${
                                            selectedUser.active
                                                ? "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                                                : "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                                        }`}
                                    >
                                        <Power size={14} className="inline mr-1.5" />
                                        <span>{selectedUser.active ? "Deactivate User" : "Activate User"}</span>
                                    </button>

                                    {isPlatformOwner && (
                                        <Link
                                            to="/owner/platform-admins"
                                            className="px-4 py-2 rounded-full text-xs font-semibold border border-purple-200 bg-purple-50 text-purple-700 hover:bg-purple-100 transition-colors"
                                        >
                                            <KeyRound size={14} className="inline mr-1.5" />
                                            <span>Manage SYSTEM roles in Platform Admins</span>
                                        </Link>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* DRAWER FOOTER */}
                        <footer className="sticky bottom-0 bg-white border-t border-slate-200 px-6 py-4 flex items-center justify-end shrink-0">
                            <button
                                type="button"
                                onClick={() => setDetailsDrawerOpen(false)}
                                className="create-role-btn-secondary"
                            >
                                Close
                            </button>
                        </footer>
                    </div>
                </div>
            )}

            {/* CREATE USER DRAWER */}
            {createOpen && (
                <div
                    role="presentation"
                    onMouseDown={(e) => {
                        if (e.target === e.currentTarget) closeCreate();
                    }}
                    className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs transition-opacity duration-300"
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        className="w-full max-w-2xl lg:max-w-3xl h-full bg-white shadow-2xl flex flex-col border-l border-slate-200 transition-all duration-300"
                    >
                        {/* HEADER */}
                        <header className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-white shrink-0">
                            <div>
                                <h2 className="text-lg font-semibold text-slate-900">
                                    Add Platform User
                                </h2>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    Create login details for a new platform user.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={closeCreate}
                                className="drawer-close-btn"
                                aria-label="Close drawer"
                            >
                                <X size={18} />
                            </button>
                        </header>

                        {/* BODY */}
                        <form onSubmit={saveUser} className="flex-1 flex flex-col overflow-hidden bg-white" noValidate>
                            <div className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-5 bg-white">
                                {createError && (
                                    <div className="p-3.5 rounded-xl border text-xs font-medium bg-rose-50 text-rose-800 border-rose-200">
                                        {createError}
                                    </div>
                                )}

                                {/* ROW 1: FULL NAME & PHONE */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-semibold text-black mb-1.5">
                                            Full Name *
                                        </label>
                                        <input
                                            required
                                            minLength={2}
                                            maxLength={80}
                                            placeholder="Example: Rajesh Kumar"
                                            value={form.name}
                                            onChange={(e) => setForm({ ...form, name: e.target.value })}
                                            className={`store-input w-full bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 ${
                                                createFieldErrors.name ? "border-rose-500! bg-rose-50/20" : ""
                                            }`}
                                        />
                                        {createFieldErrors.name && (
                                            <p className="text-xs text-rose-600 mt-1">{createFieldErrors.name}</p>
                                        )}
                                    </div>

                                    <div>
                                        <label className="block text-sm font-semibold text-black mb-1.5">
                                            Phone Number *
                                        </label>
                                        <input
                                            required
                                            inputMode="numeric"
                                            maxLength={10}
                                            placeholder="10 digit mobile"
                                            value={form.phone}
                                            onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, "") })}
                                            className={`store-input w-full bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 ${
                                                createFieldErrors.phone ? "border-rose-500! bg-rose-50/20" : ""
                                            }`}
                                        />
                                        {createFieldErrors.phone && (
                                            <p className="text-xs text-rose-600 mt-1">{createFieldErrors.phone}</p>
                                        )}
                                    </div>
                                </div>

                                {/* ROW 2: EMAIL & CONFIRM EMAIL */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-semibold text-black mb-1.5">
                                            Email Address *
                                        </label>
                                        <input
                                            required
                                            type="email"
                                            placeholder="example@domain.com"
                                            value={form.email}
                                            onChange={(e) => setForm({ ...form, email: e.target.value })}
                                            className={`store-input w-full bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 ${
                                                createFieldErrors.email ? "border-rose-500! bg-rose-50/20" : ""
                                            }`}
                                        />
                                        {createFieldErrors.email && (
                                            <p className="text-xs text-rose-600 mt-1">{createFieldErrors.email}</p>
                                        )}
                                    </div>

                                    <div>
                                        <label className="block text-sm font-semibold text-black mb-1.5">
                                            Confirm Email *
                                        </label>
                                        <input
                                            required
                                            type="email"
                                            placeholder="Confirm email"
                                            value={form.confirmEmail}
                                            onChange={(e) => setForm({ ...form, confirmEmail: e.target.value })}
                                            className={`store-input w-full bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 ${
                                                createFieldErrors.confirmEmail ? "border-rose-500! bg-rose-50/20" : ""
                                            }`}
                                        />
                                        {createFieldErrors.confirmEmail && (
                                            <p className="text-xs text-rose-600 mt-1">{createFieldErrors.confirmEmail}</p>
                                        )}
                                    </div>
                                </div>

                                {/* ROW 3: PASSWORD */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-semibold text-black mb-1.5">
                                            Password *
                                        </label>
                                        <div className="relative">
                                            <input
                                                required
                                                type={showCreatePassword ? "text" : "password"}
                                                minLength={8}
                                                placeholder="Min 8 characters"
                                                value={form.password}
                                                onChange={(e) => setForm({ ...form, password: e.target.value })}
                                                className="store-input w-full bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 pr-11"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => setShowCreatePassword((s) => !s)}
                                                className="password-eye-btn absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                                            >
                                                {showCreatePassword ? <EyeOff size={16} /> : <Eye size={16} />}
                                            </button>
                                        </div>
                                        {createFieldErrors.password && (
                                            <p className="text-xs text-rose-600 mt-1">{createFieldErrors.password}</p>
                                        )}
                                    </div>

                                    <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                                        SYSTEM roles are not assigned here. After the user is created you continue
                                        to <span className="font-semibold">Platform Admins</span> to authorize them;
                                        SYSTEM roles and scopes are then assigned on their Platform Admin page.
                                    </div>
                                </div>
                            </div>

                            {/* STICKY FOOTER */}
                            <footer className="sticky bottom-0 bg-white border-t border-slate-200 px-6 py-4 flex items-center justify-end gap-3 shrink-0 shadow-[0_-4px_12px_rgba(0,0,0,0.05)]">
                                <button
                                    type="button"
                                    onClick={closeCreate}
                                    disabled={saving}
                                    className="create-role-btn-secondary"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={saving}
                                    className="create-role-btn"
                                >
                                    {saving ? (
                                        <>
                                            <svg className="animate-spin h-4 w-4 mr-2" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"/></svg>
                                            Creating...
                                        </>
                                    ) : (
                                        <>
                                            <Plus size={15} className="mr-1.5" />
                                            Create Platform User
                                        </>
                                    )}
                                </button>
                            </footer>
                        </form>
                    </div>
                </div>
            )}

            {/* EDIT USER DRAWER */}
            {editUser && (
                <div
                    role="presentation"
                    onMouseDown={(e) => {
                        if (e.target === e.currentTarget) closeEdit();
                    }}
                    className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs transition-opacity duration-300"
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        className="w-full max-w-2xl lg:max-w-3xl h-full bg-white shadow-2xl flex flex-col border-l border-slate-200 transition-all duration-300"
                    >
                        {/* HEADER */}
                        <header className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-white shrink-0">
                            <div>
                                <h2 className="text-lg font-semibold text-slate-900">
                                    Edit Platform User
                                </h2>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    Update user information.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={closeEdit}
                                className="drawer-close-btn"
                                aria-label="Close drawer"
                            >
                                <X size={18} />
                            </button>
                        </header>

                        {/* BODY */}
                        <form onSubmit={saveEdit} className="flex-1 flex flex-col overflow-hidden bg-white" noValidate>
                            <div className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-5 bg-white">
                                {editError && (
                                    <div className="p-3.5 rounded-xl border text-xs font-medium bg-rose-50 text-rose-800 border-rose-200">
                                        {editError}
                                    </div>
                                )}

                                {/* ROW 1: FULL NAME & PHONE */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-semibold text-black mb-1.5">
                                            Full Name *
                                        </label>
                                        <input
                                            required
                                            minLength={2}
                                            maxLength={80}
                                            placeholder="Example: Rajesh Kumar"
                                            value={editForm.name}
                                            onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                                            className={`store-input w-full bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 ${
                                                editFieldErrors.name ? "border-rose-500! bg-rose-50/20" : ""
                                            }`}
                                        />
                                        {editFieldErrors.name && (
                                            <p className="text-xs text-rose-600 mt-1">{editFieldErrors.name}</p>
                                        )}
                                    </div>

                                    <div>
                                        <label className="block text-sm font-semibold text-black mb-1.5">
                                            Phone Number *
                                        </label>
                                        <input
                                            required
                                            inputMode="numeric"
                                            maxLength={10}
                                            placeholder="10 digit mobile"
                                            value={editForm.phone}
                                            onChange={(e) => setEditForm({ ...editForm, phone: e.target.value.replace(/\D/g, "") })}
                                            className={`store-input w-full bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 ${
                                                editFieldErrors.phone ? "border-rose-500! bg-rose-50/20" : ""
                                            }`}
                                        />
                                        {editFieldErrors.phone && (
                                            <p className="text-xs text-rose-600 mt-1">{editFieldErrors.phone}</p>
                                        )}
                                    </div>
                                </div>

                                {/* ROW 2: EMAIL */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-semibold text-black mb-1.5">
                                            Email Address *
                                        </label>
                                        <input
                                            required
                                            type="email"
                                            placeholder="example@domain.com"
                                            value={editForm.email}
                                            onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                                            className={`store-input w-full bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 ${
                                                editFieldErrors.email ? "border-rose-500! bg-rose-50/20" : ""
                                            }`}
                                        />
                                        {editFieldErrors.email && (
                                            <p className="text-xs text-rose-600 mt-1">{editFieldErrors.email}</p>
                                        )}
                                    </div>

                                    <div>
                                        <label className="block text-sm font-semibold text-black mb-1.5">
                                            Confirm Email *
                                        </label>
                                        <input
                                            required
                                            type="email"
                                            placeholder="Confirm email"
                                            value={editForm.confirmEmail}
                                            onChange={(e) => setEditForm({ ...editForm, confirmEmail: e.target.value })}
                                            className={`store-input w-full bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 ${
                                                editFieldErrors.confirmEmail ? "border-rose-500! bg-rose-50/20" : ""
                                            }`}
                                        />
                                        {editFieldErrors.confirmEmail && (
                                            <p className="text-xs text-rose-600 mt-1">{editFieldErrors.confirmEmail}</p>
                                        )}
                                    </div>
                                </div>

                                {/* ROW 3: PASSWORD CHANGE */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-semibold text-black mb-1.5">
                                            New Password
                                        </label>
                                        <div className="relative">
                                            <input
                                                type={showNewPassword ? "text" : "password"}
                                                minLength={8}
                                                placeholder="Min 8 characters (leave blank to keep current)"
                                                value={editForm.newPassword}
                                                onChange={(e) => setEditForm({ ...editForm, newPassword: e.target.value })}
                                                className={`store-input w-full bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 pr-11 ${
                                                    editFieldErrors.newPassword ? "border-rose-500! bg-rose-50/20" : ""
                                                }`}
                                            />
                                            <button
                                                type="button"
                                                onClick={() => setShowNewPassword((s) => !s)}
                                                className="password-eye-btn absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                                            >
                                                {showNewPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                                            </button>
                                        </div>
                                        {editFieldErrors.newPassword && (
                                            <p className="text-xs text-rose-600 mt-1">{editFieldErrors.newPassword}</p>
                                        )}
                                    </div>

                                    <div>
                                        <label className="block text-sm font-semibold text-black mb-1.5">
                                            Confirm New Password
                                        </label>
                                        <div className="relative">
                                            <input
                                                type={showConfirmPassword ? "text" : "password"}
                                                minLength={8}
                                                placeholder="Confirm new password"
                                                value={editForm.confirmPassword}
                                                onChange={(e) => setEditForm({ ...editForm, confirmPassword: e.target.value })}
                                                className={`store-input w-full bg-white border border-slate-200 hover:border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 pr-11 ${
                                                    editFieldErrors.confirmPassword ? "border-rose-500! bg-rose-50/20" : ""
                                                }`}
                                            />
                                            <button
                                                type="button"
                                                onClick={() => setShowConfirmPassword((s) => !s)}
                                                className="password-eye-btn absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                                            >
                                                {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                                            </button>
                                        </div>
                                        {editFieldErrors.confirmPassword && (
                                            <p className="text-xs text-rose-600 mt-1">{editFieldErrors.confirmPassword}</p>
                                        )}
                                    </div>
                                </div>

                                {/* ROW 4: ROLE (read-only; P1 11.4 F5) */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-semibold text-black mb-1.5">
                                            Role
                                        </label>
                                        <p className="text-sm text-slate-900">{editUser?.roleName || "No role"}</p>
                                        <p className="text-xs text-slate-500 mt-1">
                                            SYSTEM roles are managed only on the Platform Admin page.
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {/* STICKY FOOTER */}
                            <footer className="sticky bottom-0 bg-white border-t border-slate-200 px-6 py-4 flex items-center justify-end gap-3 shrink-0 shadow-[0_-4px_12px_rgba(0,0,0,0.05)]">
                                <button
                                    type="button"
                                    onClick={closeEdit}
                                    disabled={saving}
                                    className="create-role-btn-secondary"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={saving}
                                    className="create-role-btn"
                                >
                                    {saving ? (
                                        <>
                                            <svg className="animate-spin h-4 w-4 mr-2" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"/></svg>
                                            Updating...
                                        </>
                                    ) : (
                                        <>
                                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                                            <span>Update User</span>
                                        </>
                                    )}
                                </button>
                            </footer>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}

export default PlatformUsersPage;