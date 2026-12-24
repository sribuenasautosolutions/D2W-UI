import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import Button from "./Button";
import "./ui.css";

/**
 * search: { value, onChange(text), placeholder }
 * filters: [{ key, label, value, onChange(value), options: [{ value, label }] }]
 * A filter with `more: true` stays behind the "More filters" button until it is used.
 * `canReset` shows the Clear button.
 */
export default function FilterBar({ search, filters = [], onReset, canReset = false }) {
    const [open, setOpen] = useState(false);
    const extra = filters.filter((f) => f.more);
    const inUse = extra.some((f) => f.value && f.value !== "ALL");
    const shown = open || inUse ? filters : filters.filter((f) => !f.more);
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
            {shown.map((filter) => (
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
            {extra.length > 0 && !inUse && (
                <Button variant="secondary" aria-expanded={open} onClick={() => setOpen(!open)}>
                    <SlidersHorizontal size={16} aria-hidden="true" /> {open ? "Fewer filters" : "More filters"}
                </Button>
            )}
            {onReset && canReset && (
                <Button variant="secondary" onClick={onReset}>
                    Clear
                </Button>
            )}
        </div>
    );
}
