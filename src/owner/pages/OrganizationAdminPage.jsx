import { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  X,
  Mail,
  Phone,
  Building2,
  Users,
  KeyRound,
  UsersRound,
  Settings,
  House,
  CheckCircle2,
  Pencil,
  Power,
  MoreVertical,
  ArrowLeftRight,
  UserMinus,
  Store,
} from "lucide-react";
import { useAuth } from "../../auth/AuthContext";
import api from "../../services/api";
import { resolveAuthContextFlags } from "../../utils/navigationResolver";
import PrimaryAdminAppointmentView from "../components/platformAdmins/PrimaryAdminAppointmentView";
import toast from "react-hot-toast";

const emptyForm = {
    name: "",
    email: "",
    confirmEmail: "",
    phone: "",
    password: "",
    role: "Store Manager",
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

function roleLabel(role) {
    return (
        {
            SUPER_ADMIN: "Super Admin",
            STORE_OWNER: "Store Owner",
            CASHIER: "Cashier",
            SALESPERSON: "Salesperson",
            PROCUREMENT: "Procurement",
        }[role] || role
    );
}

function normalizeRoleType(role = "", roleName = "") {
    const raw = `${roleName || ""} ${role || ""}`.toLowerCase();
    if (raw.includes("super admin") || raw.includes("super_admin") || raw.includes("admin")) {
        return "SUPER_ADMIN";
    }
    if (raw.includes("manager") || raw.includes("store_owner") || raw.includes("owner")) {
        return "STORE_MANAGER";
    }
    if (raw.includes("cashier") || raw.includes("billing") || raw.includes("staff")) {
        return "STORE_CASHIER";
    }
    if (raw.includes("sales") || raw.includes("salesperson")) {
        return "SALESPERSON";
    }
    if (raw.includes("procurement") || raw.includes("inventory")) {
        return "PROCUREMENT";
    }
    return "OTHER";
}

function getRoleBadge(role = "", roleName = "") {
    const norm = normalizeRoleType(role, roleName);
    switch (norm) {
        case "SUPER_ADMIN":
            return "bg-purple-50 text-purple-700 border-purple-200/80";
        case "STORE_MANAGER":
            return "bg-amber-50 text-amber-700 border-amber-200/80";
        case "STORE_CASHIER":
            return "bg-blue-50 text-blue-700 border-blue-200/80";
        case "SALESPERSON":
            return "bg-emerald-50 text-emerald-700 border-emerald-200/80";
        case "PROCUREMENT":
            return "bg-indigo-50 text-indigo-700 border-indigo-200/80";
        default:
            return "bg-slate-100 text-slate-700 border-slate-200/80";
    }
}

function getAvatarStyle(role = "", roleName = "") {
    const norm = normalizeRoleType(role, roleName);
    switch (norm) {
        case "SUPER_ADMIN":
            return "bg-gradient-to-tr from-purple-600 to-indigo-600 text-white shadow-xs";
        case "STORE_MANAGER":
            return "bg-gradient-to-tr from-amber-500 to-orange-500 text-white shadow-xs";
        case "STORE_CASHIER":
            return "bg-gradient-to-tr from-blue-600 to-cyan-500 text-white shadow-xs";
        case "SALESPERSON":
            return "bg-gradient-to-tr from-emerald-600 to-teal-500 text-white shadow-xs";
        case "PROCUREMENT":
            return "bg-gradient-to-tr from-indigo-600 to-violet-500 text-white shadow-xs";
        default:
            return "bg-gradient-to-tr from-slate-600 to-slate-700 text-white shadow-xs";
    }
}

function getRoleIcon(role = "", roleName = "") {
    const norm = normalizeRoleType(role, roleName);
    switch (norm) {
        case "SUPER_ADMIN":
            return ShieldCheck;
        case "STORE_MANAGER":
            return Building2;
        case "STORE_CASHIER":
            return KeyRound;
        case "SALESPERSON":
            return UsersRound;
        case "PROCUREMENT":
            return Building2;
        default:
            return UsersRound;
    }
}

function getRoleDisplay(role = "", roleName = "") {
    if (roleName && roleName.trim()) {
        return roleName.trim();
    }
    const norm = normalizeRoleType(role, roleName);
    switch (norm) {
        case "SUPER_ADMIN":
            return "Super Admin";
        case "STORE_MANAGER":
            return "Store Manager";
        case "STORE_CASHIER":
            return "Store Cashier";
        case "SALESPERSON":
            return "Salesperson";
        case "PROCUREMENT":
            return "Procurement";
        default:
            return roleLabel(role);
    }
}

/**
 * P1 §6.4: an appointment-only Platform Admin gets the narrow appointment view (organizations from
 * its own Platform Admin scope only). Everyone else gets the unchanged Organization Admin workspace,
 * so none of the workspace's member, store, role or grant requests run for the appointment view.
 */
function OrganizationAdminPage() {
    const { user, permissions, platformScope } = useAuth();
    const flags = resolveAuthContextFlags({ user, permissions, platformScope });
    if (flags.isAppointmentOnlyPlatformAdmin) {
        return <PrimaryAdminAppointmentView organizations={platformScope?.organizations || []} />;
    }
    return <OrganizationAdminWorkspace />;
}

function OrganizationAdminWorkspace() {
    const { user: currentUser, permissions, platformScope, activeStoreId, hasPermission } = useAuth();

    // Get the user's organization
    // P1: Platform Owner identity only (organization lists, SYSTEM roles and store deletion are
    // Platform Owner-only on the backend); other capabilities follow backend permissions.
    const isPlatformSuperAdmin = currentUser?.platformOwner === true;
    // P1 §5.1: an ACTIVE Platform Admin sees only the organizations of its active Platform Admin
    // organization scopes (GET /platform-admins/me/scope), never organizations discovered through
    // OrganizationMembership records.
    const isScopedPlatformAdmin =
        resolveAuthContextFlags({ user: currentUser, permissions, platformScope }).isPlatformAdmin === true;
    const platformScopeOrgs = useMemo(
        () => (isScopedPlatformAdmin && Array.isArray(platformScope?.organizations) ? platformScope.organizations : [])
            .filter((o) => o && o.id != null)
            .map((o) => ({ id: o.id, name: o.name || `Organization #${o.id}` })),
        [isScopedPlatformAdmin, platformScope]
    );
    const [availableOrgs, setAvailableOrgs] = useState([]);
    // The caller's own ACTIVE memberships (GET /access-control/organizations/my-memberships), used
    // only to recognise Primary Admin authority in the selected organization.
    const [myMemberships, setMyMemberships] = useState(
        Array.isArray(currentUser?.organizationMemberships) ? currentUser.organizationMemberships : []
    );
    const [selectedOrgId, setSelectedOrgId] = useState("");
    const [addMemberMode, setAddMemberMode] = useState("existing"); // "existing" | "new"
    const [addMemberUserId, setAddMemberUserId] = useState("");
    const [addMemberSearch, setAddMemberSearch] = useState("");
    const [allPlatformUsers, setAllPlatformUsers] = useState([]);

    const isMemberActive = (m) => m?.status === "ACTIVE" || m?.active === true;

    // P2: Primary Admin authority in the SELECTED organization comes only from the caller's own
    // ACTIVE OrganizationMembership with isPrimaryAdmin (never for the Platform Owner or a Platform
    // Admin, whose organizations come from platform authority / scope).
    const isSelectedOrgPrimaryAdmin =
        !isPlatformSuperAdmin &&
        !isScopedPlatformAdmin &&
        selectedOrgId !== "" &&
        myMemberships.some(
            (m) => m && String(m.organizationId) === String(selectedOrgId)
                && m.status === "ACTIVE" && m.isPrimaryAdmin === true
        );
    const appointmentFlags = resolveAuthContextFlags({ user: currentUser, permissions, platformScope });

    // Each action follows its backend authorization:
    // - edit member: Organization Admin over the target (UserService).
    // - membership lifecycle (suspend / reactivate / revoke): Platform Owner or the selected
    //   organization's ACTIVE Primary Admin only (updateMembershipStatus); never the Primary Admin row.
    // - store access view / grant / revoke: Organization Admin of the store's organization.
    // - role assignment: ORGANIZATION roles for the Organization Admin; STORE roles still need an
    //   explicit ROLES.ASSIGN store permission (RoleAssignmentService).
    // - admin authority grants view / create / revoke: Primary Admin (AdminAuthorityGrantService).
    // - add existing member: Platform Owner or the ACTIVE Primary Admin only (addMember).
    // - assign Primary Admin: Platform Owner or an appointment-delegated Platform Admin only.
    // - transfer Primary Admin: Platform Owner or the current ACTIVE Primary Admin only.
    const canCreateUser = isPlatformSuperAdmin || isSelectedOrgPrimaryAdmin;
    const canUpdateUser = hasPermission?.("EMPLOYEES.UPDATE") || isSelectedOrgPrimaryAdmin;
    const canManageStoreAccess = hasPermission?.("STORE_ACCESS.MANAGE") || isSelectedOrgPrimaryAdmin;
    const canAssignRoles = hasPermission?.("ROLES.ASSIGN") || isSelectedOrgPrimaryAdmin;
    // Role assignment reached only through Primary Admin authority: STORE roles are offered only for
    // the selected store where the caller explicitly holds ROLES.ASSIGN.
    const storeRoleAssignmentLimitedToActiveStore = !hasPermission?.("ROLES.ASSIGN") && isSelectedOrgPrimaryAdmin;
    const canAssignActiveStoreRoles = hasPermission?.("ROLES.ASSIGN");
    const canViewAdminGrants = hasPermission?.("PERMISSIONS.MANAGE") || isSelectedOrgPrimaryAdmin;
    const canAssignPrimaryAdmin = isPlatformSuperAdmin || appointmentFlags.canAppointOrgAdmins === true;
    const canTransferPrimaryAdmin = isPlatformSuperAdmin || isSelectedOrgPrimaryAdmin;
    const canManageMembershipLifecycle = isPlatformSuperAdmin || isSelectedOrgPrimaryAdmin;
    // Edit follows canUpdateUser plus the backend account protection (UserService): only the Platform
    // Owner, or the Primary Admin themself, may edit an ACTIVE Primary Admin's account.
    const canEditMember = (member) =>
        Boolean(canUpdateUser && member) &&
        (isPlatformSuperAdmin ||
            member.isPrimaryAdmin !== true ||
            (currentUser?.userId != null && String(member.userId) === String(currentUser.userId)));
    const membershipLifecycleActions = (member) => {
        if (!canManageMembershipLifecycle || !member || member.id == null || member.isPrimaryAdmin === true) {
            return [];
        }
        if (member.status === "ACTIVE") return ["SUSPENDED", "REVOKED"];
        if (member.status === "SUSPENDED") return ["ACTIVE", "REVOKED"];
        return [];
    };

    // State
    const [organization, setOrganization] = useState(null);
    const [members, setMembers] = useState([]);
    const [stores, setStores] = useState([]);
    const [selectedId, setSelectedId] = useState(null);
    const [detailsDrawerOpen, setDetailsDrawerOpen] = useState(false);
    const [actionMenuUserId, setActionMenuUserId] = useState(null);
    // Viewport position of the open row menu. The menu is rendered with fixed positioning so the
    // table's overflow-x-auto wrapper and the section's overflow-hidden never clip it.
    const [actionMenuPos, setActionMenuPos] = useState(null);
    const [activeTab, setActiveTab] = useState("overview");

    const [form, setForm] = useState({
        name: "",
        email: "",
        confirmEmail: "",
        phone: "",
        password: "",
        role: "Store Manager",
        roleId: "",
        storeId: "",
    });
    const [editForm, setEditForm] = useState(null);
    const [editUser, setEditUser] = useState(null);

    const [search, setSearch] = useState("");
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(5);
    const [roleFilter, setRoleFilter] = useState("ALL");
    const [storeFilter, setStoreFilter] = useState("ALL");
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

    // Store access management
    const [accessOpen, setAccessOpen] = useState(false);
    const [accessUser, setAccessUser] = useState(null);
    const [accessRecords, setAccessRecords] = useState([]);
    const [accessStoreId, setAccessStoreId] = useState("");
    const [accessLoading, setAccessLoading] = useState(false);
    const [accessSaving, setAccessSaving] = useState(false);
    const [accessError, setAccessError] = useState("");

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

    // Admin Authority Grants
    const [grants, setGrants] = useState([]);
    const [grantsLoading, setGrantsLoading] = useState(false);
    const [grantOpen, setGrantOpen] = useState(false);
    const [grantForm, setGrantForm] = useState({
        delegateUserId: "",
        authority: "",
        scope: "ORGANIZATION",
        storeId: "",
        expiresAt: "",
    });
    const [grantSaving, setGrantSaving] = useState(false);
    const [grantError, setGrantError] = useState("");
    const [grantUserFilter, setGrantUserFilter] = useState("");
    const [adminAuthorityOptions] = useState([
        { value: "MEMBERS_MANAGE", label: "Members Manage (view members)" },
        { value: "STORES_ACCESS_MANAGE", label: "Stores Access Manage" },
        { value: "ROLES_MANAGE", label: "Roles Manage" },
        { value: "ROLES_CREATE", label: "Roles Create" },
        { value: "MEMBERS_VIEW", label: "Members View" },
        { value: "DELEGATION_VIEW", label: "Delegation View" },
        { value: "DELEGATION_CREATE", label: "Delegation Create" },
        { value: "DELEGATION_REVOKE", label: "Delegation Revoke" },
    ]);

    // Primary Admin Assignment/Transfer
    const [primaryAdminOpen, setPrimaryAdminOpen] = useState(false);
    const [primaryAdminForm, setPrimaryAdminForm] = useState({
        membershipId: "",
    });
    const [primaryAdminSaving, setPrimaryAdminSaving] = useState(false);
    const [primaryAdminError, setPrimaryAdminError] = useState("");

    // P2: Organization quotas. Values always come from the backend (no optimistic updates).
    // Only the Platform Owner can edit; the backend enforces this as well.
    const canEditQuotas = currentUser?.platformOwner === true;
    const [quota, setQuota] = useState(null);
    const [quotaLoading, setQuotaLoading] = useState(false);
    const [quotaError, setQuotaError] = useState("");
    const [quotaForm, setQuotaForm] = useState({ maxMembers: "", maxStores: "" });
    const [quotaSaving, setQuotaSaving] = useState(false);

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

    const loadOrgData = async (orgId = selectedOrgId) => {
        if (!orgId) {
            setOrganization(null);
            setMembers([]);
            setStores([]);
            setGrants([]);
            setAllRoles([]);
            setLoading(false);
            return;
        }
        setLoading(true);
        setError("");

        try {
            const [orgRes, membersRes, storesRes, grantsRes, rolesRes, usersRes] = await Promise.all([
                api.get(`/access-control/organizations/${orgId}`),
                api.get(`/access-control/organizations/${orgId}/members`),
                // Organization-scoped store list: only stores the caller is authorized for (Platform
                // Owner: all active stores; Platform Admin: its scope; Organization Admin: its own
                // organizations plus explicit store access). Filtered to this organization below.
                api.get("/access-control/stores").catch(() => ({ data: [] })),
                api.get(`/access-control/organizations/${orgId}/admin-grants`).catch(() => ({ data: [] })),
                api.get("/access-control/roles").catch(() => ({ data: [] })),
                api.get("/users").catch(() => ({ data: [] })),
            ]);

            const usersData = Array.isArray(usersRes.data)
                ? usersRes.data
                : (Array.isArray(usersRes.data?.content) ? usersRes.data.content : []);
            setAllPlatformUsers(usersData);

            const usersById = new Map(usersData.map((u) => [String(u.id), u]));
            const rawMembers = Array.isArray(membersRes.data) ? membersRes.data : [];
            setMembers(
                rawMembers.map((m) => {
                    const matchedUser = usersById.get(String(m.userId));
                    return {
                        ...m,
                        name: m.userName || m.name || matchedUser?.name || `User #${m.userId}`,
                        email: m.email || matchedUser?.email || "",
                        phone: m.phone || matchedUser?.phone || "",
                        storeId: m.storeId ?? matchedUser?.storeId ?? null,
                        storeName: m.storeName || matchedUser?.storeName || "",
                        role: m.role || matchedUser?.role || "",
                        roleName: m.roleName || matchedUser?.role || "",
                    };
                })
            );

            setOrganization(orgRes.data);

            const storesData = Array.isArray(storesRes.data) ? storesRes.data : [];
            const orgStores = storesData.filter(
                (s) => s && s.organizationId != null && String(s.organizationId) === String(orgId)
            );
            setStores(orgStores);

            setGrants(Array.isArray(grantsRes.data) ? grantsRes.data : []);

            const rolesData = Array.isArray(rolesRes.data) ? rolesRes.data : [];
            const orgStoreIds = new Set(orgStores.map((s) => String(s.id)));
            setAllRoles(
                rolesData.filter((r) => {
                    if (r.scope === "ORGANIZATION") {
                        return r.organizationId == null || String(r.organizationId) === String(orgId);
                    }
                    if (r.scope === "STORE") {
                        return orgStoreIds.has(String(r.storeId));
                    }
                    return false;
                })
            );
        } catch (requestError) {
            setError(apiErrorMessage(requestError, "Unable to load organization data"));
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        const initOrganizations = async () => {
            try {
                let orgs = [];
                if (isPlatformSuperAdmin) {
                    const res = await api.get("/access-control/organizations");
                    orgs = (Array.isArray(res.data) ? res.data : []).map((o) => ({
                        id: o.id,
                        name: o.name,
                    }));
                } else if (isScopedPlatformAdmin) {
                    orgs = platformScopeOrgs;
                } else {
                    const res = await api.get("/access-control/organizations/my-memberships");
                    const memberships = Array.isArray(res.data)
                        ? res.data
                        : (Array.isArray(currentUser?.organizationMemberships) ? currentUser.organizationMemberships : []);
                    setMyMemberships(memberships);
                    orgs = memberships
                        .filter((m) => m.organizationId != null)
                        .map((m) => ({
                            id: m.organizationId,
                            name: m.organizationName || `Organization #${m.organizationId}`,
                        }));
                }
                setAvailableOrgs(orgs);
                if (orgs.length === 1) {
                    setSelectedOrgId(String(orgs[0].id));
                } else {
                    setLoading(false);
                }
            } catch {
                const fallback = isScopedPlatformAdmin
                    ? platformScopeOrgs
                    : Array.isArray(currentUser?.organizationMemberships)
                    ? currentUser.organizationMemberships.map((m) => ({
                        id: m.organizationId,
                        name: m.organizationName || `Organization #${m.organizationId}`,
                    }))
                    : [];
                setAvailableOrgs(fallback);
                if (fallback.length === 1) {
                    setSelectedOrgId(String(fallback[0].id));
                } else {
                    setLoading(false);
                }
            }
        };
        initOrganizations();
    }, [isPlatformSuperAdmin, isScopedPlatformAdmin, platformScopeOrgs]);

    const loadQuota = async (orgId = selectedOrgId) => {
        if (!orgId) {
            setQuota(null);
            return;
        }
        setQuotaLoading(true);
        setQuotaError("");
        try {
            const res = await api.get(`/access-control/organizations/${orgId}/quotas`);
            setQuota(res.data || null);
            setQuotaForm({
                maxMembers: res.data?.maxMembers ?? "",
                maxStores: res.data?.maxStores ?? "",
            });
        } catch (requestError) {
            setQuota(null);
            setQuotaError(apiErrorMessage(requestError, "Unable to load organization quotas"));
        } finally {
            setQuotaLoading(false);
        }
    };

    const parseQuotaInput = (value) => {
        if (value === "" || value === null || value === undefined) return null;
        const n = Number(value);
        return Number.isInteger(n) && n >= 0 ? n : NaN;
    };

    const saveQuota = async (event) => {
        event.preventDefault();
        if (!canEditQuotas || !selectedOrgId) return;
        setQuotaError("");

        const maxMembers = parseQuotaInput(quotaForm.maxMembers);
        const maxStores = parseQuotaInput(quotaForm.maxStores);
        if (Number.isNaN(maxMembers) || Number.isNaN(maxStores)) {
            setQuotaError("Quotas must be whole numbers of 0 or more.");
            return;
        }
        if (maxMembers === null && maxStores === null) {
            setQuotaError("Enter maxMembers and/or maxStores.");
            return;
        }

        // Explicit confirmation when reducing below current usage. Existing members and stores are
        // never removed; new ones stay blocked until usage drops below the quota.
        const warnings = [];
        if (maxMembers !== null && quota && maxMembers < Number(quota.usedMembers ?? 0)) {
            warnings.push(`maxMembers ${maxMembers} is below current member usage (${quota.usedMembers}).`);
        }
        if (maxStores !== null && quota && maxStores < Number(quota.usedStores ?? 0)) {
            warnings.push(`maxStores ${maxStores} is below current active store usage (${quota.usedStores}).`);
        }
        let confirmBelowUsage = false;
        if (warnings.length > 0) {
            confirmBelowUsage = window.confirm(
                `${warnings.join("\n")}\n\nExisting members and stores will be kept, but no new members or stores can be added until usage is below the quota.\n\nApply this quota anyway?`
            );
            if (!confirmBelowUsage) return;
        }

        setQuotaSaving(true);
        let saveError = "";
        try {
            await api.put(`/access-control/organizations/${selectedOrgId}/quotas`, {
                maxMembers,
                maxStores,
                confirmBelowUsage,
            });
            toast.success("Organization quotas updated");
        } catch (requestError) {
            saveError = apiErrorMessage(requestError, "Unable to update organization quotas");
            toast.error(saveError);
        } finally {
            // Always reload the authoritative values from the backend (no optimistic update).
            await loadQuota(selectedOrgId);
            setQuotaSaving(false);
            if (saveError) setQuotaError(saveError);
        }
    };

    useEffect(() => {
        if (selectedOrgId) {
            loadOrgData(selectedOrgId);
            loadQuota(selectedOrgId);
        } else {
            setQuota(null);
        }
    }, [selectedOrgId]);

    const filteredMembers = useMemo(() => {
        const query = search.trim().toLowerCase();

        return members.filter((member) => {
            const searchableValues = [
                member.name,
                member.email,
                member.phone,
                member.storeName,
            ];

            const matchesSearch =
                !query ||
                searchableValues
                    .filter(Boolean)
                    .some((value) =>
                        String(value).toLowerCase().includes(query)
                    );

            const matchesRole =
                roleFilter === "ALL" || member.role === roleFilter;

            const matchesStore =
                storeFilter === "ALL" ||
                String(member.storeId || "") === storeFilter;

            const matchesStatus =
                statusFilter === "ALL" ||
                (statusFilter === "ACTIVE" ? isMemberActive(member) : !isMemberActive(member));

            return (
                matchesSearch &&
                matchesRole &&
                matchesStore &&
                matchesStatus
            );
        });
    }, [members, search, roleFilter, storeFilter, statusFilter]);

    const selectedMember = members.find((m) => m.id === selectedId) || null;


    const totalPages = Math.max(1, Math.ceil(filteredMembers.length / pageSize));
    const currentPage = Math.min(page, totalPages);

    const visibleMembers = filteredMembers.slice(
        (currentPage - 1) * pageSize,
        currentPage * pageSize
    );

    const openDetails = (member) => {
        setSelectedId(member.id);
        setDetailsDrawerOpen(true);
    };

    const newEmployeeRoles = allRoles.filter(
        (r) => r.scope === "STORE" && r.active && String(r.storeId) === String(form.storeId)
    );

    const openCreate = () => {
        setAddMemberMode("existing");
        setForm(emptyForm);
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

        if (!form.storeId || !form.roleId) {
            setCreateError("Select a store and a role");
            return;
        }

        const payload = {
            name: form.name.trim(),
            email: form.email.trim(),
            phone: form.phone,
            password: form.password,
            storeId: Number(form.storeId),
            roleId: Number(form.roleId),
        };

        setSaving(true);

        try {
            await api.post("/users", payload);

            setForm(emptyForm);
            setCreateOpen(false);

            const msg = "User created successfully";
            setSuccess(msg);
            toast.success(msg);

            await loadOrgData(selectedOrgId);
        } catch (requestError) {
            setCreateFieldErrors(apiFieldErrors(requestError));
            const msg = apiErrorMessage(requestError, "Unable to create user");
            setCreateError(msg);
            toast.error(msg);
        } finally {
            setSaving(false);
        }
    };

    const addExistingMember = async (event) => {
        event.preventDefault();
        if (!selectedOrgId || !addMemberUserId) {
            setCreateError("Select an organization and an existing user.");
            return;
        }
        if (members.some((m) => String(m.userId) === String(addMemberUserId))) {
            setCreateError("Selected user is already a member of this organization.");
            return;
        }
        setCreateError("");
        setSaving(true);
        try {
            await api.post(`/access-control/organizations/${selectedOrgId}/members`, {
                userId: Number(addMemberUserId),
            });
            setAddMemberUserId("");
            setAddMemberSearch("");
            setCreateOpen(false);
            toast.success("Member added to organization");
            await loadOrgData(selectedOrgId);
        } catch (requestError) {
            const msg = apiErrorMessage(requestError, "Unable to add member to organization");
            setCreateError(msg);
            toast.error(msg);
        } finally {
            setSaving(false);
        }
    };

    const openEdit = (member) => {
        setEditUser(member);

        const matchingRole = availableRoles.find((r) => String(r.id) === String(member.roleId));
        setEditForm({
            name: member.name || "",
            email: member.email || "",
            confirmEmail: member.email || "",
            phone: member.phone || "",
            role: member.role || "Store Manager",
            roleId: member.roleId ? String(member.roleId) : (matchingRole ? String(matchingRole.id) : ""),
            storeId: member.storeId || "",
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

        // Profile-only update: roles are managed through Role Assignments, so no roleId is sent
        // (this also keeps self role changes impossible from this form) and no active flag is sent
        // (no self-deactivation; membership lifecycle uses the membership status endpoint).
        // storeId is null when no store is selected, so a storeless Organization / Primary Admin can
        // update their own profile without choosing an arbitrary store.
        const payload = {
            name: editForm.name.trim(),
            email: editForm.email.trim(),
            phone: editForm.phone,
            storeId: editForm.storeId ? Number(editForm.storeId) : null,
        };

        if (changePassword) {
            payload.newPassword = editForm.newPassword;
        }

        setSaving(true);

        try {
            await api.put(`/users/${editUser.userId}`, payload);

            setEditUser(null);
            setEditForm(null);
            setChangePassword(false);
            setSuccess("Member updated successfully");
            toast.success("Member updated successfully");

            await loadOrgData(selectedOrgId);
        } catch (requestError) {
            setEditFieldErrors(apiFieldErrors(requestError));
            const msg = apiErrorMessage(requestError, "Unable to update user");
            setEditError(msg);
            toast.error(msg);
        } finally {
            setSaving(false);
        }
    };

    // Membership lifecycle for the SELECTED organization only. This changes the organization
    // membership status, never the user's global account status (Users page).
    const changeMembershipStatus = async (member, status) => {
        if (!selectedOrgId || !member || member.id == null) return;
        const displayName = member.userName || member.name || `User #${member.userId}`;
        const orgName = organization?.name || "this organization";
        const prompts = {
            SUSPENDED: `Suspend ${displayName}'s membership in ${orgName}?\n\nTheir access to this organization is blocked until the membership is reactivated. Their history and assignments are kept.`,
            ACTIVE: `Reactivate ${displayName}'s membership in ${orgName}?\n\nTheir access to this organization is restored.`,
            REVOKED: `Permanently revoke ${displayName}'s membership in ${orgName}?\n\nThis cannot be undone. Their store access, role assignments and admin grants in this organization are deactivated, and a new membership is required to rejoin.`,
        };
        const successMessages = {
            SUSPENDED: `${displayName}'s membership was suspended`,
            ACTIVE: `${displayName}'s membership was reactivated`,
            REVOKED: `${displayName}'s membership was permanently revoked`,
        };
        if (!prompts[status]) return;
        if (!window.confirm(prompts[status])) return;

        try {
            await api.put(
                `/access-control/organizations/${selectedOrgId}/members/${member.id}/status`,
                { status }
            );
            toast.success(successMessages[status]);
        } catch (requestError) {
            const code = requestError.response?.status;
            let msg;
            if (code === 403) {
                msg = apiErrorMessage(requestError, "You are not allowed to change this membership");
            } else if (code === 404) {
                msg = "Membership not found in this organization. It may have been removed; the list has been refreshed.";
            } else if (code === 400 || code === 409) {
                msg = apiErrorMessage(requestError, "This membership status change is not allowed");
            } else {
                msg = apiErrorMessage(requestError, "Unable to update membership status");
            }
            toast.error(msg);
        }
        await loadOrgData(selectedOrgId);
    };

    // Store access
    const loadStoreAccess = async (userId) => {
        setAccessLoading(true);
        setAccessError("");

        try {
            const response = await api.get(`/access-control/users/${userId}/stores`);
            setAccessRecords(Array.isArray(response.data) ? response.data : []);
        } catch (requestError) {
            setAccessError(apiErrorMessage(requestError, "Unable to load store access"));
        } finally {
            setAccessLoading(false);
        }
    };

    const openStoreAccess = async (member) => {
        if (!canManageStoreAccess) return;
        setAccessUser(member);
        setAccessOpen(true);
        setAccessStoreId("");
        setAccessRecords([]);
        setAccessError("");
        await loadStoreAccess(member.userId);
    };

    const closeStoreAccess = () => {
        if (accessSaving) return;
        setAccessOpen(false);
        setAccessUser(null);
        setAccessRecords([]);
        setAccessStoreId("");
        setAccessError("");
    };

    const grantStoreAccess = async () => {
        if (!accessUser || !accessStoreId) {
            setAccessError("Select a store first");
            return;
        }

        setAccessSaving(true);
        setAccessError("");

        try {
            await api.put(`/access-control/users/${accessUser.userId}/stores/${accessStoreId}`);
            setAccessStoreId("");
            toast.success("Store access granted");
            await loadStoreAccess(accessUser.userId);
        } catch (requestError) {
            setAccessError(apiErrorMessage(requestError, "Unable to grant store access"));
        } finally {
            setAccessSaving(false);
        }
    };

    const revokeStoreAccess = async (storeId) => {
        if (!accessUser) return;
        const confirmed = window.confirm("Revoke access to this store?");
        if (!confirmed) return;

        setAccessSaving(true);
        setAccessError("");

        try {
            await api.delete(`/access-control/users/${accessUser.userId}/stores/${storeId}`);
            toast.success("Store access revoked");
            await loadStoreAccess(accessUser.userId);
        } catch (requestError) {
            setAccessError(apiErrorMessage(requestError, "Unable to revoke store access"));
        } finally {
            setAccessSaving(false);
        }
    };

    const storeName = (storeId) => {
        const store = stores.find((item) => String(item.id) === String(storeId));
        return store?.storeName || `Store #${storeId}`;
    };

    const activeAccessStoreIds = new Set(
        accessRecords.filter((record) => record.active).map((record) => String(record.storeId))
    );

    // Configurable role assignments
    const loadRoleAssignmentData = async (userId) => {
        setAssignLoading(true);
        setAssignError("");

        try {
            const [assignmentRes, rolesRes, storesRes] = await Promise.all([
                api.get(`/access-control/users/${userId}/assignments`),
                api.get("/access-control/roles"),
                api.get(`/access-control/users/${userId}/stores`),
            ]);

            setAssignments(Array.isArray(assignmentRes.data) ? assignmentRes.data : []);
            const fetchedRoles = Array.isArray(rolesRes.data) ? rolesRes.data : [];
            setAllRoles(fetchedRoles);
            setAvailableRoles(
                fetchedRoles.filter((r) => r.active && (isPlatformSuperAdmin || r.scope === "STORE"))
            );
            setAssignUserStores(Array.isArray(storesRes.data) ? storesRes.data : []);
        } catch (requestError) {
            setAssignError(apiErrorMessage(requestError, "Unable to load role assignments"));
        } finally {
            setAssignLoading(false);
        }
    };

    const openRoleAssignments = async (member) => {
        if (!canAssignRoles) return;
        setAssignUser(member);
        setAssignOpen(true);
        setSelectedRoleId("");
        setSelectedAssignStoreId("");
        setAssignments([]);
        setAvailableRoles([]);
        setAssignUserStores([]);
        setAssignError("");
        setAssignSuccess("");
        await loadRoleAssignmentData(member.userId);
    };

    const closeRoleAssignments = () => {
        if (assignSaving) return;
        setAssignOpen(false);
        setAssignUser(null);
        setAssignments([]);
        setSelectedRoleId("");
        setSelectedAssignStoreId("");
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
        const roleObj = availableRoles.find((r) => String(r.id) === String(roleIdValue));
        if (roleObj?.scope === "STORE" && roleObj.storeId != null) {
            setSelectedAssignStoreId(String(roleObj.storeId));
        } else {
            setSelectedAssignStoreId("");
        }
    };

    const activeAssignStoreIds = useMemo(
        () =>
            new Set(
                assignUserStores
                    .filter((s) => s.active)
                    .map((s) => String(s.storeId))
            ),
        [assignUserStores]
    );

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
            if (role.scope === "STORE") {
                if (
                    storeRoleAssignmentLimitedToActiveStore &&
                    !(canAssignActiveStoreRoles && activeStoreId != null && String(role.storeId) === String(activeStoreId))
                ) {
                    return false;
                }
                return activeAssignStoreIds.has(String(role.storeId));
            }
            return true;
        });
    }, [availableRoles, activeAssignedRoleIds, activeAssignStoreIds, storeRoleAssignmentLimitedToActiveStore, canAssignActiveStoreRoles, activeStoreId]);

    const assignConfigurableRole = async () => {
        if (!assignUser || !selectedRoleObj) {
            setAssignError("Select a role first");
            return;
        }

        if (selectedRoleObj.scope === "STORE") {
            if (!selectedAssignStoreId) {
                setAssignError("Select a store for a STORE role assignment");
                return;
            }
            if (!activeAssignStoreIds.has(String(selectedAssignStoreId))) {
                setAssignError("Employee does not have active store access for the selected store");
                return;
            }
        }

        setAssignSaving(true);
        setAssignError("");
        setAssignSuccess("");

        try {
            await api.post("/access-control/assignments", {
                userId: assignUser.userId,
                roleId: selectedRoleObj.id,
                storeId:
                    selectedRoleObj.scope === "STORE"
                        ? Number(selectedAssignStoreId)
                        : null,
            });

            setSelectedRoleId("");
            setSelectedAssignStoreId("");
            setAssignSuccess("Role assigned successfully.");
            toast.success("Role assigned successfully.");
            await loadRoleAssignmentData(assignUser.userId);
        } catch (requestError) {
            setAssignError(apiErrorMessage(requestError, "Unable to assign role"));
        } finally {
            setAssignSaving(false);
        }
    };

    const deactivateRoleAssignment = async (assignmentId) => {
        if (!assignUser) return;
        setAssignSaving(true);
        setAssignError("");
        setAssignSuccess("");

        try {
            await api.put(`/access-control/assignments/${assignmentId}/deactivate`);
            setAssignSuccess("Role assignment deactivated.");
            toast.success("Role assignment deactivated.");
            await loadRoleAssignmentData(assignUser.userId);
        } catch (requestError) {
            setAssignError(apiErrorMessage(requestError, "Unable to deactivate assignment"));
        } finally {
            setAssignSaving(false);
        }
    };

    const reactivateRoleAssignment = async (assignmentId) => {
        if (!assignUser) return;
        setAssignSaving(true);
        setAssignError("");
        setAssignSuccess("");

        try {
            await api.put(`/access-control/assignments/${assignmentId}/reactivate`);
            setAssignSuccess("Role assignment reactivated.");
            toast.success("Role assignment reactivated.");
            await loadRoleAssignmentData(assignUser.userId);
        } catch (requestError) {
            setAssignError(apiErrorMessage(requestError, "Unable to reactivate assignment"));
        } finally {
            setAssignSaving(false);
        }
    };

    const roleMeta = (roleId) => {
        return allRoles.find((r) => String(r.id) === String(roleId)) || null;
    };

    // Admin Authority Grants functions
    const loadGrants = async (orgId = selectedOrgId) => {
        if (!orgId) return;
        setGrantsLoading(true);
        try {
            const res = await api.get(`/access-control/organizations/${orgId}/admin-grants`);
            setGrants(Array.isArray(res.data) ? res.data : []);
        } catch (requestError) {
            setGrantError(apiErrorMessage(requestError, "Unable to load grants"));
        } finally {
            setGrantsLoading(false);
        }
    };

    const openGrantModal = () => {
        setGrantForm({
            delegateUserId: "",
            authority: "",
            scope: "ORGANIZATION",
            storeId: "",
            expiresAt: "",
        });
        setGrantError("");
        setGrantOpen(true);
    };

    const closeGrantModal = () => {
        if (grantSaving) return;
        setGrantOpen(false);
        setGrantError("");
    };

    const handleGrantFieldChange = (field, value) => {
        setGrantForm((prev) => ({
            ...prev,
            [field]: value,
            // Store access management is a store-level delegation; every other one is organization-level.
            ...(field === "authority" ? { scope: value === "STORES_ACCESS_MANAGE" ? "STORE" : "ORGANIZATION" } : {}),
        }));
        if (grantError) setGrantError("");
    };

    const createGrant = async (e) => {
        e.preventDefault();
        if (!selectedOrgId) return;
        setGrantError("");
        setGrantSaving(true);

        try {
            const payload = {
                delegateUserId: Number(grantForm.delegateUserId),
                authority: grantForm.authority,
                scope: grantForm.scope,
                storeId: grantForm.scope === "STORE" && grantForm.storeId ? Number(grantForm.storeId) : null,
                expiresAt: grantForm.expiresAt || null,
            };
            await api.post(`/access-control/organizations/${selectedOrgId}/admin-grants`, payload);
            toast.success("Grant created successfully");
            closeGrantModal();
            await loadGrants(selectedOrgId);
        } catch (requestError) {
            setGrantError(apiErrorMessage(requestError, "Unable to create grant"));
        } finally {
            setGrantSaving(false);
        }
    };

    const revokeGrant = async (grantId) => {
        if (!selectedOrgId) return;
        const confirmed = window.confirm("Revoke this administrative authority grant?");
        if (!confirmed) return;

        setGrantSaving(true);
        setGrantError("");

        try {
            await api.put(`/access-control/organizations/${selectedOrgId}/admin-grants/${grantId}/revoke`);
            toast.success("Grant revoked successfully");
            await loadGrants(selectedOrgId);
        } catch (requestError) {
            setGrantError(apiErrorMessage(requestError, "Unable to revoke grant"));
        } finally {
            setGrantSaving(false);
        }
    };

    const activePrimaryAdmin = useMemo(() => {
        const primary = members.find((m) => Boolean(m.isPrimaryAdmin) && isMemberActive(m));
        if (!primary) return null;
        const matchedUser = allPlatformUsers.find((u) => String(u.id) === String(primary.userId));
        return {
            ...primary,
            name: primary.userName || primary.name || matchedUser?.name || `User #${primary.userId}`,
            email: primary.email || matchedUser?.email || "",
        };
    }, [members, allPlatformUsers]);

    const selectableAddMemberUsers = useMemo(() => {
        // P2: REVOKED memberships are history only; a revoked user may rejoin with a new membership.
        const existingUserIds = new Set(
            members.filter((m) => m.status !== "REVOKED").map((m) => String(m.userId))
        );
        const q = addMemberSearch.trim().toLowerCase();
        return allPlatformUsers
            .filter((u) => u && u.id != null && u.isActive !== false && !existingUserIds.has(String(u.id)))
            .filter((u) => {
                if (!q) return true;
                return [u.name, u.email, u.phone, String(u.id)]
                    .filter(Boolean)
                    .some((v) => String(v).toLowerCase().includes(q));
            });
    }, [allPlatformUsers, members, addMemberSearch]);

    const openPrimaryAdminModal = (mode) => {
        // mode: "assign" or "transfer"
        setPrimaryAdminForm({
            membershipId: "",
        });
        setPrimaryAdminError("");
        setPrimaryAdminOpen(true);
    };

    const closePrimaryAdminModal = () => {
        if (primaryAdminSaving) return;
        setPrimaryAdminOpen(false);
        setPrimaryAdminError("");
    };

    const handlePrimaryAdminFieldChange = (field, value) => {
        setPrimaryAdminForm((prev) => ({ ...prev, [field]: value }));
        if (primaryAdminError) setPrimaryAdminError("");
    };

    const assignPrimaryAdmin = async (e) => {
        e.preventDefault();
        if (!selectedOrgId) return;
        setPrimaryAdminError("");
        setPrimaryAdminSaving(true);

        try {
            await api.put(`/access-control/organizations/${selectedOrgId}/members/${primaryAdminForm.membershipId}/primary-admin`);
            toast.success("Primary admin assigned successfully");
            closePrimaryAdminModal();
            await loadOrgData(selectedOrgId);
        } catch (requestError) {
            setPrimaryAdminError(apiErrorMessage(requestError, "Unable to assign primary admin"));
        } finally {
            setPrimaryAdminSaving(false);
        }
    };

    const transferPrimaryAdmin = async (e) => {
        e.preventDefault();
        if (!selectedOrgId) return;
        setPrimaryAdminError("");
        setPrimaryAdminSaving(true);

        try {
            await api.put(`/access-control/organizations/${selectedOrgId}/members/${primaryAdminForm.membershipId}/transfer-primary-admin`);
            toast.success("Primary admin transferred successfully");
            closePrimaryAdminModal();
            await loadOrgData(selectedOrgId);
        } catch (requestError) {
            setPrimaryAdminError(apiErrorMessage(requestError, "Unable to transfer primary admin"));
        } finally {
            setPrimaryAdminSaving(false);
        }
    };

    const getMemberOptions = useMemo(() => {
        return members.filter(isMemberActive).map(m => ({
            value: m.userId,
            label: `${m.userName || m.name || `User #${m.userId}`}${m.email ? ` (${m.email})` : ""}`,
        }));
    }, [members]);

    const filteredGrants = useMemo(() => {
        let filtered = grants;
        if (grantUserFilter) {
            filtered = filtered.filter(g => g.delegateId == grantUserFilter);
        }
        return filtered;
    }, [grants, grantUserFilter]);



    // Close 3-dots menu on window click
    useEffect(() => {
        const handleOutsideClick = () => setActionMenuUserId(null);
        window.addEventListener("click", handleOutsideClick);
        return () => window.removeEventListener("click", handleOutsideClick);
    }, []);

    // The open row menu is fixed to the viewport: close it on scroll or resize so it never
    // detaches from its row.
    useEffect(() => {
        if (actionMenuUserId == null) return undefined;
        const closeMenu = () => setActionMenuUserId(null);
        window.addEventListener("scroll", closeMenu, true);
        window.addEventListener("resize", closeMenu);
        return () => {
            window.removeEventListener("scroll", closeMenu, true);
            window.removeEventListener("resize", closeMenu);
        };
    }, [actionMenuUserId]);

    const toggleActionMenu = (event, memberId) => {
        event.stopPropagation();
        if (actionMenuUserId === memberId) {
            setActionMenuUserId(null);
            return;
        }
        const rect = event.currentTarget.getBoundingClientRect();
        const estimatedMenuHeight = 320;
        const right = Math.max(8, window.innerWidth - rect.right);
        const openUpward = rect.bottom + estimatedMenuHeight > window.innerHeight
            && rect.top > estimatedMenuHeight;
        setActionMenuPos(
            openUpward
                ? { bottom: window.innerHeight - rect.top + 4, right }
                : { top: rect.bottom + 4, right }
        );
        setActionMenuUserId(memberId);
    };

    return (
        <div className="w-full max-w-[1580px] mx-auto px-4 sm:px-6 py-6 font-sans text-slate-800 antialiased bg-white min-h-screen">
            <style>{`
                .create-role-btn {
                    min-width: 9.5em;
                    padding: 0 1.4em;
                    height: 2.9em;
                    border-radius: 30em;
                    font-size: 13.5px;
                    font-family: inherit;
                    border: none !important;
                    outline: none !important;
                    background: linear-gradient(to right, #3730a3 0%, #4f46e5 100%) !important;
                    color: #ffffff !important;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    gap: 7px;
                    font-weight: 600;
                    cursor: pointer;
                    box-shadow: 0 4px 14px -1px rgba(79, 70, 229, 0.4), 0 2px 6px -1px rgba(55, 48, 163, 0.2) !important;
                    transition: all 0.25s ease !important;
                    white-space: nowrap;
                }

                .create-role-btn:hover {
                    background: linear-gradient(to right, #312e81 0%, #4338ca 100%) !important;
                    color: #ffffff !important;
                }

                .create-role-btn:disabled {
                    opacity: 0.5;
                    cursor: not-allowed;
                }

                .create-role-btn-secondary {
                    min-width: 7.5em;
                    padding: 0 1.25em;
                    height: 2.9em;
                    border-radius: 30em;
                    font-size: 13.5px;
                    font-family: inherit;
                    border: none !important;
                    outline: none !important;
                    background: #f1f5f9;
                    color: #475569;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    gap: 6px;
                    font-weight: 600;
                    cursor: pointer;
                    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
                    transition: all 0.2s ease;
                    white-space: nowrap;
                }

                .create-role-btn-secondary:hover {
                    background: #e2e8f0;
                    color: #1e293b;
                }

                .user-action-menu {
                    background: #ffffff !important;
                    border-radius: 16px !important;
                    box-shadow: 0 10px 30px -4px rgba(0, 0, 0, 0.12), 0 4px 12px -2px rgba(0, 0, 0, 0.08) !important;
                    border: 1px solid #f1f5f9 !important;
                    padding: 6px !important;
                    min-width: 190px !important;
                }

                .user-action-item {
                    width: 100% !important;
                    padding: 8px 12px !important;
                    border: none !important;
                    outline: none !important;
                    background: transparent !important;
                    display: flex !important;
                    align-items: center !important;
                    gap: 10px !important;
                    font-size: 13px !important;
                    font-weight: 500 !important;
                    border-radius: 10px !important;
                    cursor: pointer !important;
                    transition: background 0.15s ease, color 0.15s ease !important;
                    text-align: left !important;
                }

                .user-action-item:hover {
                    background: #f8fafc !important;
                }
            `}</style>
            {/* HEADER */}
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
                <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block mb-0.5">
                        Organization Administration
                    </span>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                        {organization?.name || "Organization"}
                    </h1>
                </div>

                <div className="flex items-center gap-3 flex-wrap">
                    {availableOrgs.length > 1 && (
                        <select
                            aria-label="Select organization"
                            value={selectedOrgId}
                            onChange={(e) => setSelectedOrgId(e.target.value)}
                            className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl text-xs font-medium text-slate-700 px-3 py-2 focus:outline-none focus:border-indigo-500 cursor-pointer"
                        >
                            <option value="">Select organization...</option>
                            {availableOrgs.map((org) => (
                                <option key={org.id} value={String(org.id)}>{org.name}</option>
                            ))}
                        </select>
                    )}

                    {canCreateUser && selectedOrgId && (
                        <div className="shrink-0">
                            <button
                                type="button"
                                className="create-role-btn"
                                onClick={openCreate}
                            >
                                <Plus size={16} />
                                <span>Add Member</span>
                            </button>
                        </div>
                    )}
                </div>
            </header>

            {/* NAVIGATION TABS */}
            <div
                style={{ background: "#ffffff", backgroundColor: "#ffffff" }}
                className="flex items-center gap-6 border-b border-slate-200 px-4 sm:px-6 overflow-x-auto mb-4"
            >
                {[
                    { id: "overview", label: "Overview", icon: House },
                    { id: "members", label: "Members", icon: Users, count: members.length },
                    { id: "stores", label: "Stores", icon: Store, count: stores.length },
                    { id: "roles", label: "Roles & Permissions", icon: ShieldCheck, count: allRoles.length },
                    { id: "grants", label: "Admin Authorities", icon: KeyRound },
                    { id: "settings", label: "Settings", icon: Settings },
                ].map((tab) => (
                    <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                            setActiveTab(tab.id);
                            setSearch("");
                            setPage(1);
                        }}
                        style={{
                            background: "transparent",
                            backgroundColor: "transparent",
                            borderTop: "none",
                            borderLeft: "none",
                            borderRight: "none",
                            borderBottom: activeTab === tab.id ? "2px solid #4f46e5" : "2px solid transparent",
                            outline: "none",
                            boxShadow: "none",
                        }}
                        className={`org-tab-btn flex items-center gap-2 py-3 px-1 text-xs font-semibold -mb-px transition-all whitespace-nowrap cursor-pointer ${
                            activeTab === tab.id
                                ? "text-indigo-600 font-bold"
                                : "text-slate-500 hover:text-slate-800"
                        }`}
                    >
                        <tab.icon size={15} />
                        <span>{tab.label}</span>
                        {tab.count !== undefined && (
                            <span
                                style={{
                                    backgroundColor: activeTab === tab.id ? "#eef2ff" : "#f1f5f9",
                                    color: activeTab === tab.id ? "#4338ca" : "#64748b",
                                }}
                                className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                            >
                                {tab.count}
                            </span>
                        )}
                    </button>
                ))}
            </div>

            {/* OVERVIEW TAB */}
            {activeTab === "overview" && (
                <div className="space-y-6">
                    {/* ORG INFO CARDS */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="p-5 rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
                            <div className="flex items-center justify-between">
                                <span className="text-[11px] uppercase tracking-wider text-slate-400 font-bold block mb-1">
                                    Total Members
                                </span>
                                <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-600 flex items-center justify-center">
                                    <Users size={18} />
                                </div>
                            </div>
                            <div className="mt-2 text-2xl font-bold text-slate-900 tracking-tight">
                                {members.length}
                            </div>
                        </div>
                        <div className="p-5 rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
                            <div className="flex items-center justify-between">
                                <span className="text-[11px] uppercase tracking-wider text-slate-400 font-bold block mb-1">
                                    Active Members
                                </span>
                                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center">
                                    <CheckCircle2 size={18} />
                                </div>
                            </div>
                            <div className="mt-2 text-2xl font-bold text-slate-900 tracking-tight">
                                {members.filter(isMemberActive).length}
                            </div>
                        </div>
                        <div className="p-5 rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
                            <div className="flex items-center justify-between">
                                <span className="text-[11px] uppercase tracking-wider text-slate-400 font-bold block mb-1">
                                    Stores
                                </span>
                                <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center">
                                    <Building2 size={18} />
                                </div>
                            </div>
                            <div className="mt-2 text-2xl font-bold text-slate-900 tracking-tight">
                                {stores.length}
                            </div>
                        </div>
                        <div className="p-5 rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
                            <div className="flex items-center justify-between">
                                <span className="text-[11px] uppercase tracking-wider text-slate-400 font-bold block mb-1">
                                    Roles & Permissions
                                </span>
                                <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-600 flex items-center justify-center">
                                    <ShieldCheck size={18} />
                                </div>
                            </div>
                            <div className="mt-2 text-2xl font-bold text-slate-900 tracking-tight">
                                {allRoles.length}
                            </div>
                        </div>
                    </div>

                    {/* PRIMARY ADMIN */}
                    <div className="p-5 rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
                        <div className="flex items-center justify-between mb-4">
                            <h3 className="text-base font-semibold text-slate-900">
                                Primary Admin
                            </h3>
                            {(activePrimaryAdmin ? canTransferPrimaryAdmin : canAssignPrimaryAdmin) && (
                                <>
                                    {activePrimaryAdmin ? (
                                        <button
                                            type="button"
                                            onClick={() => openPrimaryAdminModal("transfer")}
                                            className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 transition-colors"
                                        >
                                            <ArrowLeftRight size={12} className="inline mr-1.5" />
                                            <span>Transfer Primary Admin</span>
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => openPrimaryAdminModal("assign")}
                                            className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition-colors"
                                        >
                                            <Plus size={12} className="inline mr-1.5" />
                                            <span>Assign Primary Admin</span>
                                        </button>
                                    )}
                                </>
                            )}
                        </div>
                        <div className="p-4 rounded-xl border border-slate-200/90 bg-white shadow-2xs">
                            {activePrimaryAdmin ? (
                                <>
                                    <div className="flex items-center gap-3">
                                        <div className="w-12 h-12 rounded-full bg-purple-100 text-purple-600 font-bold text-sm flex items-center justify-center shrink-0">
                                            {initials(activePrimaryAdmin.name)}
                                        </div>
                                        <div>
                                            <div className="font-semibold text-slate-900 text-sm">
                                                {activePrimaryAdmin.name}
                                            </div>
                                            {activePrimaryAdmin.email && (
                                                <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                                                    <Mail size={12} className="text-slate-400 shrink-0" />
                                                    <span className="truncate">{activePrimaryAdmin.email}</span>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </>
                            ) : (
                                <div className="text-center py-4 text-slate-500">
                                    No Primary Admin assigned
                                </div>
                            )}
                        </div>
                    </div>

                    {/* QUICK ACTIONS */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <button
                            type="button"
                            className="p-4 rounded-2xl border border-slate-200/90 bg-white shadow-2xs hover:bg-slate-50 transition-colors text-left"
                            onClick={() => { setActiveTab("members"); }}
                        >
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center">
                                    <Users size={18} />
                                </div>
                                <div>
                                    <span className="text-sm font-semibold text-slate-900 block">Manage Members</span>
                                    <span className="text-xs text-slate-500">View, add, edit members</span>
                                </div>
                            </div>
                        </button>
                        <button
                            type="button"
                            className="p-4 rounded-2xl border border-slate-200/90 bg-white shadow-2xs hover:bg-slate-50 transition-colors text-left"
                            onClick={() => { setActiveTab("stores"); }}
                        >
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center">
                                    <Building2 size={18} />
                                </div>
                                <div>
                                    <span className="text-sm font-semibold text-slate-900 block">Manage Stores</span>
                                    <span className="text-xs text-slate-500">{stores.length} stores</span>
                                </div>
                            </div>
                        </button>
                        <button
                            type="button"
                            className="p-4 rounded-2xl border border-slate-200/90 bg-white shadow-2xs hover:bg-slate-50 transition-colors text-left"
                            onClick={() => { setActiveTab("roles"); }}
                        >
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-600 flex items-center justify-center">
                                    <ShieldCheck size={18} />
                                </div>
                                <div>
                                    <span className="text-sm font-semibold text-slate-900 block">Roles & Permissions</span>
                                    <span className="text-xs text-slate-500">{allRoles.length} roles</span>
                                </div>
                            </div>
                        </button>
                        <button
                            type="button"
                            className="p-4 rounded-2xl border border-slate-200/90 bg-white shadow-2xs hover:bg-slate-50 transition-colors text-left"
                            onClick={() => { setActiveTab("grants"); }}
                        >
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center">
                                    <KeyRound size={18} />
                                </div>
                                <div>
                                    <span className="text-sm font-semibold text-slate-900 block">Admin Authorities</span>
                                    <span className="text-xs text-slate-500">Grants & delegation</span>
                                </div>
                            </div>
                        </button>
                    </div>
                </div>
            )}

            {/* MEMBERS TAB */}
            {activeTab === "members" && (
                <section className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
                    {/* TOOLBAR */}
                    <div className="p-4 sm:px-6 sm:py-3.5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white">
                        <div className="flex items-center gap-2.5">
                            <h2 className="text-base font-semibold text-slate-900 tracking-tight">All Members</h2>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200/70">
                                {filteredMembers.length} records
                            </span>
                        </div>
                        <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
                            <div className="relative w-full sm:w-72 md:w-80">
                                <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                                <input type="text" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search by name, email, phone..." className="w-full pl-9 pr-3.5 py-2 bg-white border border-slate-200 hover:border-slate-300 rounded-xl text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 transition-colors shadow-2xs" />
                            </div>
                            <select aria-label="Filter by role" value={roleFilter} onChange={(e) => { setRoleFilter(e.target.value); setPage(1); }} className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl text-xs font-medium text-slate-700 px-3 py-2 focus:outline-none focus:border-indigo-500 transition-colors cursor-pointer shadow-2xs">
                                <option value="ALL">All roles</option>
                                <option value="STORE_OWNER">Store Manager</option>
                                <option value="CASHIER">Store Cashier</option>
                                <option value="SALESPERSON">Salesperson</option>
                                <option value="PROCUREMENT">Procurement</option>
                            </select>
                            <select aria-label="Filter by store" value={storeFilter} onChange={(e) => { setStoreFilter(e.target.value); setPage(1); }} className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl text-xs font-medium text-slate-700 px-3 py-2 focus:outline-none focus:border-indigo-500 transition-colors cursor-pointer shadow-2xs max-w-[140px] truncate">
                                <option value="ALL">All stores</option>
                                {stores.map((store) => (
                                    <option key={store.id} value={String(store.id)}>{store.storeName}</option>
                                ))}
                            </select>
                        </div>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b-2 border-slate-200 bg-white text-black text-xs font-bold uppercase tracking-wider">
                                    <th className="py-3 px-5 sm:px-6 text-black border-r border-slate-200/80">Team Member & Contact</th>
                                    <th className="py-3 px-4 text-black border-r border-slate-200/80">Role & Scope</th>
                                    <th className="py-3 px-4 text-black border-r border-slate-200/80">Assigned Store</th>
                                    <th className="py-3 px-4 text-black border-r border-slate-200/80">Account Status</th>
                                    <th className="py-3 px-5 sm:px-6 text-black text-right">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200/70 text-sm">
                                {loading ? (
                                    <tr>
                                        <td colSpan={5} className="py-12 text-center text-slate-400 text-sm font-medium">
                                            <div className="flex items-center justify-center gap-2">
                                                <svg className="animate-spin h-5 w-5 text-indigo-600" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"/></svg>
                                                <span>Loading members...</span>
                                            </div>
                                        </td>
                                    </tr>
                                ) : visibleMembers.length === 0 ? (
                                    <tr>
                                        <td colSpan={5} className="py-12 text-center text-slate-400 text-sm font-medium">
                                            No members found matching your criteria.
                                        </td>
                                    </tr>
                                ) : (
                                    visibleMembers.map((member) => {
                                        const isSelected = selectedId === member.id && detailsDrawerOpen;
                                        const isMenuOpen = actionMenuUserId === member.id;

                                        return (
                                            <tr
                                                key={member.id}
                                                onClick={() => openDetails(member)}
                                                className={`transition-colors cursor-pointer group ${
                                                    isSelected ? "bg-slate-50" : "hover:bg-slate-50/80"
                                                }`}
                                            >
                                                <td className="py-3.5 px-5 sm:px-6 border-r border-slate-200/60">
                                                    <div className="flex items-center gap-3">
                                                        <div className={`w-9 h-9 rounded-xl ${getAvatarStyle(member.role, member.roleName)} font-bold text-xs flex items-center justify-center shrink-0 tracking-wide`}>
                                                            {initials(member.name)}
                                                        </div>
                                                        <div className="min-w-0">
                                                            <div className="font-semibold text-slate-900 text-sm">
                                                                {member.name}
                                                            </div>
                                                            <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                                                                <span title={member.email} className="flex items-center gap-1.5 truncate max-w-[190px] sm:max-w-[240px]">
                                                                    <Mail size={12} className="text-slate-400 shrink-0" />
                                                                    <span className="truncate">{member.email}</span>
                                                                </span>
                                                                {member.phone && (
                                                                    <>
                                                                        <span className="text-slate-300">·</span>
                                                                        <span className="font-mono text-[11px] text-slate-500 flex items-center gap-1 shrink-0">
                                                                            <Phone size={11} className="text-slate-400 shrink-0" />
                                                                            <span>{member.phone}</span>
                                                                        </span>
                                                                    </>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>
                                                </td>

                                                <td className="py-3.5 px-4 border-r border-slate-200/60">
                                                    {(() => {
                                                        const RoleIcon = getRoleIcon(member.role, member.roleName);
                                                        return (
                                                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border ${getRoleBadge(member.role, member.roleName)}`}>
                                                                <RoleIcon size={12} strokeWidth={2.4} />
                                                                <span>{getRoleDisplay(member.role, member.roleName)}</span>
                                                            </span>
                                                        );
                                                    })()}
                                                </td>

                                                <td className="py-3.5 px-4 border-r border-slate-200/60">
                                                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-50 border border-slate-200/80 text-slate-700">
                                                        <Building2 size={13} className="text-slate-400 shrink-0" />
                                                        <span>{member.storeName || "Organization"}</span>
                                                    </div>
                                                </td>

                                                <td className="py-3.5 px-4 border-r border-slate-200/60">
                                                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${
                                                        isMemberActive(member)
                                                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200/80"
                                                            : "bg-slate-100 text-slate-600 border border-slate-200/80"
                                                    }`}>
                                                        <span className={`w-1.5 h-1.5 rounded-full ${isMemberActive(member) ? "bg-emerald-500" : "bg-slate-400"}`} />
                                                        {isMemberActive(member) ? "Active" : (member.status || "Inactive")}
                                                    </span>
                                                </td>

                                                <td className="py-3.5 px-4 sm:px-6 text-right relative" onClick={(e) => e.stopPropagation()}>
                                                    <div className="inline-flex items-center justify-end gap-1">
                                                    <button
                                                        type="button"
                                                        title="View details"
                                                        aria-label={`View details for ${member.name}`}
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setActionMenuUserId(null);
                                                            openDetails(member);
                                                        }}
                                                        className="w-8 h-8 rounded-lg border-0 bg-transparent hover:bg-slate-100 text-slate-500 hover:text-slate-800 inline-flex items-center justify-center transition-colors cursor-pointer"
                                                    >
                                                        <Eye size={16} />
                                                    </button>

                                                    {canEditMember(member) && (
                                                        <button
                                                            type="button"
                                                            title="Edit member"
                                                            aria-label={`Edit ${member.name}`}
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setActionMenuUserId(null);
                                                                openEdit(member);
                                                            }}
                                                            className="w-8 h-8 rounded-lg border-0 bg-transparent hover:bg-blue-50 text-blue-600 hover:text-blue-700 inline-flex items-center justify-center transition-colors cursor-pointer"
                                                        >
                                                            <Pencil size={16} />
                                                        </button>
                                                    )}

                                                    <button
                                                        type="button"
                                                        title="Member options"
                                                        onClick={(e) => toggleActionMenu(e, member.id)}
                                                        className="w-8 h-8 rounded-lg border-0 bg-transparent hover:bg-slate-100 text-slate-500 hover:text-slate-800 inline-flex items-center justify-center transition-colors cursor-pointer"
                                                    >
                                                        <MoreVertical size={16} />
                                                    </button>
                                                    </div>

                                                    {isMenuOpen && (
                                                        <div className="user-action-menu fixed z-50 text-left animate-in fade-in zoom-in-95 duration-150" style={actionMenuPos || undefined} onClick={(e) => e.stopPropagation()}>
                                                            <button type="button" onClick={() => { setActionMenuUserId(null); openDetails(member); }} className="user-action-item text-slate-700">
                                                                <Eye size={15} className="text-slate-400" />
                                                                <span>View Details</span>
                                                            </button>

                                                            {canEditMember(member) && (
                                                                <button type="button" onClick={() => { setActionMenuUserId(null); openEdit(member); }} className="user-action-item text-blue-600 hover:text-blue-700">
                                                                    <Pencil size={15} />
                                                                    <span>Edit Member</span>
                                                                </button>
                                                            )}

                                                            {membershipLifecycleActions(member).includes("SUSPENDED") && (
                                                                <button type="button" onClick={() => { setActionMenuUserId(null); changeMembershipStatus(member, "SUSPENDED"); }} className="user-action-item text-amber-600 hover:text-amber-700">
                                                                    <Power size={15} />
                                                                    <span>Suspend Membership</span>
                                                                </button>
                                                            )}

                                                            {membershipLifecycleActions(member).includes("ACTIVE") && (
                                                                <button type="button" onClick={() => { setActionMenuUserId(null); changeMembershipStatus(member, "ACTIVE"); }} className="user-action-item text-emerald-600 hover:text-emerald-700">
                                                                    <Power size={15} />
                                                                    <span>Reactivate Membership</span>
                                                                </button>
                                                            )}

                                                            {membershipLifecycleActions(member).includes("REVOKED") && (
                                                                <button type="button" onClick={() => { setActionMenuUserId(null); changeMembershipStatus(member, "REVOKED"); }} className="user-action-item text-red-600 hover:text-red-700">
                                                                    <UserMinus size={15} />
                                                                    <span>Revoke Membership</span>
                                                                </button>
                                                            )}

                                                            {canManageStoreAccess && (
                                                                <button type="button" onClick={() => { setActionMenuUserId(null); openStoreAccess(member); }} className="user-action-item text-indigo-600 hover:text-indigo-700">
                                                                    <ShieldCheck size={15} />
                                                                    <span>Store Access</span>
                                                                </button>
                                                            )}

                                                            {canAssignRoles && (
                                                                <button type="button" onClick={() => { setActionMenuUserId(null); openRoleAssignments(member); }} className="user-action-item text-purple-600 hover:text-purple-700">
                                                                    <KeyRound size={15} />
                                                                    <span>Role Assignments</span>
                                                                </button>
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
                            {filteredMembers.length
                                ? `${(currentPage - 1) * pageSize + 1}-${Math.min(currentPage * pageSize, filteredMembers.length)} of ${filteredMembers.length} records`
                                : "0 records"}
                        </div>

                        <div className="flex items-center gap-3">
                            <select aria-label="Rows per page" value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }} className="bg-white border border-slate-200 hover:border-slate-300 rounded-lg px-2.5 py-1 text-xs text-slate-700 focus:outline-none focus:border-indigo-500 cursor-pointer shadow-2xs">
                                <option value={5}>5 / page</option>
                                <option value={10}>10 / page</option>
                                <option value={20}>20 / page</option>
                                <option value={50}>50 / page</option>
                            </select>

                            <div className="flex items-center gap-1">
                                <button type="button" disabled={currentPage === 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center text-slate-600 transition-colors cursor-pointer"><ChevronLeft size={14} /></button>
                                <span className="px-2 font-semibold text-slate-800">{currentPage}</span>
                                <button type="button" disabled={currentPage === totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))} className="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center text-slate-600 transition-colors cursor-pointer"><ChevronRight size={14} /></button>
                            </div>
                        </div>
                    </div>
                </section>
            )}

            {/* STORES TAB */}
            {activeTab === "stores" && (
                <section className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
                    <div className="p-4 sm:px-6 sm:py-3.5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white">
                        <div className="flex items-center gap-2.5">
                            <h2 className="text-base font-semibold text-slate-900 tracking-tight">Stores</h2>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200/70">
                                {stores.length} stores
                            </span>
                        </div>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b-2 border-slate-200 bg-white text-black text-xs font-bold uppercase tracking-wider">
                                    <th className="py-3 px-5 sm:px-6 text-black border-r border-slate-200/80">Store</th>
                                    <th className="py-3 px-4 text-black border-r border-slate-200/80">Code</th>
                                    <th className="py-3 px-4 text-black border-r border-slate-200/80">Type</th>
                                    <th className="py-3 px-4 text-black border-r border-slate-200/80">Status</th>
                                    <th className="py-3 px-5 sm:px-6 text-black text-right">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200/70 text-sm">
                                {stores.length === 0 ? (
                                    <tr>
                                        <td colSpan={5} className="py-12 text-center text-slate-400 text-sm font-medium">
                                            No stores in this organization.
                                        </td>
                                    </tr>
                                ) : (
                                    stores.map((store) => (
                                        <tr key={store.id} className="transition-colors cursor-pointer group hover:bg-slate-50/80">
                                            <td className="py-3.5 px-5 sm:px-6 border-r border-slate-200/60">
                                                <div className="font-semibold text-slate-900 text-sm">{store.storeName}</div>
                                                {store.ownerName && (
                                                    <div className="text-xs text-slate-500 mt-0.5">{store.ownerName}</div>
                                                )}
                                            </td>
                                            <td className="py-3.5 px-4 border-r border-slate-200/60">
                                                <span className="font-mono text-xs font-medium text-slate-600 bg-slate-50 px-2 py-0.5 rounded border border-slate-200/70 tracking-tight">{store.storeCode}</span>
                                            </td>
                                            <td className="py-3.5 px-4 border-r border-slate-200/60">
                                                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${store.storeType === "WAREHOUSE" ? "bg-indigo-50 text-indigo-700 border border-indigo-200/80" : "bg-blue-50 text-blue-700 border border-blue-200/80"}`}>
                                                    {store.storeType === "WAREHOUSE" ? "Warehouse" : "Main Store"}
                                                </span>
                                            </td>
                                            <td className="py-3.5 px-4 border-r border-slate-200/60">
                                                <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${store.isActive ? "bg-emerald-50 text-emerald-700 border border-emerald-200/80" : "bg-slate-100 text-slate-600 border border-slate-200/80"}`}>
                                                    <span className={`w-1.5 h-1.5 rounded-full ${store.isActive ? "bg-emerald-500" : "bg-slate-400"}`} />
                                                    {store.isActive ? "Active" : "Inactive"}
                                                </span>
                                            </td>
                                            <td className="py-3.5 px-4 sm:px-6 text-right">
                                                <button type="button" className="w-8 h-8 rounded-lg border-0 bg-transparent hover:bg-slate-100 text-slate-500 hover:text-slate-800 inline-flex items-center justify-center transition-colors cursor-pointer" title="View store"><Eye size={15} /></button>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}

            {/* ROLES TAB */}
            {activeTab === "roles" && (
                <section className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
                    <div className="p-4 sm:px-6 sm:py-3.5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white">
                        <div className="flex items-center gap-2.5">
                            <h2 className="text-base font-semibold text-slate-900 tracking-tight">Roles & Permissions</h2>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200/70">{allRoles.length} roles</span>
                        </div>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b-2 border-slate-200 bg-white text-black text-xs font-bold uppercase tracking-wider">
                                    <th className="py-3 px-5 sm:px-6 text-black border-r border-slate-200/80">Role Name</th>
                                    <th className="py-3 px-4 text-black border-r border-slate-200/80">Scope</th>
                                    <th className="py-3 px-4 text-black border-r border-slate-200/80">Store</th>
                                    <th className="py-3 px-4 text-black border-r border-slate-200/80">Status</th>
                                    <th className="py-3 px-4 text-black border-r border-slate-200/80">Permissions</th>
                                    <th className="py-3 px-5 sm:px-6 text-black text-right">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200/70 text-sm">
                                {allRoles.length === 0 ? (
                                    <tr><td colSpan={6} className="py-12 text-center text-slate-400 text-sm font-medium">No roles found.</td></tr>
                                ) : (
                                    allRoles.map((role) => (
                                        <tr key={role.id} className="transition-colors cursor-pointer group hover:bg-slate-50/80">
                                            <td className="py-3.5 px-5 sm:px-6 border-r border-slate-200/60">
                                                <div className="font-semibold text-slate-900 text-sm">{role.name}</div>
                                            </td>
                                            <td className="py-3.5 px-4 border-r border-slate-200/60">
                                                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${role.scope === "SYSTEM" ? "bg-purple-50 text-purple-700 border border-purple-200/80" : "bg-blue-50 text-blue-700 border border-blue-200/80"}`}>
                                                    {role.scope}
                                                </span>
                                            </td>
                                            <td className="py-3.5 px-4 border-r border-slate-200/60">
                                                {role.store?.storeName || (role.scope === "SYSTEM" ? "Platform" : "—")}
                                            </td>
                                            <td className="py-3.5 px-4 border-r border-slate-200/60">
                                                <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${role.active ? "bg-emerald-50 text-emerald-700 border border-emerald-200/80" : "bg-slate-100 text-slate-600 border border-slate-200/80"}`}>
                                                    <span className={`w-1.5 h-1.5 rounded-full ${role.active ? "bg-emerald-500" : "bg-slate-400"}`} />
                                                    {role.active ? "Active" : "Inactive"}
                                                </span>
                                            </td>
                                            <td className="py-3.5 px-4 border-r border-slate-200/60">
                                                <span className="text-xs text-slate-500">{role.permissions?.length || 0} permissions</span>
                                            </td>
                                            <td className="py-3.5 px-4 sm:px-6 text-right">
                                                <button type="button" className="w-8 h-8 rounded-lg border-0 bg-transparent hover:bg-slate-100 text-slate-500 hover:text-slate-800 inline-flex items-center justify-center transition-colors cursor-pointer"><MoreVertical size={16} /></button>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}

            {/* GRANTS TAB */}
            {activeTab === "grants" && canViewAdminGrants && (
                <section className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
                    <div className="p-4 sm:px-6 sm:py-3.5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white">
                        <div className="flex items-center gap-2.5">
                            <h2 className="text-base font-semibold text-slate-900 tracking-tight">Admin Authority Grants</h2>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200/70">
                                {filteredGrants.length} grants
                            </span>
                        </div>
                        <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
                            <select
                                aria-label="Filter by user"
                                value={grantUserFilter}
                                onChange={(e) => setGrantUserFilter(e.target.value)}
                                className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl text-xs font-medium text-slate-700 px-3 py-2 focus:outline-none focus:border-indigo-500 transition-colors cursor-pointer shadow-2xs max-w-[200px] truncate"
                            >
                                <option value="">All users</option>
                                {getMemberOptions.map((opt) => (
                                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                                ))}
                            </select>
                            <button
                                type="button"
                                className="create-role-btn"
                                onClick={openGrantModal}
                            >
                                <Plus size={16} />
                                <span>Create Grant</span>
                            </button>
                        </div>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b-2 border-slate-200 bg-white text-black text-xs font-bold uppercase tracking-wider">
                                    <th className="py-3 px-5 sm:px-6 text-black border-r border-slate-200/80">Delegator</th>
                                    <th className="py-3 px-4 text-black border-r border-slate-200/80">Delegate</th>
                                    <th className="py-3 px-4 text-black border-r border-slate-200/80">Authority</th>
                                    <th className="py-3 px-4 text-black border-r border-slate-200/80">Scope</th>
                                    <th className="py-3 px-4 text-black border-r border-slate-200/80">Store</th>
                                    <th className="py-3 px-4 text-black border-r border-slate-200/80">Expires</th>
                                    <th className="py-3 px-4 text-black border-r border-slate-200/80">Status</th>
                                    <th className="py-3 px-5 sm:px-6 text-black text-right">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200/70 text-sm">
                                {grantsLoading ? (
                                    <tr>
                                        <td colSpan={8} className="py-12 text-center text-slate-400 text-sm font-medium">
                                            <div className="flex items-center justify-center gap-2">
                                                <svg className="animate-spin h-5 w-5 text-indigo-600" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"/></svg>
                                                <span>Loading grants...</span>
                                            </div>
                                        </td>
                                    </tr>
                                ) : filteredGrants.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="py-12 text-center text-slate-400 text-sm font-medium">
                                            No grants found.
                                        </td>
                                    </tr>
                                ) : (
                                    filteredGrants.map((grant) => (
                                        <tr key={grant.id} className="transition-colors hover:bg-slate-50/80">
                                            <td className="py-3.5 px-5 sm:px-6 border-r border-slate-200/60">
                                                <div className="font-semibold text-slate-900 text-sm">
                                                    {grant.delegatorId}
                                                </div>
                                            </td>
                                            <td className="py-3.5 px-4 border-r border-slate-200/60">
                                                <div className="font-medium text-slate-900 text-sm">
                                                    {members.find(m => m.userId == grant.delegateId)?.name || `User ${grant.delegateId}`}
                                                </div>
                                            </td>
                                            <td className="py-3.5 px-4 border-r border-slate-200/60">
                                                <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200/80">
                                                    {grant.authority}
                                                </span>
                                            </td>
                                            <td className="py-3.5 px-4 border-r border-slate-200/60">
                                                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${grant.scope === "SYSTEM" ? "bg-purple-50 text-purple-700 border border-purple-200/80" : grant.scope === "ORGANIZATION" ? "bg-blue-50 text-blue-700 border border-blue-200/80" : "bg-amber-50 text-amber-700 border border-amber-200/80"}`}>
                                                    {grant.scope}
                                                </span>
                                            </td>
                                            <td className="py-3.5 px-4 border-r border-slate-200/60">
                                                {grant.storeId ? (
                                                    <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-50 border border-slate-200/80 text-slate-700">
                                                        Store #{grant.storeId}
                                                    </span>
                                                ) : (
                                                    <span className="text-slate-400">—</span>
                                                )}
                                            </td>
                                            <td className="py-3.5 px-4 border-r border-slate-200/60">
                                                {grant.expiresAt ? (
                                                    <span className="text-xs text-slate-600">
                                                        {new Date(grant.expiresAt).toLocaleDateString()}
                                                    </span>
                                                ) : (
                                                    <span className="text-slate-400 text-xs">Never</span>
                                                )}
                                            </td>
                                            <td className="py-3.5 px-4 border-r border-slate-200/60">
                                                <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${grant.active ? "bg-emerald-50 text-emerald-700 border border-emerald-200/80" : "bg-slate-100 text-slate-600 border border-slate-200/80"}`}>
                                                    <span className={`w-1.5 h-1.5 rounded-full ${grant.active ? "bg-emerald-500" : "bg-slate-400"}`} />
                                                    {grant.active ? "Active" : "Revoked"}
                                                </span>
                                            </td>
                                            <td className="py-3.5 px-4 sm:px-6 text-right">
                                                {grant.active && (
                                                    <button
                                                        type="button"
                                                        onClick={() => revokeGrant(grant.id)}
                                                        disabled={grantSaving}
                                                        className="w-8 h-8 rounded-lg border-0 bg-transparent hover:bg-red-50 text-red-600 hover:text-red-700 inline-flex items-center justify-center transition-colors cursor-pointer"
                                                        title="Revoke grant"
                                                    >
                                                        <Trash2 size={16} />
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}
            {activeTab === "grants" && !canViewAdminGrants && (
                <section className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
                    <div className="p-4 sm:px-6 sm:py-3.5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white">
                        <div className="flex items-center gap-2.5">
                            <h2 className="text-base font-semibold text-slate-900 tracking-tight">Admin Authority Grants</h2>
                        </div>
                    </div>
                    <div className="p-6 text-center text-slate-500">
                        <ShieldCheck size={48} className="mx-auto mb-3 text-slate-300" />
                        <p className="text-slate-600">You do not have permission to view Admin Authority Grants.</p>
                    </div>
                </section>
            )}

            {/* SETTINGS TAB */}
            {activeTab === "settings" && (
                <section className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
                    <div className="p-4 sm:px-6 sm:py-3.5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white">
                        <div className="flex items-center gap-2.5">
                            <h2 className="text-base font-semibold text-slate-900 tracking-tight">Organization Settings</h2>
                        </div>
                    </div>
                    <div className="p-6 space-y-6">
                        <div className="p-5 rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
                            <h3 className="text-base font-semibold text-slate-900 mb-4">Organization Details</h3>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="p-4 rounded-xl border border-slate-200/90 bg-white shadow-2xs">
                                    <span className="text-[11px] uppercase tracking-wider text-slate-400 font-bold block mb-1">Organization Name</span>
                                    <span className="text-sm font-semibold text-slate-900 block">{organization?.name || "—"}</span>
                                </div>
                                <div className="p-4 rounded-xl border border-slate-200/90 bg-white shadow-2xs">
                                    <span className="text-[11px] uppercase tracking-wider text-slate-400 font-bold block mb-1">Organization ID</span>
                                    <span className="text-sm font-semibold font-mono text-slate-900 block">{organization?.id || "—"}</span>
                                </div>
                                <div className="p-4 rounded-xl border border-slate-200/90 bg-white shadow-2xs">
                                    <span className="text-[11px] uppercase tracking-wider text-slate-400 font-bold block mb-1">Status</span>
                                    <span className="text-sm font-semibold text-slate-900 block">{organization?.isActive ? "Active" : "Inactive"}</span>
                                </div>
                            </div>
                        </div>

                        {/* P2: ORGANIZATION QUOTAS */}
                        <div className="p-5 rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
                            <div className="flex items-center justify-between gap-3 mb-1">
                                <h3 className="text-base font-semibold text-slate-900">Organization Quotas</h3>
                                <button
                                    type="button"
                                    onClick={() => loadQuota(selectedOrgId)}
                                    disabled={quotaLoading || !selectedOrgId}
                                    className="create-role-btn-secondary"
                                >
                                    {quotaLoading ? "Loading..." : "Reload"}
                                </button>
                            </div>
                            <p className="text-xs text-slate-500 mb-4">
                                Members count ACTIVE and SUSPENDED memberships (REVOKED do not). Stores count active stores only.
                                A quota that is not configured blocks new members or new stores.
                            </p>

                            {quotaError && (
                                <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200/80 text-red-700 text-sm">
                                    {quotaError}
                                </div>
                            )}

                            {!quota && quotaLoading && (
                                <div className="text-sm text-slate-400">Loading quotas...</div>
                            )}

                            {quota && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    {[
                                        { key: "members", label: "Members", max: quota.maxMembers, used: quota.usedMembers, status: quota.memberQuotaStatus },
                                        { key: "stores", label: "Active Stores", max: quota.maxStores, used: quota.usedStores, status: quota.storeQuotaStatus },
                                    ].map((row) => {
                                        const notConfigured = row.max === null || row.max === undefined;
                                        const used = Number(row.used ?? 0);
                                        const remaining = notConfigured ? null : Math.max(0, Number(row.max) - used);
                                        const statusLabel = notConfigured ? "NOT_CONFIGURED" : (row.status || "");
                                        const statusClass = notConfigured
                                            ? "bg-amber-50 text-amber-800 border-amber-200"
                                            : statusLabel === "OVER_LIMIT"
                                                ? "bg-rose-50 text-rose-700 border-rose-200"
                                                : statusLabel === "FULL"
                                                    ? "bg-orange-50 text-orange-700 border-orange-200"
                                                    : "bg-emerald-50 text-emerald-700 border-emerald-200";
                                        return (
                                            <div key={row.key} className="p-4 rounded-xl border border-slate-200/90 bg-white shadow-2xs">
                                                <div className="flex items-center justify-between mb-3">
                                                    <span className="text-[11px] uppercase tracking-wider text-slate-400 font-bold">{row.label}</span>
                                                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${statusClass}`}>{statusLabel}</span>
                                                </div>
                                                <dl className="grid grid-cols-3 gap-2 text-sm">
                                                    <div>
                                                        <dt className="text-[11px] text-slate-500">Quota</dt>
                                                        <dd className="font-semibold text-slate-900">{notConfigured ? "Not configured" : row.max}</dd>
                                                    </div>
                                                    <div>
                                                        <dt className="text-[11px] text-slate-500">In use</dt>
                                                        <dd className="font-semibold text-slate-900">{used}</dd>
                                                    </div>
                                                    <div>
                                                        <dt className="text-[11px] text-slate-500">Remaining</dt>
                                                        <dd className="font-semibold text-slate-900">{notConfigured ? "—" : remaining}</dd>
                                                    </div>
                                                </dl>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}

                            {quota && canEditQuotas && (
                                <form onSubmit={saveQuota} className="mt-5 pt-5 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                                    <div>
                                        <label htmlFor="quotaMaxMembers" className="block text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1.5">Max members</label>
                                        <input
                                            id="quotaMaxMembers"
                                            type="number"
                                            min="0"
                                            step="1"
                                            value={quotaForm.maxMembers}
                                            onChange={(e) => setQuotaForm((f) => ({ ...f, maxMembers: e.target.value }))}
                                            placeholder="Not configured"
                                            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900"
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="quotaMaxStores" className="block text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1.5">Max stores</label>
                                        <input
                                            id="quotaMaxStores"
                                            type="number"
                                            min="0"
                                            step="1"
                                            value={quotaForm.maxStores}
                                            onChange={(e) => setQuotaForm((f) => ({ ...f, maxStores: e.target.value }))}
                                            placeholder="Not configured"
                                            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900"
                                        />
                                    </div>
                                    <div className="flex justify-end">
                                        <button type="submit" disabled={quotaSaving} className="create-role-btn">
                                            {quotaSaving ? "Saving..." : "Save quotas"}
                                        </button>
                                    </div>
                                </form>
                            )}

                            {quota && !canEditQuotas && (
                                <p className="mt-4 text-xs text-slate-500">Only the Platform Owner can change quotas.</p>
                            )}
                        </div>
                    </div>
                </section>
            )}

            {/* Add Member Modal */}
            {/* MEMBER DETAILS DRAWER */}
            {detailsDrawerOpen && selectedMember && (
                <div
                    role="presentation"
                    onMouseDown={(e) => {
                        if (e.target === e.currentTarget) setDetailsDrawerOpen(false);
                    }}
                    className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 transition-opacity duration-300"
                >
                    <div role="dialog" aria-modal="true" aria-label="Member details" className="w-full max-w-xl h-full bg-white shadow-2xl flex flex-col border-l border-slate-200">
                        <header className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
                            <div className="flex items-center gap-3.5 min-w-0">
                                <div className="w-11 h-11 rounded-full bg-slate-100 border border-slate-200 text-slate-800 font-bold text-sm flex items-center justify-center shrink-0">
                                    {initials(selectedMember.name)}
                                </div>
                                <div className="min-w-0">
                                    <div className="flex items-center gap-2.5">
                                        <h2 className="text-lg font-semibold text-slate-900 truncate">{selectedMember.name}</h2>
                                        <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${isMemberActive(selectedMember) ? "text-emerald-600" : "text-slate-500"}`}>
                                            <span className={`w-2 h-2 rounded-full ${isMemberActive(selectedMember) ? "bg-emerald-500" : "bg-slate-400"}`} />
                                            {selectedMember.status || "UNKNOWN"}
                                        </span>
                                    </div>
                                    <span className="text-xs text-slate-500 mt-0.5 block truncate">{selectedMember.email || "—"}</span>
                                </div>
                            </div>
                            <button type="button" onClick={() => setDetailsDrawerOpen(false)} className="w-8 h-8 rounded-lg border-0 bg-transparent hover:bg-slate-100 text-slate-500 hover:text-slate-800 inline-flex items-center justify-center transition-colors cursor-pointer" aria-label="Close details">
                                <X size={18} />
                            </button>
                        </header>

                        <div className="flex-1 overflow-y-auto p-6 space-y-5">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                {[
                                    ["Email", selectedMember.email || "—"],
                                    ["Phone Number", selectedMember.phone || "—"],
                                    ["Organization", selectedMember.organizationName || organization?.name || "—"],
                                    ["Membership Status", selectedMember.status || "—"],
                                    ["Primary Admin", selectedMember.isPrimaryAdmin ? "Yes" : "No"],
                                    ["Assigned Store", selectedMember.storeName || "Organization (no store)"],
                                    ["Role", selectedMember.roleName || selectedMember.role || "—"],
                                    ["Joined", selectedMember.joinedAt ? new Date(selectedMember.joinedAt).toLocaleString() : "—"],
                                ].map(([label, value]) => (
                                    <div key={label} className="p-4 rounded-xl border border-slate-200/90 bg-white">
                                        <span className="text-[11px] uppercase tracking-wider text-slate-400 font-bold block mb-1">{label}</span>
                                        <span className="text-sm font-semibold text-slate-900 block break-words">{value}</span>
                                    </div>
                                ))}
                            </div>

                            {(canEditMember(selectedMember) || canManageStoreAccess || canAssignRoles) && (
                                <div className="p-5 rounded-2xl border border-slate-200/90 bg-white space-y-3">
                                    <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Management Actions</h3>
                                    <div className="flex flex-wrap gap-2.5">
                                        {canEditMember(selectedMember) && (
                                            <button
                                                type="button"
                                                onClick={() => { setDetailsDrawerOpen(false); openEdit(selectedMember); }}
                                                className="px-4 py-2 rounded-full text-xs font-semibold border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors cursor-pointer"
                                            >
                                                <Pencil size={14} className="inline mr-1.5" />
                                                <span>Edit Member</span>
                                            </button>
                                        )}
                                        {canManageStoreAccess && (
                                            <button
                                                type="button"
                                                onClick={() => { setDetailsDrawerOpen(false); openStoreAccess(selectedMember); }}
                                                className="px-4 py-2 rounded-full text-xs font-semibold border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition-colors cursor-pointer"
                                            >
                                                <ShieldCheck size={14} className="inline mr-1.5" />
                                                <span>Manage Store Access</span>
                                            </button>
                                        )}
                                        {canAssignRoles && (
                                            <button
                                                type="button"
                                                onClick={() => { setDetailsDrawerOpen(false); openRoleAssignments(selectedMember); }}
                                                className="px-4 py-2 rounded-full text-xs font-semibold border border-purple-200 bg-purple-50 text-purple-700 hover:bg-purple-100 transition-colors cursor-pointer"
                                            >
                                                <KeyRound size={14} className="inline mr-1.5" />
                                                <span>Role Assignments</span>
                                            </button>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>

                        <footer className="border-t border-slate-200 px-6 py-4 flex items-center justify-end shrink-0">
                            <button type="button" onClick={() => setDetailsDrawerOpen(false)} className="create-role-btn-secondary">Close</button>
                        </footer>
                    </div>
                </div>
            )}

            {/* EDIT MEMBER MODAL */}
            {editUser && editForm && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
                    <div role="dialog" aria-modal="true" aria-label="Edit member" className="bg-white rounded-2xl w-full max-w-lg mx-auto max-h-[90vh] flex flex-col">
                        <div className="p-5 border-b border-slate-200 flex items-center justify-between shrink-0">
                            <div>
                                <h3 className="text-lg font-semibold text-slate-900">Edit Member</h3>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    Profile details only. Roles are managed in Role Assignments; membership status from the member menu.
                                </p>
                            </div>
                            <button type="button" onClick={closeEdit} disabled={saving} className="w-8 h-8 rounded-lg border-0 bg-transparent hover:bg-slate-100 text-slate-500 hover:text-slate-800 inline-flex items-center justify-center transition-colors cursor-pointer" aria-label="Close edit member">
                                <X size={16} />
                            </button>
                        </div>
                        <form onSubmit={saveEdit} className="p-5 space-y-4 overflow-y-auto">
                            {editError && (
                                <div className="p-3 rounded-lg bg-red-50 border border-red-200/80 text-red-700 text-sm">{editError}</div>
                            )}

                            <div>
                                <label className="block text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1.5" htmlFor="editMemberName">Full Name</label>
                                <input
                                    id="editMemberName"
                                    type="text"
                                    value={editForm.name}
                                    onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900 placeholder:text-slate-400"
                                    required
                                />
                                {editFieldErrors.name && <p className="text-xs text-red-600 mt-1">{editFieldErrors.name}</p>}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1.5" htmlFor="editMemberEmail">Email</label>
                                    <input
                                        id="editMemberEmail"
                                        type="email"
                                        value={editForm.email}
                                        onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900 placeholder:text-slate-400"
                                        required
                                    />
                                    {editFieldErrors.email && <p className="text-xs text-red-600 mt-1">{editFieldErrors.email}</p>}
                                </div>
                                <div>
                                    <label className="block text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1.5" htmlFor="editMemberConfirmEmail">Confirm Email</label>
                                    <input
                                        id="editMemberConfirmEmail"
                                        type="email"
                                        value={editForm.confirmEmail}
                                        onChange={(e) => setEditForm((f) => ({ ...f, confirmEmail: e.target.value }))}
                                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900 placeholder:text-slate-400"
                                        required
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1.5" htmlFor="editMemberPhone">Phone Number</label>
                                <input
                                    id="editMemberPhone"
                                    type="tel"
                                    value={editForm.phone}
                                    onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
                                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900 placeholder:text-slate-400"
                                    required
                                />
                                {editFieldErrors.phone && <p className="text-xs text-red-600 mt-1">{editFieldErrors.phone}</p>}
                            </div>

                            <div>
                                <label className="block text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1.5" htmlFor="editMemberStore">Assigned Store</label>
                                <select
                                    id="editMemberStore"
                                    value={editForm.storeId ? String(editForm.storeId) : ""}
                                    onChange={(e) => setEditForm((f) => ({ ...f, storeId: e.target.value }))}
                                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900 bg-white cursor-pointer"
                                >
                                    <option value="">No store (organization only)</option>
                                    {stores.map((store) => (
                                        <option key={store.id} value={String(store.id)}>
                                            {store.storeName || `Store #${store.id}`}
                                        </option>
                                    ))}
                                </select>
                                <p className="text-xs text-slate-500 mt-1">
                                    Leave empty for a storeless profile (for example, your own storeless admin profile). The server decides whether a store is required.
                                </p>
                                {editFieldErrors.storeId && <p className="text-xs text-red-600 mt-1">{editFieldErrors.storeId}</p>}
                            </div>

                            <div className="pt-1">
                                <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={changePassword}
                                        onChange={(e) => {
                                            setChangePassword(e.target.checked);
                                            if (!e.target.checked) {
                                                setEditForm((f) => ({ ...f, newPassword: "", confirmPassword: "" }));
                                            }
                                        }}
                                    />
                                    <span>Change password</span>
                                </label>
                            </div>

                            {changePassword && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1.5" htmlFor="editMemberNewPassword">New Password</label>
                                        <div className="relative">
                                            <input
                                                id="editMemberNewPassword"
                                                type={showNewPassword ? "text" : "password"}
                                                value={editForm.newPassword}
                                                onChange={(e) => setEditForm((f) => ({ ...f, newPassword: e.target.value }))}
                                                className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900 placeholder:text-slate-400"
                                                autoComplete="new-password"
                                                required
                                            />
                                            <button type="button" onClick={() => setShowNewPassword((v) => !v)} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 border-0 bg-transparent cursor-pointer" aria-label={showNewPassword ? "Hide password" : "Show password"}>
                                                {showNewPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                                            </button>
                                        </div>
                                        {editFieldErrors.newPassword && <p className="text-xs text-red-600 mt-1">{editFieldErrors.newPassword}</p>}
                                    </div>
                                    <div>
                                        <label className="block text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1.5" htmlFor="editMemberConfirmPassword">Confirm Password</label>
                                        <div className="relative">
                                            <input
                                                id="editMemberConfirmPassword"
                                                type={showConfirmPassword ? "text" : "password"}
                                                value={editForm.confirmPassword}
                                                onChange={(e) => setEditForm((f) => ({ ...f, confirmPassword: e.target.value }))}
                                                className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900 placeholder:text-slate-400"
                                                autoComplete="new-password"
                                                required
                                            />
                                            <button type="button" onClick={() => setShowConfirmPassword((v) => !v)} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 border-0 bg-transparent cursor-pointer" aria-label={showConfirmPassword ? "Hide password" : "Show password"}>
                                                {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            )}

                            <div className="flex items-center justify-end gap-2 pt-2">
                                <button type="button" onClick={closeEdit} disabled={saving} className="create-role-btn-secondary">Cancel</button>
                                <button type="submit" disabled={saving} className="create-role-btn">
                                    {saving ? "Saving..." : "Save Changes"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* STORE ACCESS MODAL */}
            {accessOpen && accessUser && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
                    <div role="dialog" aria-modal="true" aria-label="Store access" className="bg-white rounded-2xl w-full max-w-lg mx-auto max-h-[90vh] flex flex-col">
                        <div className="p-5 border-b border-slate-200 flex items-center justify-between shrink-0">
                            <div>
                                <h3 className="text-lg font-semibold text-slate-900">Store Access</h3>
                                <p className="text-xs text-slate-500 mt-0.5">{accessUser.name}</p>
                            </div>
                            <button type="button" onClick={closeStoreAccess} disabled={accessSaving} className="w-8 h-8 rounded-lg border-0 bg-transparent hover:bg-slate-100 text-slate-500 hover:text-slate-800 inline-flex items-center justify-center transition-colors cursor-pointer" aria-label="Close store access">
                                <X size={16} />
                            </button>
                        </div>
                        <div className="p-5 space-y-4 overflow-y-auto">
                            {accessError && (
                                <div className="p-3 rounded-lg bg-red-50 border border-red-200/80 text-red-700 text-sm">{accessError}</div>
                            )}

                            <div>
                                <label className="block text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1.5" htmlFor="accessStoreSelect">Grant access to a store in this organization</label>
                                <div className="flex gap-2">
                                    <select
                                        id="accessStoreSelect"
                                        value={accessStoreId}
                                        onChange={(e) => setAccessStoreId(e.target.value)}
                                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900 bg-white cursor-pointer"
                                        disabled={accessSaving}
                                    >
                                        <option value="">Select a store...</option>
                                        {stores
                                            .filter((store) => !activeAccessStoreIds.has(String(store.id)))
                                            .map((store) => (
                                                <option key={store.id} value={String(store.id)}>
                                                    {store.storeName || `Store #${store.id}`}
                                                </option>
                                            ))}
                                    </select>
                                    <button type="button" onClick={grantStoreAccess} disabled={accessSaving || !accessStoreId} className="create-role-btn">
                                        {accessSaving ? "Saving..." : "Grant"}
                                    </button>
                                </div>
                            </div>

                            <div>
                                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">Current Access</h4>
                                {accessLoading ? (
                                    <p className="text-sm text-slate-400">Loading store access...</p>
                                ) : accessRecords.length === 0 ? (
                                    <p className="text-sm text-slate-400">No store access records.</p>
                                ) : (
                                    <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                                        {accessRecords.map((record) => (
                                            <li key={record.id ?? record.storeId} className="flex items-center justify-between px-4 py-3">
                                                <div>
                                                    <div className="text-sm font-semibold text-slate-900">{storeName(record.storeId)}</div>
                                                    <div className={`text-xs ${record.active ? "text-emerald-600" : "text-slate-400"}`}>
                                                        {record.active ? "Active" : "Revoked"}
                                                    </div>
                                                </div>
                                                {record.active && (
                                                    <button
                                                        type="button"
                                                        onClick={() => revokeStoreAccess(record.storeId)}
                                                        disabled={accessSaving}
                                                        className="px-3 py-1.5 rounded-full text-xs font-semibold border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 transition-colors cursor-pointer disabled:opacity-50"
                                                    >
                                                        Revoke
                                                    </button>
                                                )}
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                        </div>
                        <div className="p-5 border-t border-slate-200 flex justify-end shrink-0">
                            <button type="button" onClick={closeStoreAccess} disabled={accessSaving} className="create-role-btn-secondary">Close</button>
                        </div>
                    </div>
                </div>
            )}

            {/* ROLE ASSIGNMENTS MODAL */}
            {assignOpen && assignUser && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
                    <div role="dialog" aria-modal="true" aria-label="Role assignments" className="bg-white rounded-2xl w-full max-w-lg mx-auto max-h-[90vh] flex flex-col">
                        <div className="p-5 border-b border-slate-200 flex items-center justify-between shrink-0">
                            <div>
                                <h3 className="text-lg font-semibold text-slate-900">Role Assignments</h3>
                                <p className="text-xs text-slate-500 mt-0.5">{assignUser.name}</p>
                            </div>
                            <button type="button" onClick={closeRoleAssignments} disabled={assignSaving} className="w-8 h-8 rounded-lg border-0 bg-transparent hover:bg-slate-100 text-slate-500 hover:text-slate-800 inline-flex items-center justify-center transition-colors cursor-pointer" aria-label="Close role assignments">
                                <X size={16} />
                            </button>
                        </div>
                        <div className="p-5 space-y-4 overflow-y-auto">
                            {assignError && (
                                <div className="p-3 rounded-lg bg-red-50 border border-red-200/80 text-red-700 text-sm">{assignError}</div>
                            )}
                            {assignSuccess && (
                                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-sm">{assignSuccess}</div>
                            )}

                            <div className="space-y-2">
                                <label className="block text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1.5" htmlFor="assignRoleSelect">Assign a role</label>
                                <select
                                    id="assignRoleSelect"
                                    value={selectedRoleId}
                                    onChange={(e) => handleRoleSelectChange(e.target.value)}
                                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900 bg-white cursor-pointer"
                                    disabled={assignLoading || assignSaving}
                                >
                                    <option value="">
                                        {assignableRoles.length > 0 ? "Select a role..." : "No assignable roles (store roles need active store access first)"}
                                    </option>
                                    {assignableRoles.map((role) => (
                                        <option key={role.id} value={String(role.id)}>
                                            {role.name} ({role.scope}{role.storeId != null ? ` · ${storeName(role.storeId)}` : ""})
                                        </option>
                                    ))}
                                </select>
                                {selectedRoleObj?.scope === "STORE" && (
                                    <p className="text-xs text-slate-500">
                                        Store: {selectedAssignStoreId ? storeName(selectedAssignStoreId) : "—"}
                                    </p>
                                )}
                                <div className="flex justify-end">
                                    <button type="button" onClick={assignConfigurableRole} disabled={assignSaving || !selectedRoleObj} className="create-role-btn">
                                        {assignSaving ? "Saving..." : "Assign Role"}
                                    </button>
                                </div>
                            </div>

                            <div>
                                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">Current Assignments</h4>
                                {assignLoading ? (
                                    <p className="text-sm text-slate-400">Loading role assignments...</p>
                                ) : assignments.length === 0 ? (
                                    <p className="text-sm text-slate-400">No role assignments.</p>
                                ) : (
                                    <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                                        {assignments.map((assignment) => {
                                            const meta = roleMeta(assignment.roleId);
                                            return (
                                                <li key={assignment.id} className="flex items-center justify-between px-4 py-3 gap-3">
                                                    <div className="min-w-0">
                                                        <div className="text-sm font-semibold text-slate-900 truncate">
                                                            {meta?.name || `Role #${assignment.roleId}`}
                                                        </div>
                                                        <div className="text-xs text-slate-500">
                                                            {meta?.scope || "—"}
                                                            {assignment.storeId != null ? ` · ${storeName(assignment.storeId)}` : ""}
                                                            {" · "}
                                                            <span className={assignment.active ? "text-emerald-600" : "text-slate-400"}>
                                                                {assignment.active ? "Active" : "Inactive"}
                                                            </span>
                                                        </div>
                                                    </div>
                                                    {assignment.active ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => deactivateRoleAssignment(assignment.id)}
                                                            disabled={assignSaving}
                                                            className="px-3 py-1.5 rounded-full text-xs font-semibold border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                                                        >
                                                            Deactivate
                                                        </button>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() => reactivateRoleAssignment(assignment.id)}
                                                            disabled={assignSaving}
                                                            className="px-3 py-1.5 rounded-full text-xs font-semibold border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                                                        >
                                                            Reactivate
                                                        </button>
                                                    )}
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                            </div>
                        </div>
                        <div className="p-5 border-t border-slate-200 flex justify-end shrink-0">
                            <button type="button" onClick={closeRoleAssignments} disabled={assignSaving} className="create-role-btn-secondary">Close</button>
                        </div>
                    </div>
                </div>
            )}

            {createOpen && selectedOrgId && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl w-full max-w-md mx-auto">
                        <div className="p-5 border-b border-slate-200 flex items-center justify-between">
                            <h3 className="text-lg font-semibold text-slate-900">Add Organization Member</h3>
                            <button type="button" onClick={closeCreate} className="w-8 h-8 rounded-lg border-0 bg-transparent hover:bg-slate-100 text-slate-500 hover:text-slate-800 inline-flex items-center justify-center transition-colors cursor-pointer">
                                <X size={16} />
                            </button>
                        </div>
                        <div className="px-5 pt-4 flex gap-2" role="group" aria-label="How to add the member">
                            {[["existing", "Existing user"], ["new", "New employee"]].map(([mode, text]) => (
                                <button
                                    key={mode}
                                    type="button"
                                    aria-pressed={addMemberMode === mode}
                                    onClick={() => { setAddMemberMode(mode); setCreateError(""); }}
                                    className={addMemberMode === mode ? "create-role-btn" : "create-role-btn-secondary"}
                                >
                                    {text}
                                </button>
                            ))}
                        </div>
                        {addMemberMode === "new" ? (
                            <form onSubmit={saveUser} className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
                                {createError && (
                                    <div className="p-3 rounded-lg bg-red-50 border border-red-200/80 text-red-700 text-sm">
                                        {createError}
                                    </div>
                                )}
                                    <div>
                                        <label className="block text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1.5" htmlFor="newStoreId">Store</label>
                                        <select
                                            id="newStoreId"
                                            value={form.storeId}
                                            onChange={(e) => setForm((f) => ({ ...f, storeId: e.target.value, roleId: "" }))}
                                            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900 placeholder:text-slate-400 bg-white cursor-pointer"
                                            required
                                        >
                                            <option value="">Select a store...</option>
                                            {stores.map((s) => (
                                                <option key={s.id} value={s.id}>{s.storeName}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1.5" htmlFor="newRoleId">Store role</label>
                                        <select
                                            id="newRoleId"
                                            value={form.roleId}
                                            onChange={(e) => updateField("roleId", e.target.value)}
                                            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900 placeholder:text-slate-400 bg-white cursor-pointer"
                                            disabled={!form.storeId}
                                            required
                                        >
                                            <option value="">
                                                {form.storeId && newEmployeeRoles.length === 0
                                                    ? "No active roles for this store"
                                                    : "Select a role..."}
                                            </option>
                                            {newEmployeeRoles.map((r) => (
                                                <option key={r.id} value={r.id}>{r.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1.5" htmlFor="newName">Full name</label>
                                        <input
                                            id="newName"
                                            type="text"
                                            value={form.name}
                                            onChange={(e) => updateField("name", e.target.value)}
                                            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900 placeholder:text-slate-400"
                                            required
                                        />
                                        {createFieldErrors.name && <p className="text-xs text-red-600 mt-1">{createFieldErrors.name}</p>}
                                    </div>
                                    <div>
                                        <label className="block text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1.5" htmlFor="newEmail">Email</label>
                                        <input
                                            id="newEmail"
                                            type="email"
                                            value={form.email}
                                            onChange={(e) => updateField("email", e.target.value)}
                                            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900 placeholder:text-slate-400"
                                            required
                                        />
                                        {createFieldErrors.email && <p className="text-xs text-red-600 mt-1">{createFieldErrors.email}</p>}
                                    </div>
                                    <div>
                                        <label className="block text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1.5" htmlFor="newConfirmEmail">Confirm email</label>
                                        <input
                                            id="newConfirmEmail"
                                            type="email"
                                            value={form.confirmEmail}
                                            onChange={(e) => updateField("confirmEmail", e.target.value)}
                                            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900 placeholder:text-slate-400"
                                            required
                                        />
                                        {createFieldErrors.confirmEmail && <p className="text-xs text-red-600 mt-1">{createFieldErrors.confirmEmail}</p>}
                                    </div>
                                    <div>
                                        <label className="block text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1.5" htmlFor="newPhone">Phone (10 digits)</label>
                                        <input
                                            id="newPhone"
                                            type="tel"
                                            value={form.phone}
                                            onChange={(e) => updateField("phone", e.target.value)}
                                            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900 placeholder:text-slate-400"
                                            pattern="[0-9]{10}"
                                            required
                                        />
                                        {createFieldErrors.phone && <p className="text-xs text-red-600 mt-1">{createFieldErrors.phone}</p>}
                                    </div>
                                    <div>
                                        <label className="block text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1.5" htmlFor="newPassword">Password</label>
                                        <input
                                            id="newPassword"
                                            type="password"
                                            value={form.password}
                                            onChange={(e) => updateField("password", e.target.value)}
                                            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900 placeholder:text-slate-400"
                                            autoComplete="new-password"
                                            required
                                        />
                                        {createFieldErrors.password && <p className="text-xs text-red-600 mt-1">{createFieldErrors.password}</p>}
                                    </div>
                                <p className="text-xs text-slate-500">
                                    You need the Create Employees and Assign Roles permissions in the selected store.
                                </p>
                                <div className="flex items-center justify-end gap-2 pt-2">
                                    <button type="button" onClick={closeCreate} className="create-role-btn-secondary">Cancel</button>
                                    <button type="submit" disabled={saving} className="create-role-btn">
                                        {saving ? "Creating..." : "Create Employee"}
                                    </button>
                                </div>
                            </form>
                        ) : (
                        <form onSubmit={addExistingMember} className="p-5 space-y-4">
                            {createError && (
                                <div className="p-3 rounded-lg bg-red-50 border border-red-200/80 text-red-700 text-sm">
                                    {createError}
                                </div>
                            )}
                            <div>
                                <label className="block text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1.5" htmlFor="addMemberSearch">
                                    Search Global User
                                </label>
                                <input
                                    id="addMemberSearch"
                                    type="text"
                                    value={addMemberSearch}
                                    onChange={(e) => setAddMemberSearch(e.target.value)}
                                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900 placeholder:text-slate-400 mb-2"
                                    placeholder="Search by name, email, phone, or user ID..."
                                />
                                <label className="block text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1.5" htmlFor="addMemberUserId">
                                    Select User
                                </label>
                                <select
                                    id="addMemberUserId"
                                    value={addMemberUserId}
                                    onChange={(e) => setAddMemberUserId(e.target.value)}
                                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900 bg-white cursor-pointer"
                                    required
                                >
                                    <option value="">
                                        {selectableAddMemberUsers.length > 0
                                            ? "Select an existing user..."
                                            : "No eligible non-member users found"}
                                    </option>
                                    {selectableAddMemberUsers.map((u) => (
                                        <option key={u.id} value={u.id}>
                                            {u.name} — {u.email} (ID: {u.id})
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div className="flex items-center justify-end gap-2 pt-2">
                                <button type="button" onClick={closeCreate} className="create-role-btn-secondary">Cancel</button>
                                <button type="submit" disabled={saving} className="create-role-btn">
                                    {saving ? "Adding..." : "Add Member"}
                                </button>
                            </div>
                        </form>
                        )}
                    </div>
                </div>
            )}

            {/* Grant Create Modal */}
            {grantOpen && selectedOrgId && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl w-full max-w-md mx-auto">
                        <div className="p-5 border-b border-slate-200 flex items-center justify-between">
                            <h3 className="text-lg font-semibold text-slate-900">Create Admin Grant</h3>
                            <button type="button" onClick={closeGrantModal} className="w-8 h-8 rounded-lg border-0 bg-transparent hover:bg-slate-100 text-slate-500 hover:text-slate-800 inline-flex items-center justify-center transition-colors cursor-pointer">
                                <X size={16} />
                            </button>
                        </div>
                        <form onSubmit={createGrant} className="p-5 space-y-4">
                            {grantError && (
                                <div className="p-3 rounded-lg bg-red-50 border border-red-200/80 text-red-700 text-sm">
                                    {grantError}
                                </div>
                            )}
                            <div>
                                <label className="block text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1.5" htmlFor="delegateUserId">
                                    Delegate User ID
                                </label>
                                <input
                                    id="delegateUserId"
                                    type="number"
                                    value={grantForm.delegateUserId}
                                    onChange={(e) => handleGrantFieldChange("delegateUserId", e.target.value)}
                                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900 placeholder:text-slate-400"
                                    placeholder="Enter user ID"
                                    required
                                />
                            </div>
                            <div>
                                <label className="block text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1.5" htmlFor="authority">
                                    Authority
                                </label>
                                <select
                                    id="authority"
                                    value={grantForm.authority}
                                    onChange={(e) => handleGrantFieldChange("authority", e.target.value)}
                                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900 bg-white cursor-pointer"
                                    required
                                >
                                    <option value="">Select authority...</option>
                                    {adminAuthorityOptions
                                        // The Primary Admin cannot grant delegation authorities.
                                        .filter((opt) => !(isSelectedOrgPrimaryAdmin && opt.value.startsWith("DELEGATION_")))
                                        .map((opt) => (
                                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="block text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1.5" htmlFor="scope">
                                    Scope
                                </label>
                                <select
                                    id="scope"
                                    value={grantForm.scope}
                                    onChange={(e) => handleGrantFieldChange("scope", e.target.value)}
                                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900 bg-white cursor-pointer"
                                >
                                    <option value="ORGANIZATION">Organization</option>
                                    <option value="STORE">Store</option>
                                </select>
                            </div>
                            {grantForm.scope === "STORE" && (
                                <div>
                                    <label className="block text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1.5" htmlFor="storeId">
                                        Store ID
                                    </label>
                                    <input
                                        id="storeId"
                                        type="number"
                                        value={grantForm.storeId}
                                        onChange={(e) => handleGrantFieldChange("storeId", e.target.value)}
                                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900 placeholder:text-slate-400"
                                        placeholder="Enter store ID"
                                    />
                                </div>
                            )}
                            <div>
                                <label className="block text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1.5" htmlFor="expiresAt">
                                    Expires At (optional)
                                </label>
                                <input
                                    id="expiresAt"
                                    type="date"
                                    value={grantForm.expiresAt}
                                    onChange={(e) => handleGrantFieldChange("expiresAt", e.target.value)}
                                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900"
                                />
                                <p className="text-xs text-slate-400 mt-1">Leave empty for no expiration</p>
                            </div>
                            <button
                                type="submit"
                                disabled={grantSaving || !grantForm.authority || !grantForm.delegateUserId}
                                className="w-full justify-center py-2.5 rounded-xl border border-transparent text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                            >
                                {grantSaving ? (
                                    <span className="flex items-center justify-center gap-2">
                                        <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"/></svg>
                                        Creating...
                                    </span>
                                ) : (
                                    "Create Grant"
                                )}
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {/* Primary Admin Modal */}
            {primaryAdminOpen && selectedOrgId && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl w-full max-w-md mx-auto">
                        <div className="p-5 border-b border-slate-200 flex items-center justify-between">
                            <h3 className="text-lg font-semibold text-slate-900">
                                {activePrimaryAdmin ? "Transfer Primary Admin" : "Assign Primary Admin"}
                            </h3>
                            <button type="button" onClick={closePrimaryAdminModal} className="w-8 h-8 rounded-lg border-0 bg-transparent hover:bg-slate-100 text-slate-500 hover:text-slate-800 inline-flex items-center justify-center transition-colors cursor-pointer">
                                <X size={16} />
                            </button>
                        </div>
                        <form onSubmit={activePrimaryAdmin ? transferPrimaryAdmin : assignPrimaryAdmin} className="p-5 space-y-4">
                            {primaryAdminError && (
                                <div className="p-3 rounded-lg bg-red-50 border border-red-200/80 text-red-700 text-sm">
                                    {primaryAdminError}
                                </div>
                            )}
                            <div>
                                <label className="block text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1.5" htmlFor="membershipId">
                                    Select Member
                                </label>
                                <select
                                    id="membershipId"
                                    value={primaryAdminForm.membershipId}
                                    onChange={(e) => handlePrimaryAdminFieldChange("membershipId", e.target.value)}
                                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-slate-300 focus:outline-none focus:border-indigo-500 text-sm text-slate-900 bg-white cursor-pointer"
                                    required
                                >
                                    <option value="">Select a member...</option>
                                    {members.filter((m) => isMemberActive(m) && !m.isPrimaryAdmin).map((member) => {
                                        const matchedUser = allPlatformUsers.find((u) => String(u.id) === String(member.userId));
                                        const displayName = member.userName || member.name || matchedUser?.name || `User #${member.userId}`;
                                        const displayEmail = member.email || matchedUser?.email;
                                        return (
                                            <option key={member.id} value={member.id}>
                                                {displayName}{displayEmail ? ` (${displayEmail})` : ""}
                                            </option>
                                        );
                                    })}
                                </select>
                            </div>
                            <button
                                type="submit"
                                disabled={primaryAdminSaving || !primaryAdminForm.membershipId}
                                className="w-full justify-center py-2.5 rounded-xl border border-transparent text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                            >
                                {primaryAdminSaving ? (
                                    <span className="flex items-center justify-center gap-2">
                                        <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"/></svg>
                                        {activePrimaryAdmin ? "Transferring..." : "Assigning..."}
                                    </span>
                                ) : (
                                    activePrimaryAdmin ? "Transfer Primary Admin" : "Assign Primary Admin"
                                )}
                            </button>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}

export default OrganizationAdminPage;