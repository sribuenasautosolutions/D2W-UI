/**
 * Reusable client-side pagination bar for tables across the Catalogue module.
 * Uses the app's existing CSS custom properties so it matches every section cleanly.
 */
export default function TablePagination({
  totalItems,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [25, 50, 100],
  itemLabel = "items",
}) {
  if (!totalItems || totalItems <= 0) return null;

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(safePage * pageSize, totalItems);

  const btnStyle = (disabled) => ({
    padding: "6px 12px",
    borderRadius: 7,
    border: "1px solid var(--c-border)",
    background: disabled ? "var(--c-bg-soft)" : "var(--c-surface)",
    color: disabled ? "var(--c-text-faint)" : "var(--c-text)",
    fontSize: 12.5,
    fontWeight: 500,
    cursor: disabled ? "not-allowed" : "pointer",
  });

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        flexWrap: "wrap",
        gap: 10,
        padding: "10px 16px",
        borderTop: "1px solid var(--c-border)",
        fontSize: 12.5,
        color: "var(--c-text-soft)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span>
          Showing <strong>{start}–{end}</strong> of <strong>{totalItems}</strong> {itemLabel}
        </span>
        {onPageSizeChange && (
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span>Rows:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                onPageSizeChange(Number(e.target.value));
                onPageChange(1);
              }}
              style={{
                padding: "4px 8px",
                borderRadius: 6,
                border: "1px solid var(--c-border)",
                background: "var(--c-surface)",
                color: "var(--c-text)",
                fontSize: 12.5,
              }}
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <button
          type="button"
          style={btnStyle(safePage <= 1)}
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
        >
          Previous
        </button>
        <span style={{ fontWeight: 500, color: "var(--c-text)" }}>
          Page {safePage} of {totalPages}
        </span>
        <button
          type="button"
          style={btnStyle(safePage >= totalPages)}
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}
