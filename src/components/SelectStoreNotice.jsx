// P3 (M4): shown on Store-specific pages when no validated activeStoreId is selected.
// Store-specific data is never loaded without an explicit, authorized store (fail-closed).
export default function SelectStoreNotice({ title = "Select a store", message }) {
  return (
    <div
      role="status"
      style={{
        margin: "24px auto",
        maxWidth: 520,
        padding: "28px 24px",
        border: "1px solid #e2e8f0",
        borderRadius: 12,
        background: "#f8fafc",
        textAlign: "center",
        color: "#334155",
      }}
    >
      <h2 style={{ margin: "0 0 8px", fontSize: 18, fontWeight: 600, color: "#0f172a" }}>{title}</h2>
      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>
        {message || "Choose a store from the store switcher in the sidebar to view this page's data."}
      </p>
    </div>
  );
}
