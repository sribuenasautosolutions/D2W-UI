import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import toast from "react-hot-toast";
import { addPayment } from "../../services/paymentService";
import { newSaleKey } from "../../utils/saleKey";
import "./CollectPaymentModal.css";

const METHODS = [
  { value: "CASH", label: "Cash" },
  { value: "UPI", label: "UPI" },
  { value: "CARD", label: "Card" },
  { value: "BANK_TRANSFER", label: "Bank Transfer" },
  { value: "CHEQUE", label: "Cheque" },
];

const money = (v) =>
  `₹${Number(v || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const makeRow = (amount = "") => ({
  id: `${Date.now()}-${Math.random()}`,
  method: "CASH",
  amount: amount === "" ? "" : String(amount),
  transactionNumber: "",
  remarks: "",
});

export default function CollectPaymentModal({
  open,
  sale,
  collectedBy,
  onClose,
  onSaved,
}) {
  const totalAmount = Number(sale?.totalAmount || 0);
  const paidAmount = Number(sale?.paidAmount || 0);
  const balanceAmount = useMemo(() => {
    if (sale?.balanceAmount != null) return Math.max(0, Number(sale.balanceAmount));
    return Math.max(0, totalAmount - paidAmount);
  }, [sale, totalAmount, paidAmount]);

  const [rows, setRows] = useState([makeRow()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const paymentKeyRef = useRef(null);

  useEffect(() => {
    if (open && sale) {
      paymentKeyRef.current = newSaleKey();
      setRows([makeRow(balanceAmount > 0 ? balanceAmount.toFixed(2) : "")]);
      setError("");
      setSaving(false);
    }
  }, [open, sale, balanceAmount]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape" && !saving) onClose?.();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, saving, onClose]);

  if (!open || !sale) return null;

  const invoiceNumber = `INV-${String(sale.orderId).padStart(6, "0")}`;
  const status = String(sale.paymentStatus || (paidAmount > 0 ? "PARTIALLY_PAID" : "UNPAID"));
  const statusLabel = status.replace(/_/g, " ");

  const updateRow = (id, field, value) => {
    setError("");
    setRows((prev) =>
      prev.map((r) =>
        r.id === id
          ? {
              ...r,
              [field]: value,
              ...(field === "method" && value === "CASH" ? { transactionNumber: "" } : {}),
            }
          : r
      )
    );
  };

  const addRow = () => setRows((prev) => [...prev, makeRow("")]);
  const removeRow = (id) =>
    setRows((prev) => (prev.length === 1 ? [makeRow("")] : prev.filter((r) => r.id !== id)));

  const enteredTotal = rows.reduce((sum, r) => sum + Math.max(0, Number(r.amount || 0)), 0);
  const remainingAfter = Math.max(0, balanceAmount - enteredTotal);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;

    const hasTooManyDecimals = rows.some((r) => /\.\d{3,}$/.test(String(r.amount || "").trim()));
    if (hasTooManyDecimals) {
      setError("Amounts can have at most 2 decimal places.");
      return;
    }

    const activeRows = rows.filter((r) => Number(r.amount) > 0);
    if (activeRows.length === 0) {
      setError("Enter a payment amount greater than 0.");
      return;
    }

    const missingRef = activeRows.find(
      (r) => r.method !== "CASH" && !r.transactionNumber.trim()
    );
    if (missingRef) {
      setError(`Enter the Transaction / Cheque No. for ${missingRef.method.replace(/_/g, " ")}.`);
      return;
    }

    const payments = activeRows.map((r) => {
      const amt = Number(r.amount);
      if (r.method === "CASH") {
        return {
          amount: amt,
          paymentMethod: "CASH",
          transactionNumber: null,
          remarks: r.remarks.trim() || null,
          customerTendered: amt,
        };
      }
      return {
        amount: amt,
        paymentMethod: r.method,
        transactionNumber: r.transactionNumber.trim(),
        remarks: r.remarks.trim() || null,
        customerTendered: null,
      };
    });

    setSaving(true);
    setError("");
    try {
      await addPayment(
        {
          orderId: Number(sale.orderId),
          collectedBy: (collectedBy || "Staff").trim(),
          payments,
          allowPartial: true,
        },
        (paymentKeyRef.current ??= newSaleKey())
      );
      toast.success(`Payment of ${money(enteredTotal)} collected for ${invoiceNumber}.`);
      onSaved?.();
      onClose?.();
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message ||
        "Could not save payment. Please try again.";
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="cpm-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose?.();
      }}
    >
      <div className="cpm-modal" role="dialog" aria-modal="true" aria-labelledby="cpm-title">
        <div className="cpm-header">
          <div>
            <h2 id="cpm-title">Collect Payment</h2>
            <p className="cpm-subtitle">
              {invoiceNumber}
              {sale.customerName ? ` · ${sale.customerName}` : ""}
              {sale.customerPhone ? ` (${sale.customerPhone})` : ""}
            </p>
          </div>
          <button
            type="button"
            className="cpm-close"
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="cpm-body">
          <div className="cpm-stats">
            <div className="cpm-stat">
              <span>Total</span>
              <strong>{money(totalAmount)}</strong>
            </div>
            <div className="cpm-stat is-paid">
              <span>Paid</span>
              <strong>{money(paidAmount)}</strong>
            </div>
            <div className="cpm-stat is-due">
              <span>Balance Due</span>
              <strong>{money(balanceAmount)}</strong>
            </div>
            <div className="cpm-stat is-status">
              <span>Status</span>
              <em className={`cpm-pill is-${status.toLowerCase()}`}>{statusLabel}</em>
            </div>
          </div>

          <p className="cpm-hint">
            You can collect a partial payment — the remaining balance stays due on this invoice.
          </p>

          <div className="cpm-rows">
            {rows.map((row) => (
              <div className="cpm-row" key={row.id}>
                <label className="cpm-field">
                  <span>Method</span>
                  <select
                    value={row.method}
                    onChange={(e) => updateRow(row.id, "method", e.target.value)}
                  >
                    {METHODS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="cpm-field">
                  <span>Amount (₹) *</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={row.amount}
                    onChange={(e) => updateRow(row.id, "amount", e.target.value)}
                    onWheel={(e) => e.currentTarget.blur()}
                  />
                </label>

                <label className="cpm-field">
                  <span>{row.method === "CASH" ? "Ref. No." : "Transaction / Cheque No. *"}</span>
                  <input
                    type="text"
                    disabled={row.method === "CASH"}
                    placeholder={row.method === "CASH" ? "N/A for Cash" : "Enter ref. no."}
                    value={row.transactionNumber}
                    onChange={(e) => updateRow(row.id, "transactionNumber", e.target.value)}
                  />
                </label>

                <label className="cpm-field cpm-field-remarks">
                  <span>Remarks</span>
                  <input
                    type="text"
                    placeholder="Optional"
                    value={row.remarks}
                    onChange={(e) => updateRow(row.id, "remarks", e.target.value)}
                  />
                </label>

                {rows.length > 1 && (
                  <button
                    type="button"
                    className="cpm-remove"
                    onClick={() => removeRow(row.id)}
                    aria-label="Remove payment row"
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            ))}
          </div>

          <button type="button" className="cpm-add-row" onClick={addRow}>
            <Plus size={14} /> Add another payment method
          </button>

          {enteredTotal > 0 && (
            <div className="cpm-preview">
              <span>
                Collecting now: <strong>{money(enteredTotal)}</strong>
              </span>
              <span>
                Remaining after payment:{" "}
                <strong className={remainingAfter === 0 ? "is-ok" : "is-due"}>
                  {money(remainingAfter)}
                </strong>
              </span>
            </div>
          )}

          {error && <div className="cpm-error">{error}</div>}

          <div className="cpm-footer">
            <button
              type="button"
              className="cpm-btn-cancel"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="cpm-btn-save"
              disabled={saving || enteredTotal <= 0}
            >
              {saving ? "Saving..." : `Collect ${enteredTotal > 0 ? money(enteredTotal) : "Payment"}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
