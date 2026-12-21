import { Check, Minus } from "lucide-react";
import { groupByModule } from "./roleLabels";

function ModuleCheck({ all, some, interactive, onClick, label }) {
    const cls = `perm-check${all ? " is-all" : some ? " is-some" : ""}`;
    const icon = all ? <Check size={12} strokeWidth={3} aria-hidden="true" /> : some ? <Minus size={12} strokeWidth={3} aria-hidden="true" /> : null;
    if (!interactive) {
        return <span className={cls} aria-hidden="true">{icon}</span>;
    }
    return (
        <button
            type="button"
            className={`${cls} perm-check--btn`}
            aria-label={all ? `Clear all in ${label}` : `Select all in ${label}`}
            aria-pressed={all ? true : some ? "mixed" : false}
            onClick={onClick}
        >
            {icon}
        </button>
    );
}

function PermissionCard({ group, chosen, onToggle, onToggleModule, showCodes }) {
    const count = group.items.filter((p) => chosen.has(p.code)).length;
    const total = group.items.length;
    const all = total > 0 && count === total;
    const some = count > 0 && count < total;

    return (
        <section className={`perm-card${count > 0 ? " perm-card--active" : ""}`}>
            <header className="perm-card__head">
                <span className="perm-card__title">
                    <ModuleCheck
                        all={all}
                        some={some}
                        interactive={Boolean(onToggleModule)}
                        label={group.label}
                        onClick={() => onToggleModule?.(group.items.map((p) => p.code), !all)}
                    />
                    <span className="perm-card__name">{group.label}</span>
                </span>
                <span className={`perm-count${count > 0 ? " perm-count--some" : ""}`} aria-label={`${count} of ${total} allowed`}>
                    {count}/{total}
                </span>
            </header>

            <div className="perm-chips">
                {group.items.map((p) => {
                    const on = chosen.has(p.code);
                    const chipContent = (
                        <>
                            {on && <Check size={12} strokeWidth={3} aria-hidden="true" />}
                            <span>{p.label}</span>
                            {p.sensitive && <span className="perm-chip__dot" title="Sensitive permission" aria-label="Sensitive" />}
                        </>
                    );

                    const chip = onToggle ? (
                        <button
                            type="button"
                            className={`perm-chip perm-chip--btn${on ? " is-on" : ""}`}
                            aria-pressed={on}
                            title={p.description || p.code}
                            onClick={() => onToggle(p.code)}
                        >
                            {chipContent}
                        </button>
                    ) : (
                        <span
                            className={`perm-chip${on ? " is-on" : ""}`}
                            title={p.description || p.code}
                        >
                            {chipContent}
                            <span className="role-sr">{on ? "allowed" : "not allowed"}</span>
                        </span>
                    );

                    if (!showCodes) return <span key={p.code}>{chip}</span>;
                    return (
                        <span key={p.code} className="perm-chip-wrap">
                            {chip}
                            <code className="perm-code">{p.code}</code>
                        </span>
                    );
                })}
            </div>
        </section>
    );
}

/**
 * 2-column compact module cards with module select-all checkbox, X/Y count,
 * and rounded action chips (solid blue with checkmark when allowed).
 * Without `onToggle` it renders read-only.
 */
export default function PermissionGrid({ permissions, selected, onToggle, onToggleModule, showCodes = false }) {
    const chosen = new Set(selected);

    return (
        <div className="perm-grid">
            {groupByModule(permissions).map((group) => (
                <PermissionCard
                    key={group.key}
                    group={group}
                    chosen={chosen}
                    onToggle={onToggle}
                    onToggleModule={onToggleModule}
                    showCodes={showCodes}
                />
            ))}
        </div>
    );
}
