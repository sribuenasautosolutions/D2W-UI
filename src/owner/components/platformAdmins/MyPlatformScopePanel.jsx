import { Building2, Store as StoreIcon } from "lucide-react";

/**
 * P1 §11.5: read-only view of a Platform Admin's own reach, as resolved by the backend
 * (GET /platform-admins/me/scope, loaded by the caller and passed in as `scope`). Only the
 * organizations and stores the caller is scoped to are shown; a store-only scope never shows the
 * parent organization or sibling stores. Renders nothing when there is no scope. It caches nothing
 * and makes no authorization decision.
 */
function MyPlatformScopePanel({ scope }) {
    const organizations = scope?.organizations || [];
    const stores = scope?.stores || [];
    if (organizations.length === 0 && stores.length === 0) {
        return null;
    }

    return (
        <section className="bg-white rounded-2xl border border-slate-200/90 p-4 my-3 text-xs text-slate-700" aria-label="Your Platform Admin scope">
            <h2 className="text-sm font-semibold text-slate-900 mb-1">Your Platform Admin scope</h2>
            <p className="text-slate-500 mb-2">Read-only. Managed by the Platform Owner.</p>
            {organizations.length > 0 && (
                <div className="mb-2">
                    <p className="font-semibold text-slate-600 mb-1">Organizations</p>
                    <ul className="flex flex-wrap gap-1.5">
                        {organizations.map((o) => (
                            <li key={o.id} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200">
                                <Building2 size={12} /> {o.name}
                            </li>
                        ))}
                    </ul>
                </div>
            )}
            {stores.length > 0 && (
                <div>
                    <p className="font-semibold text-slate-600 mb-1">Stores</p>
                    <ul className="flex flex-wrap gap-1.5">
                        {stores.map((s) => (
                            <li key={s.id} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200">
                                <StoreIcon size={12} /> {s.name} {s.code ? `(${s.code})` : ""}
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </section>
    );
}

export default MyPlatformScopePanel;
