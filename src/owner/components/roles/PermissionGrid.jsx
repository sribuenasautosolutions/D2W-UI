import { groupByModule } from "./roleLabels";

/**
 * Permissions grouped by module. Without `onToggle` it only shows what is allowed;
 * with it, each pill is a switch and every module gets an All / None button.
 */
export default function PermissionGrid({ permissions, selected, onToggle, onToggleModule }) {
    const chosen = new Set(selected);

    return (
        <div className="role-modules">
            {groupByModule(permissions).map((group) => {
                const count = group.items.filter((p) => chosen.has(p.code)).length;
                const all = count === group.items.length;
                return (
                    <section key={group.key} className="role-module">
                        <div className="ui-row">
                            <h4 className="ui-row__grow">{group.label}</h4>
                            <span className="role-muted">{count} of {group.items.length}</span>
                            {onToggleModule && (
                                <button
                                    type="button"
                                    className="role-link"
                                    onClick={() => onToggleModule(group.items.map((p) => p.code), !all)}
                                >
                                    {all ? "None" : "All"}
                                </button>
                            )}
                        </div>
                        <div className="ui-chips">
                            {group.items.map((p) => {
                                const on = chosen.has(p.code);
                                const title = [p.code, p.description].filter(Boolean).join(": ");
                                const className = on ? "role-pill role-pill--on" : "role-pill";
                                return onToggle ? (
                                    <button key={p.code} type="button" className={className} aria-pressed={on} title={title} onClick={() => onToggle(p.code)}>
                                        {p.label}
                                    </button>
                                ) : (
                                    <span key={p.code} className={className} title={title}>
                                        {p.label}
                                        <span className="role-sr">{on ? " allowed" : " not allowed"}</span>
                                    </span>
                                );
                            })}
                        </div>
                    </section>
                );
            })}
        </div>
    );
}
