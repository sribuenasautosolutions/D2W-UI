import { formatDate, formatDateTime } from "../../utils/formatDate";
import { useCallback, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Building2, DoorOpen, IndianRupee, Plus, Store, TriangleAlert, UserRound, UserRoundPlus, UsersRound } from "lucide-react";
import { useAuth } from "../../auth/AuthContext";
import Button from "../../components/ui/Button";
import Dialog from "../../components/ui/Dialog";
import { ErrorState, LoadingState } from "../../components/ui/StateViews";
import { getPermittedStorePerformance } from "../../services/dashboardService";
import { getOrganizationActivity, listLimitRequests, listOrganizationPage } from "../../services/organizationService";
import { count } from "../../utils/count";
import { useOwnerStoreSwitch } from "../../utils/ownerWorkspace";
import { describe, nameOf as changeName } from "../components/organizations/activityText";
import { limitsText } from "../components/organizations/limitsText";
import useLoad from "../components/organizations/useLoad";
import { initials } from "../components/simple/initials";
import Kpi from "../components/simple/Kpi";
import Meter from "../components/simple/Meter";
import { money } from "../components/simple/money";
import StoreSalesChart from "../components/simple/StoreSalesChart";
import "../components/organizations/organizations.css";

const NONE = [];
const base = (company) => `/owner/organizations/${company.id}`;

/** What the owner still has to do for a company, most important first. */
function nextStep(company) {
    if (company.isActive === false) return null;
    if (company.maxStores == null || company.maxMembers == null) {
        return { icon: TriangleAlert, note: "No limits set yet", action: "Set limits", to: `${base(company)}/settings?open=limits` };
    }
    if (!company.primaryAdminName) return { icon: UserRound, note: "No Organization Admin yet", action: "Add admin", to: `${base(company)}/members?add=1` };
    if (!company.storesUsed) return { icon: Store, note: "No store yet", action: "Add store", to: `${base(company)}/stores?add=1` };
    if (company.storesUsed >= company.maxStores) {
        return { icon: TriangleAlert, note: `Limit of ${count(company.maxStores, "store")} reached`, full: true, action: "Change limit", to: `${base(company)}/settings?open=limits` };
    }
    return null;
}

function Picker({ kind, companies, onClose }) {
    const navigate = useNavigate();
    const { accessibleStores } = useAuth();
    const { openStore } = useOwnerStoreSwitch();
    const nameOf = Object.fromEntries(companies.map((c) => [String(c.id), c.name]));
    const rows =
        kind === "open"
            ? (accessibleStores || []).map((s) => ({ id: s.id, name: s.storeName, note: nameOf[String(s.organizationId)], go: () => openStore(s.id, { store: s }) }))
            : companies
                  .filter((c) => c.isActive !== false)
                  .map((c) => ({ id: c.id, name: c.name, note: count(c.storesUsed || 0, "store"), go: () => navigate(`${base(c)}/${kind === "store" ? "stores" : "members"}?add=1`) }));
    const title = { store: "Add a store to which organization?", person: "Add a person to which organization?", open: "Open which store?" }[kind];
    return (
        <Dialog title={title} onClose={onClose} footer={<Button variant="secondary" onClick={onClose}>Cancel</Button>}>
            <ul className="s-rows">
                {rows.map((row) => (
                    <li key={row.id}>
                        <button type="button" onClick={() => { onClose(); row.go(); }}>
                            <span className="si si--blue">{initials(row.name)}</span>
                            <span className="s-rows__text"><b>{row.name}</b><small>{row.note}</small></span>
                        </button>
                    </li>
                ))}
                {!rows.length && <li className="org-muted">Nothing here yet. Add an organization first.</li>}
            </ul>
        </Dialog>
    );
}

const sum = (rows, key) => rows.reduce((total, row) => total + (Number(row[key]) || 0), 0);
const today = new Intl.DateTimeFormat("en-IN", { weekday: "long" });

