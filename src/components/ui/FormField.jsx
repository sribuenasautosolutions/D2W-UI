import { useId } from "react";
import "./ui.css";

/**
 * A labelled input. Use `as="select"` (pass <option> children) or `as="textarea"`.
 * `error` shows under the field.
 */
export default function FormField({ label, error, as: Control = "input", children, className = "", ...rest }) {
    const generatedId = useId();
    const id = rest.id || generatedId;
    const errorId = `${id}-error`;

    return (
        <div className={`ui-field ${className}`.trim()}>
            <label className="ui-field__label" htmlFor={id}>
                {label}
            </label>
            <Control
                {...rest}
                id={id}
                className="ui-input"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
            >
                {children}
            </Control>
            {error && (
                <span className="ui-field__error" id={errorId} role="alert">
                    {error}
                </span>
            )}
        </div>
    );
}
