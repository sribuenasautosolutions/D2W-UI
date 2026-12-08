import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Building2, UsersRound, ShieldCheck, ExternalLink, ArrowRight, Store } from "lucide-react";
import { useAuth } from "../../auth/AuthContext";
import api from "../../services/api";

function PlatformDashboardPage() {
    const { user } = useAuth();
    const isPlatformOwner = user?.platformOwner === true;

    const [stats, setStats] = useState({
        totalOrganizations: 0,
        totalStores: 0,
        totalUsers: 0,
        activeOrganizations: 0,
    });
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const loadPlatformStats = async () => {
            try {
                setLoading(true);
                const [orgsRes, storesRes, usersRes] = await Promise.all([
                    api.get("/access-control/organizations"),
                    api.get("/stores"),
                    api.get("/users"),
                ]);

                const organizations = Array.isArray(orgsRes.data) ? orgsRes.data : [];
                const storesData = Array.isArray(storesRes.data?.content) ? storesRes.data.content :
                                 (Array.isArray(storesRes.data) ? storesRes.data : []);
                const users = Array.isArray(usersRes.data) ? usersRes.data : [];

                setStats({
                    totalOrganizations: organizations.length,
                    totalStores: storesData.length,
                    totalUsers: users.length,
                    activeOrganizations: organizations.filter(o => o.isActive).length,
                });
            } catch (error) {
                console.error("Failed to load platform stats:", error);
            } finally {
                setLoading(false);
            }
        };

        loadPlatformStats();
    }, []);

    const isDark = document.documentElement.classList.contains('dark');

    const statCards = [
        {
            title: "Organizations",
            value: stats.totalOrganizations,
            subtitle: `${stats.activeOrganizations} active`,
            icon: Building2,
            color: "muted-foreground",
            link: "/owner/platform-admin",
        },
        {
            title: "Stores",
            value: stats.totalStores,
            subtitle: "Across all organizations",
            icon: UsersRound,
            color: "muted-foreground",
            link: "/owner/stores",
        },
        {
            title: "Platform Users",
            value: stats.totalUsers,
            subtitle: "All platform accounts",
            icon: ShieldCheck,
            color: "muted-foreground",
            link: "/owner/platform-users",
        },
        {
            title: "Roles & Permissions",
            value: "—",
            subtitle: "System-wide management",
            icon: ArrowRight,
            color: "muted-foreground",
            link: "/owner/roles",
        },
    ];

    const quickActions = [
        { label: "Create Organization", href: "/owner/platform-admin", icon: Building2 },
        { label: "Manage Stores", href: "/owner/stores", icon: Store },
        { label: "Platform Users", href: "/owner/platform-users", icon: UsersRound },
        { label: "Roles & Permissions", href: "/owner/roles", icon: ShieldCheck },
    ];

    return (
        <div className="w-full max-w-[1580px] mx-auto px-4 sm:px-6 py-6 font-sans text-slate-800 antialiased bg-white min-h-screen">
            {/* HEADER */}
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground block mb-0.5">
                        Platform Owner Dashboard
                    </span>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                        Platform Overview
                    </h1>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                    <span className="text-sm font-medium text-muted-foreground">
                        Platform Owner
                    </span>
                </div>
            </header>

            {/* STATS GRID */}
            {loading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {[...Array(4)].map((_, i) => (
                        <div key={i} className="p-4 rounded-xl border border-slate-200/90 bg-white shadow-xs animate-pulse">
                            <div className="h-3 bg-slate-200 rounded w-2/4 mb-1"></div>
                            <div className="h-6 bg-slate-200 rounded w-1/2"></div>
                        </div>
                    ))}
                </div>
            ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
                    {statCards.map((card) => (
                        <Link
                            key={card.title}
                            to={card.link}
                            className="p-5 rounded-xl border border-slate-200/90 bg-white shadow-sm transition-colors hover:border-indigo-500/20 group"
                        >
                            <div className="flex items-center justify-between">
                                <span className="text-xs uppercase tracking-wider text-muted-foreground font-bold block mb-1">
                                    {card.title}
                                </span>
                                <div className={`w-8 h-8 rounded-md ${card.color} flex items-center justify-center`}>
                                    <card.icon size={16} />
                                </div>
                            </div>
                            <div className="mt-2 text-xl font-bold text-slate-900 tracking-tight">
                                {card.value}
                            </div>
                            <div className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
                                <span>{card.subtitle}</span>
                                <ExternalLink size={12} className="underline underline-offset-2 hover:text-indigo-600 transition-colors" />
                            </div>
                        </Link>
                    ))}
                </div>
            )}

            {/* QUICK ACTIONS */}
            <section className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
                <div className="p-4 sm:px-6 sm:py-3 border-b border-slate-200 bg-white">
                    <h2 className="text-base font-semibold text-slate-900 tracking-tight">Quick Actions</h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-3 sm:p-6">
                    {quickActions.map((action) => (
                        <Link
                            key={action.label}
                            to={action.href}
                            className="p-3 rounded-lg border border-slate-200/90 bg-white shadow-sm hover:border-indigo-500/20 hover:bg-indigo-50/20 transition-colors flex flex-col items-center gap-1.5 text-sm font-medium text-slate-900"
                        >
                            <div className="w-8 h-8 rounded-md flex items-center justify-center">
                                <action.icon size={18} />
                            </div>
                            <span>{action.label}</span>
                        </Link>
                    ))}
                </div>
            </section>

            {/* NAVIGATION SECTIONS */}
            <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Platform Management */}
                <section className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
                    <div className="p-4 sm:px-6 sm:py-3.5 border-b border-slate-200 bg-white">
                        <div className="flex items-center gap-2.5">
                            <ShieldCheck size={16} className="text-indigo-600" />
                            <h2 className="text-base font-semibold text-slate-900 tracking-tight">Platform Management</h2>
                        </div>
                    </div>
                    <div className="p-4 sm:p-6 space-y-2">
                        <Link
                            to="/owner/platform-admin"
                            className="nav-link flex items-center gap-2 p-2 rounded-xl border border-slate-200/90 bg-white hover:border-indigo-500/20 hover:bg-indigo-50/20 transition-colors"
                        >
                            <div className="w-8 h-8 rounded-md bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                                <Building2 size={15} />
                            </div>
                            <div className="flex-1 min-w-0">
                                <div className="font-semibold text-slate-900 text-sm">Organizations</div>
                                <div className="text-xs text-muted-foreground mt-0.5">Manage platform organizations</div>
                            </div>
                            <ArrowRight size={14} className="text-muted-foreground" />
                        </Link>

                        <Link
                            to="/owner/stores"
                            className="nav-link flex items-center gap-2 p-2 rounded-xl border border-slate-200/90 bg-white hover:border-blue-500/20 hover:bg-blue-50/20 transition-colors"
                        >
                            <div className="w-8 h-8 rounded-md bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                                <Store size={15} />
                            </div>
                            <div className="flex-1 min-w-0">
                                <div className="font-semibold text-slate-900 text-sm">Stores</div>
                                <div className="text-xs text-muted-foreground mt-0.5">View and manage all stores</div>
                            </div>
                            <ArrowRight size={14} className="text-muted-foreground" />
                        </Link>

                        <Link
                            to="/owner/roles"
                            className="nav-link flex items-center gap-2 p-2 rounded-xl border border-slate-200/90 bg-white hover:border-purple-500/20 hover:bg-purple-50/20 transition-colors"
                        >
                            <div className="w-8 h-8 rounded-md bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
                                <ShieldCheck size={15} />
                            </div>
                            <div className="flex-1 min-w-0">
                                <div className="font-semibold text-slate-900 text-sm">Roles & Permissions</div>
                                <div className="text-xs text-muted-foreground mt-0.5">System-wide role management</div>
                            </div>
                            <ArrowRight size={14} className="text-muted-foreground" />
                        </Link>
                    </div>
                </section>

                {/* User & Access Management */}
                <section className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
                    <div className="p-4 sm:px-6 sm:py-3.5 border-b border-slate-200 flex items-center justify-between bg-white">
                        <div className="flex items-center gap-2.5">
                            <UsersRound size={16} className="text-emerald-600" />
                            <h2 className="text-base font-semibold text-slate-900 tracking-tight">User & Access Management</h2>
                        </div>
                    </div>
                    <div className="p-4 sm:p-6 space-y-2">
                        <Link
                            to="/owner/platform-users"
                            className="nav-link flex items-center gap-2 p-2 rounded-xl border border-slate-200/90 bg-white hover:border-emerald-500/20 hover:bg-emerald-50/20 transition-colors"
                        >
                            <div className="w-8 h-8 rounded-md bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                                <UsersRound size={15} />
                            </div>
                            <div className="flex-1 min-w-0">
                                <div className="font-semibold text-slate-900 text-sm">Platform Users</div>
                                <div className="text-xs text-muted-foreground mt-0.5">Manage platform-level accounts</div>
                            </div>
                            <ArrowRight size={14} className="text-muted-foreground" />
                        </Link>

                        <Link
                            to="/owner/organization-admin"
                            className="nav-link flex items-center gap-2 p-2 rounded-xl border border-slate-200/90 bg-white hover:border-amber-500/20 hover:bg-amber-50/20 transition-colors"
                        >
                            <div className="w-8 h-8 rounded-md bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                                <Building2 size={15} />
                            </div>
                            <div className="flex-1 min-w-0">
                                <div className="font-semibold text-slate-900 text-sm">Organization Administration</div>
                                <div className="text-xs text-muted-foreground mt-0.5">Manage members and access</div>
                            </div>
                            <ArrowRight size={14} className="text-muted-foreground" />
                        </Link>
                    </div>
                </section>
            </div>

            {/* FOOTER INFO */}
            <div className="mt-6 p-4 rounded-xl border border-slate-200/90 bg-slate-50">
                <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-md bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                        <ShieldCheck size={16} />
                    </div>
                    <div>
                        <div className="font-semibold text-slate-900 text-sm">Platform Owner Access</div>
                        <div className="text-xs text-muted-foreground mt-0.5">
                            You have ultimate platform authority. All actions are audited. Use administrative functions responsibly.
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default PlatformDashboardPage;