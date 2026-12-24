import SimpleField from "./SimpleField";

/** Who runs the new store. `people` is left out where nobody can be chosen yet. */
export default function StoreOwnerChoice({ options, kind, onKind, person, onPerson, errors, people, userId, onUserId, disabled, personSaved }) {
    const field = (key) => ({
        value: person[key],
        error: errors[key],
        disabled: disabled || personSaved,
        onChange: (event) => onPerson(key, event.target.value),
    });
    return (
        <fieldset className="s-set sf--wide">
            <legend>Who is the store owner?</legend>
            <div className="s-jobs">
                {options.map(({ id, title, note }) => (
                    <label key={id} className={kind === id ? "is-on" : undefined}>
                        <input type="radio" name="store-owner" value={id} checked={kind === id} disabled={disabled || personSaved} onChange={() => onKind(id)} />
                        <b>{title}</b>
                        <span>{note}</span>
                    </label>
                ))}
            </div>
            {kind === "new" && (
                <div className="sf-grid s-set__more">
                    <SimpleField label="Store owner name" maxLength={80} {...field("name")} />
                    <SimpleField label="Store owner phone" inputMode="numeric" maxLength={10} hint="10 digits" {...field("phone")} />
                    <SimpleField label="Store owner email" type="email" hint="Used to sign in" {...field("email")} />
                    <SimpleField label="Store owner password" type="password" hint="8 or more, with A, a, 1 and a symbol" {...field("password")} autoComplete="new-password" />
                </div>
            )}
            {kind === "existing" && (
                <div className="sf s-set__more">
                    <select className="ui-input" aria-label="Choose the store owner" aria-invalid={errors.userId ? true : undefined} value={userId} disabled={disabled} onChange={(e) => onUserId(e.target.value)}>
                        <option value="">Choose a person</option>
                        {people.map((m) => <option key={m.userId} value={m.userId}>{m.userName}</option>)}
                    </select>
                    {errors.userId && <span className="sf__error" role="alert">{errors.userId}</span>}
                </div>
            )}
        </fieldset>
    );
}