async function loadHome() {
    const [first, requests] = await Promise.all([
        listOrganizationPage({ page: 0, size: 100 }),
        listLimitRequests().catch(() => []),
    ]);
    const companies = [...(first.content || [])];
    const totalPages = first.totalPages || 1;
    if (totalPages > 1) {
        const rest = await Promise.all(
            Array.from({ length: totalPages - 1 }, (_, i) => listOrganizationPage({ page: i + 1, size: 100 }))
        );
        rest.forEach((p) => companies.push(...(p.content || [])));
    }
    return { companies, requests };
}

/** Sales of the stores where a role gives the Platform Owner DASHBOARD.VIEW; none without such a role. */
const loadSales = () => getPermittedStorePerformance();

/** Latest changes in the 3 newest companies; one company that cannot be read does not hide the others. */
async function loadActivity(companies) {
    const lists = await Promise.all(
        companies.slice(-3).map((c) => getOrganizationActivity(c.id, { page: 0, size: 5 }).then((p) => (p.content || []).map((a) => ({ ...a, companyName: c.name })), () => []))
    );
    return lists.flat().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 6);
}

function Activity({ companies }) {
    const load = useCallback(() => loadActivity(companies), [companies]);
    const { data, loading } = useLoad(load, "Unable to load activity");
    return (
        <section className="panel">
            <header><h2>Recent activity</h2><Link to="/owner/activity">View all</Link></header>
            {loading ? <LoadingState message="Loading activity…" /> : data?.length ? (
                <ul className="feed">
                    {data.map((a) => (
                        <li key={a.id}><b>{changeName(a.operation)}</b><span>{describe(a, a.companyName)}</span><time>{formatDateTime(a.createdAt)}</time></li>
                    ))}
                </ul>
            ) : <p className="panel__empty">Nothing recorded yet.</p>}
        </section>
    );
}

