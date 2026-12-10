import Button from "./Button";
import "./ui.css";

/**
 * search: { value, onChange(text), placeholder }
 * filters: [{ key, label, value, onChange(value), options: [{ value, label }] }]
 * `canReset` enables the Reset button.
 */
export default function FilterBar({ search, filters = [], onReset, canReset = false }) {
    return (
        <div className="ui-filter-bar" role="search">
            {search && (
                <input
                    type="search"
                    className="ui-input ui-filter-bar__search"
                    aria-label={search.placeholder}
                    placeholder={search.placeholder}
                    value={search.value}
                    onChange={(event) => search.onChange(event.target.value)}
                />
            )}
            {filters.map((filter) => (
                <select
                    key={filter.key}
                    className="ui-input ui-filter-bar__select"
                    aria-label={filter.label}
                    value={filter.value}
                    onChange={(event) => filter.onChange(event.target.value)}
                >
                    {filter.options.map((option) => (
                        <option key={option.value} value={option.value}>
                            {option.label}
                        </option>
                    ))}
                </select>
            ))}
            {onReset && (
                <Button variant="secondary" onClick={onReset} disabled={!canReset}>
                    Reset
                </Button>
            )}
        </div>
    );
}
