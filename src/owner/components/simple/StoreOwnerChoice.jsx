import { useId } from "react";
import SimpleField from "./SimpleField";

const PERSON = "person:";

/**
 * Who runs the new store: one list with the `options` and, where given, the `people` who are already added. For the
 * form's grid. `kind` is an option's id, or "existing" for one of the people.
 */
export default function StoreOwnerChoice({ options, kind, onKind, person, onPerson, errors, people = [], userId, onUserId, disabled, personSaved, wide = false }) {
    const id = useId();
    const locked = disabled || personSaved;
    const field = (key) => ({
        value: person[key],
        error: errors[key],
        disabled: locked,
        onChange: (event) => onPerson(key, event.target.value),
    });
    const choose = ({ target: { value } }) => {
        const chosen = value.startsWith(PERSON);
        onKind(chosen ? "existing" : value);
        if (chosen) onUserId(value.slice(PERSON.length));
    };
    return (
        <>
            <div className={wide ? "sf sf--wide" : "sf"}>
                <label htmlFor={id}>Store owner</label>
                <select
                    id={id}
                    className="ui-input"
                    aria-invalid={errors.userId ? true : undefined}
                    aria-describedby={`${id}-note`}
                    value={kind !== "existing" ? kind : userId ? PERSON + userId : ""}
                    disabled={locked}
                    onChange={choose}
                >
                    {kind === "existing" && !userId && <option value="" disabled>Choose a person</option>}
                    {options.map((option) => <option key={option.id} value={option.id}>{option.title}</option>)}
                    {people.length > 0 && (
                        <optgroup label="Already added">
                            {people.map((m) => <option key={m.userId} value={PERSON + m.userId}>{m.userName}</option>)}
                        </optgroup>
                    )}
                </select>
                <span id={`${id}-note`} className={errors.userId ? "sf__error" : "sf__hint"} role={errors.userId ? "alert" : undefined}>
                    {errors.userId || options.find((option) => option.id === kind)?.note}
                </span>
            </div>
            {kind === "new" && (
                <div className="sf-grid sf--wide">
                    <SimpleField label="Store owner name" maxLength={80} {...field("name")} />
                    <SimpleField label="Store owner phone" inputMode="numeric" maxLength={10} hint="10 digits" {...field("phone")} />
                    <SimpleField label="Store owner email" type="email" hint="Used to sign in" {...field("email")} />
                    <SimpleField label="Store owner password" type="password" hint="8 or more, with A, a, 1 and a symbol" {...field("password")} autoComplete="new-password" />
                </div>
            )}
        </>
    );
}