function Companies({ companies, sales }) {
    const navigate = useNavigate();
    return (
        <section className="panel">
            <header><h2>Organizations</h2><Link to="/owner/organizations">View all</Link></header>
            <div className="dt-wrap">
                <table className="dt">
                    <thead><tr><th>Organization</th><th>Stores</th><th className="wide">People</th>{sales.length > 0 && <th className="wide num">Sales</th>}<th>Status</th></tr></thead>
                    <tbody>
                        {companies.slice(0, 8).map((c) => {
                            const own = sales.filter((s) => s.companyId === c.id);
                            const [tone, status] = c.isActive === false ? ["grey", "Switched off"] : nextStep(c) ? ["amber", nextStep(c).full ? "Limit reached" : "Needs setup"] : ["green", "Active"];
                            return (
                                <tr key={c.id} onClick={() => navigate(`${base(c)}/stores`)}>
                                    <td>
                                        <span className="who">
                                            <i className="mono" aria-hidden="true">{initials(c.name)}</i>
                                            <span><Link to={`${base(c)}/stores`} onClick={(e) => e.stopPropagation()}>{c.name}</Link><small>{c.primaryAdminName || "No Organization Admin yet"}</small></span>
                                        </span>
                                    </td>
                                    <td><Meter used={c.storesUsed || 0} max={c.maxStores} /></td>
                                    <td className="wide"><Meter used={c.membersUsed || 0} max={c.maxMembers} /></td>
                                    {sales.length > 0 && <td className="wide num">{own.length ? money(sum(own, "revenue")) : "–"}</td>}
                                    <td><span className={`pill pill--${tone}`}>{status}</span></td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
            {!companies.length && <p className="panel__empty">No organizations yet. Press New organization to add the first one.</p>}
        </section>
    );
}

/** Platform Owner home: the numbers, sales by store, what needs attention, the companies and the latest changes. */
export default function SimpleHomePage() {
    const { openStore } = useOwnerStoreSwitch();
    const { accessibleStores, storesLoading } = useAuth();
    const { data, loading: homeLoading, error, reload } = useLoad(loadHome, "Unable to load organizations");
    const { data: ownSales, loading: salesLoading, error: salesError, reload: reloadSales } = useLoad(loadSales);
    // Show KPIs, Organizations, and To-do as soon as loadHome finishes; sales fill in asynchronously.
    const loading = homeLoading;
    const [picking, setPicking] = useState("");
    const companies = data?.companies || NONE;
    const sales = useMemo(() => {
        const companyOf = (storeId) => {
            const store = accessibleStores.find((s) => String(s.id) === String(storeId));
            return companies.find((c) => String(c.id) === String(store?.organizationId));
        };
        return (ownSales || NONE).map((s) => ({ ...s, companyId: companyOf(s.storeId)?.id, companyName: companyOf(s.storeId)?.name }));
    }, [ownSales, accessibleStores, companies]);
    const steps = companies.map((c) => ({ id: c.id, company: c.name, ...nextStep(c) })).filter((t) => t.action);
    const asked = (data?.requests || NONE).map((r) => ({
        id: r.organizationId,
        company: r.organizationName,
        icon: TriangleAlert,
        note: `Asks for ${limitsText(r)}`,
        action: "Answer",
        to: `/owner/organizations/${r.organizationId}/settings?open=limits`,
    }));
    // An organization that asked for a limit is listed once, with its request.
    const todo = [...asked, ...steps.filter((t) => !asked.some((a) => a.id === t.id))];

    return (
        <div className="ui-page simple">
            <header className="head">
                <div><h1>Overview</h1><p>{today.format(new Date())}, {formatDate(new Date())}</p></div>
                <div className="head__acts">
                    <Button variant="secondary" onClick={() => setPicking("open")}><DoorOpen size={16} aria-hidden="true" /> Open store</Button>
                    <Button variant="secondary" onClick={() => setPicking("store")}><Store size={16} aria-hidden="true" /> Add store</Button>
                    <Button variant="secondary" onClick={() => setPicking("person")}><UserRoundPlus size={16} aria-hidden="true" /> Add person</Button>
                    <Link className="ui-btn ui-btn--primary" to="/owner/organizations/new"><Plus size={16} aria-hidden="true" /> New organization</Link>
                </div>
            </header>

            {loading ? <LoadingState message="Loading your overview…" /> : error ? <ErrorState message={error} onRetry={reload} /> : (
                <>
                    <div className="kpis">
                        {sales.length > 0 && <Kpi icon={IndianRupee} tone="blue" label="Total sales" value={money(sum(sales, "revenue"))} note={`${sum(sales, "totalOrders").toLocaleString("en-IN")} orders in ${count(sales.length, "store")}`} />}
                        <Kpi icon={Building2} tone="violet" label="Organizations" value={companies.length} note={todo.length ? `${companies.length - todo.length} running well, ${todo.length} to check` : "All set up"} />
                        <Kpi icon={Store} tone="green" label="Stores" value={sum(companies, "storesUsed")} note={`${sum(companies, "maxStores")} allowed in total`} />
                        <Kpi icon={UsersRound} tone="amber" label="People" value={sum(companies, "membersUsed")} note={`${sum(companies, "maxMembers")} allowed in total`} />
                    </div>
                    {salesError && <ErrorState message="Could not load the store sales. Please try again." onRetry={reloadSales} />}
                    <div className="split">
                        {sales.length > 0 && (
                            <section className="panel">
                                <header><h2>Sales by store</h2><span>All time, stores where you have a role</span></header>
                                <StoreSalesChart rows={sales} onOpen={(s) => openStore(s.storeId, { store: { id: s.storeId, storeName: s.storeName } })} />
                            </section>
                        )}
                        <section className="panel">
                            <header><h2>To do</h2>{todo.length > 0 && <span>{todo.length}</span>}</header>
                            <ul className="todo">
                                {todo.slice(0, 6).map((t) => (
                                    <li key={t.id}>
                                        <i className="tint tint--amber" aria-hidden="true"><t.icon size={18} /></i>
                                        <span><b>{t.company}</b><small>{t.note}</small></span>
                                        <Link to={t.to}>{t.action}</Link>
                                    </li>
                                ))}
                            </ul>
                            {!todo.length && <p className="panel__empty">Nothing waiting. Every organization is set up.</p>}
                        </section>
                    </div>
                    <div className="split">
                        <Companies companies={companies} sales={sales} />
                        <Activity companies={companies} />
                    </div>
                </>
            )}
            {picking && <Picker kind={picking} companies={companies} onClose={() => setPicking("")} />}
        </div>
    );
}
