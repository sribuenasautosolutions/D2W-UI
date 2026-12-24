import { useCallback, useState } from "react";
import toast from "react-hot-toast";
import Button from "../../../components/ui/Button";
import { ErrorState, LoadingState } from "../../../components/ui/StateViews";
import api from "../../../services/api";
import { apiError } from "../../../services/organizationService";
import { setUpStore } from "../../../services/peopleSetupService";
import useLoad from "../organizations/useLoad";

/*
 * What a job may do, in plain words. Each area stands for real permission modules; the levels only
 * add or remove those codes, limited to what is switched on for the store.
 */
const AREAS = [
    { label: "Sell and bill", modules: ["SALES", "PROFORMA"] },
    { label: "Stock", modules: ["INVENTORY", "LOCAL_PRODUCTS", "BARCODES", "CATALOGUE"] },
    { label: "Buy from suppliers", modules: ["PURCHASE_ORDERS", "GOODS_RECEIPTS", "VENDORS"] },
    { label: "Customers", modules: ["CUSTOMERS"] },
    { label: "Enquiries", modules: ["LEADS", "WHATSAPP"] },
    { label: "Deliveries", modules: ["DISPATCHES"] },
    { label: "Today's totals", modules: ["DASHBOARD"] },
    { label: "Reports", modules: ["REPORTS"] },
    { label: "Staff and jobs", modules: ["EMPLOYEES", "ROLES"] },
];
// Making and changing jobs is not part of "Full"; it stays in Detailed permissions.
const NEVER_BUNDLED = ["ROLES.CREATE", "ROLES.UPDATE"];
const isView = (code) => code.endsWith(".VIEW");

function levelsOf(codes) {
    const view = codes.filter(isView);
    if (view.length === codes.length) return [["No", []], ["Yes", codes]];
    return [["No", []], ...(view.length ? [["See only", view]] : []), ["Full", codes]];
}

export default function JobAccess({ organization, store, canEdit, onDetails }) {
    const load = useCallback(async () => {
        const [roles, allowed] = await Promise.all([
            setUpStore(organization.id, store.id),
            api.get(`/access-control/stores/${store.id}/delegated-permissions`),
        ]);
        return { roles, codes: (allowed.data || []).map((p) => p.code) };
    }, [organization.id, store.id]);
    const { data, loading, error, reload } = useLoad(load, "Unable to load the jobs");
    const [changed, setChanged] = useState({}); // role id → the role the server returned
    const [jobId, setJobId] = useState(null);
    const [busy, setBusy] = useState("");

    if (loading) return <LoadingState message="Loading jobs…" />;
    if (error) return <ErrorState message={error} onRetry={reload} />;

    const roles = data.roles.map((r) => changed[r.id] || r);
    const role = roles.find((r) => r.id === jobId) || roles.find((r) => r.name === "Employee") || roles[0];
    const held = role?.permissions || [];

    const change = async (area, codes, next, level) => {
        setBusy(area.label);
        try {
            const response = await api.put(`/access-control/roles/${role.id}`, {
                name: role.name,
                scope: "STORE",
                organizationId: null,
                storeId: Number(store.id),
                permissions: [...held.filter((code) => !codes.includes(code)), ...next],
                version: role.version,
            });
            setChanged((all) => ({ ...all, [role.id]: response.data }));
            toast.success(`${role.name}: ${area.label}, ${level.toLowerCase()}`);
        } catch (e) {
            toast.error(apiError(e, "The change was not saved"));
            if (e.response?.status === 409) {
                setChanged({});
                reload();
            }
        } finally {
            setBusy("");
        }
    };

    if (!role) return <p className="org-muted">This store has no job yet.</p>;
    return (
        <section className="sc simple">
            <h2>What each job can do</h2>
            <p className="org-muted">Only in {store.storeName}. Changes are saved at once.</p>
            <div className="seg" role="group" aria-label="Job">
                {roles.map((r) => <button key={r.id} type="button" aria-pressed={r.id === role.id} onClick={() => setJobId(r.id)}>{r.name}</button>)}
            </div>
            <ul className="s-rows">
                {AREAS.map((area) => {
                    const codes = data.codes.filter((code) => area.modules.includes(code.split(".")[0]) && !NEVER_BUNDLED.includes(code));
                    if (!codes.length) return null;
                    const mine = codes.filter((code) => held.includes(code));
                    const levels = levelsOf(codes);
                    const current = levels.find(([, list]) => list.length === mine.length && list.every((code) => mine.includes(code)));
                    return (
                        <li key={area.label} className="s-row">
                            <b className="s-rows__text">{area.label}</b>
                            <span className="seg" role="group" aria-label={area.label}>
                                {levels.map(([name, list]) => (
                                    <button key={name} type="button" aria-pressed={current?.[0] === name} disabled={!canEdit || Boolean(busy)} onClick={() => current?.[0] !== name && change(area, codes, list, name)}>{name}</button>
                                ))}
                                {!current && <button type="button" aria-pressed="true" disabled title={mine.join(", ")}>Some ({mine.length} of {codes.length})</button>}
                            </span>
                        </li>
                    );
                })}
            </ul>
            <Button variant="secondary" onClick={onDetails}>Detailed permissions</Button>
        </section>
    );
}
