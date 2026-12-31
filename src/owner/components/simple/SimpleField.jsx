import { useId } from "react";

/** One big, plain input: label on top, the hint or the problem below. `action` is a button beside the input. */
export default function SimpleField({ label, hint, error, wide = false, action, ...rest }) {
    const id = useId();
    const input = <input id={id} autoComplete="off" aria-invalid={error ? true : undefined} aria-describedby={`${id}-note`} {...rest} />;
    return (
        <div className={`sf${wide ? " sf--wide" : ""}`}>
            <label htmlFor={id}>{label}</label>
            {action ? <div className="sf__row">{input}{action}</div> : input}
            <span id={`${id}-note`} className={error ? "sf__error" : "sf__hint"} role={error ? "alert" : undefined}>
                {error || hint}
            </span>
        </div>
    );
}
