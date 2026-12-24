import { useId } from "react";

/** One big, plain input: label on top, the hint or the problem below. */
export default function SimpleField({ label, hint, error, wide = false, ...rest }) {
    const id = useId();
    return (
        <div className={`sf${wide ? " sf--wide" : ""}`}>
            <label htmlFor={id}>{label}</label>
            <input id={id} autoComplete="off" aria-invalid={error ? true : undefined} aria-describedby={`${id}-note`} {...rest} />
            <span id={`${id}-note`} className={error ? "sf__error" : "sf__hint"} role={error ? "alert" : undefined}>
                {error || hint}
            </span>
        </div>
    );
}
