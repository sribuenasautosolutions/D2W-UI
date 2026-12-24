import "./ui.css";
import { EmptyState, ErrorState, TableSkeleton } from "./StateViews";

/**
 * columns: [{ key, header, render?(row, index), align?: "right" }]
 * Shows a skeleton, then error, then the empty message, then the rows. Scrolls sideways on small screens.
 * `stack`: on phones every row becomes a small card, with the column name before each value.
 * `keepRows`: while reloading, keep the old rows (dimmed) instead of the skeleton. Use it only when the
 * old rows may stay visible, such as paging or filtering, never after the store or account changes.
 */
export default function DataTable({
    columns,
    rows = [],
    rowKey = (row) => row.id,
    loading = false,
    error = "",
    onRetry,
    emptyMessage = "No records found.",
    onRowClick,
    label,
    keepRows = false,
    stack = false,
    footer,
}) {
    const refreshing = loading && keepRows && rows.length > 0;
    if (loading && !refreshing) return <TableSkeleton />;
    if (error) return <ErrorState message={error} onRetry={onRetry} />;
    if (!rows.length) return <EmptyState title={emptyMessage} />;

    const alignClass = (column) => (column.align === "right" ? "ui-table__right" : undefined);

    return (
        <div className={refreshing ? "ui-table-wrap ui-table-wrap--busy" : "ui-table-wrap"} aria-busy={refreshing || undefined}>
            <table className={stack ? "ui-table ui-table--stack" : "ui-table"} aria-label={label}>
                <thead>
                    <tr>
                        {columns.map((column) => (
                            <th key={column.key} scope="col" className={alignClass(column)}>
                                {column.header}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row, index) => (
                        <tr
                            key={rowKey(row)}
                            className={onRowClick ? "ui-table__row--click" : undefined}
                            tabIndex={onRowClick ? 0 : undefined}
                            onClick={onRowClick ? () => onRowClick(row) : undefined}
                            onKeyDown={
                                onRowClick
                                    ? (event) => {
                                          if (event.key === "Enter") onRowClick(row);
                                      }
                                    : undefined
                            }
                        >
                            {columns.map((column) => (
                                <td key={column.key} className={alignClass(column)} data-label={stack && column.header ? column.header : undefined}>
                                    {column.render ? column.render(row, index) : (row[column.key] ?? "—")}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
            {footer && <div className="ui-table__footer">{footer}</div>}
        </div>
    );
}
