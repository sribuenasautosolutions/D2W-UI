import { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";
import api from "../../../services/api";
import { formatDate } from "../../../utils/formatDate";
import "./VendorBillPaymentModal.css";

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

export default function VendorBillPaymentModal({
  open,
  bill,
  paidBy,
  onClose,
  onSaved,
}) {
  const [history, setHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [amount, setAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("BANK_TRANSFER");
  const [transactionNumber, setTransactionNumber] = useState("");
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const totalAmount = Number(bill?.totalAmount || 0);
  const amountPaid = Number(bill?.amountPaid || 0);
  const balanceDue =
    bill?.balanceDue != null
      ? Math.max(0, Number(bill.balanceDue))
      : Math.max(0, totalAmount - amountPaid);

  const loadHistory = useCallback(async () => {
    if (!bill?.receiptId) return;
    setLoadingHistory(true);
    try {
      const res = await api.get(`/vendor-purchases/${bill.receiptId}/payments`);
      setHistory(Array.isArray(res.data) ? res.data : []);
    } catch {
      setHistory([]);
    } finally {
      setLoadingHistory(false);
    }
  }, [bill?.receiptId]);

  useEffect(() => {
    if (open && bill?.receiptId) {
      setAmount(balanceDue > 0 ? balanceDue.toFixed(2) : "");
      setPaymentMethod("BANK_TRANSFER");
      setTransactionNumber("");
      setPaymentDate(new Date().toISOString().slice(0, 10));
      setRemarks("");
      setError("");
      loadHistory();
    }
  }, [open, bill?.receiptId, balanceDue, loadHistory]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape" && !saving) onClose?.();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, saving, onClose]);

  if (!open || !bill) return null;

  const status = String(bill.paymentStatus || (amountPaid > 0 ? "PARTIALLY_PAID" : "UNPAID"));
  const statusLabel = status.replace(/_/g, " ");
  const numericAmount = Number(amount || 0);
  const remainingAfter = Math.max(0, balanceDue - numericAmount);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving || balanceDue <= 0) return;
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError("Enter a payment amount greater than 0.");
      return;
    }
    if (numericAmount > balanceDue + 0.001) {
      setError(`Payment cannot exceed balance due (${money(balanceDue)}).`);
      return;
    }
    if (paymentMethod !== "CASH" && !transactionNumber.trim()) {
      setError(`Enter the Transaction / Cheque No. for ${paymentMethod.replace(/_/g, " ")}.`);
      return;
    }

    setSaving(true);
    setError("");
    try {
      await api.post(`/vendor-purchases/${bill.receiptId}/payments`, {
        amount: numericAmount,
        paymentMethod,
        transactionNumber: paymentMethod === "CASH" ? null : transactionNumber.trim(),
        paymentDate,
        remarks: remarks.trim() || null,
        paidBy: paidBy || undefined,
      });
      await onSaved?.();
      onClose?.();
    } catch (err) {
      setError(
        err?.response?.data?.message ||
          err?.response?.data?.error ||
          "Could not record payment. Please try again."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="vpm-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose?.();
      }}
    >
      <div className="vpm-modal" role="dialog" aria-modal="true" aria-labelledby="vpm-title">
        <div className="vpm-header">
          <div>
            <h2 id="vpm-title">Vendor Payments</h2>
            <p className="vpm-subtitle">
              {bill.vendorInvoiceNumber || `Bill #${bill.receiptId}`}
              {bill.vendorName ? ` · ${bill.vendorName}` : ""}
            </p>
          </div>
          <button
            type="button"
            className="vpm-close"
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="vpm-body">
          <div className="vpm-stats">
            <div className="vpm-stat">
              <span>Bill Total</span>
              <strong>{money(totalAmount)}</strong>
            </div>
            <div className="vpm-stat is-paid">
              <span>Paid</span>
              <strong>{money(amountPaid)}</strong>
            </div>
            <div className="vpm-stat is-due">
              <span>Balance Due</span>
              <strong>{money(balanceDue)}</strong>
            </div>
            <div className="vpm-stat">
              <span>Status</span>
              <em className={`vpm-pill is-${status.toLowerCase()}`}>{statusLabel}</em>
            </div>
          </div>

          {balanceDue > 0 && (
            <form onSubmit={handleSubmit} className="vpm-form">
              <div className="vpm-form-title">Record New Payment</div>
              <div className="vpm-grid">
                <label className="vpm-field">
                  <span>Amount (₹) *</span>
                  <input
                    type="number"
                    min="0.01"
                    max={balanceDue}
                    step="0.01"
                    value={amount}
                    onChange={(e) => { setAmount(e.target.value); setError(""); }}
                    onWheel={(e) => e.currentTarget.blur()}
                    placeholder="0.00"
                  />
                </label>

                <label className="vpm-field">
                  <span>Method *</span>
                  <select
                    value={paymentMethod}
                    onChange={(e) => {
                      setPaymentMethod(e.target.value);
                      if (e.target.value === "CASH") setTransactionNumber("");
                      setError("");
                    }}
                  >
                    {METHODS.map((m) => (
                      <option key={m.value} value={m.value}>{m.label}</option>
                    ))}
                  </select>
                </label>

                <label className="vpm-field">
                  <span>Payment Date *</span>
                  <input
                    type="date"
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                  />
                </label>

                <label className="vpm-field">
                  <span>{paymentMethod === "CASH" ? "Ref. No." : "Transaction / Cheque No. *"}</span>
                  <input
                    type="text"
                    disabled={paymentMethod === "CASH"}
                    placeholder={paymentMethod === "CASH" ? "N/A for Cash" : "Enter ref. no."}
                    value={transactionNumber}
                    onChange={(e) => { setTransactionNumber(e.target.value); setError(""); }}
                  />
                </label>
              </div>

              <label className="vpm-field" style={{ marginTop: 10 }}>
                <span>Remarks</span>
                <input
                  type="text"
                  placeholder="Optional note (e.g. 1st installment, advance)"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                />
              </label>

              {numericAmount > 0 && (
                <div className="vpm-preview">
                  <span>Paying now: <strong>{money(numericAmount)}</strong></span>
                  <span>
                    Remaining after payment:{" "}
                    <strong className={remainingAfter === 0 ? "is-ok" : "is-due"}>
                      {money(remainingAfter)}
                    </strong>
                  </span>
                </div>
              )}

              {error && <div className="vpm-error">{error}</div>}

              <div className="vpm-form-actions">
                <button type="button" className="vpm-btn-cancel" onClick={onClose} disabled={saving}>
                  Close
                </button>
                <button type="submit" className="vpm-btn-save" disabled={saving || numericAmount <= 0}>
                  {saving ? "Saving..." : `Record ${numericAmount > 0 ? money(numericAmount) : "Payment"}`}
                </button>
              </div>
            </form>
          )}

          <div className="vpm-history">
            <div className="vpm-history-title">
              Payment History <span>({history.length})</span>
            </div>
            {loadingHistory ? (
              <div className="vpm-history-empty">Loading payment history...</div>
            ) : history.length === 0 ? (
              <div className="vpm-history-empty">No payments recorded yet.</div>
            ) : (
              <table className="vpm-history-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Method</th>
                    <th>Ref / Note</th>
                    <th>By</th>
                    <th className="num">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((p) => (
                    <tr key={p.id}>
                      <td>{formatDate(p.paymentDate)}</td>
                      <td>{String(p.paymentMethod || "").replace(/_/g, " ")}</td>
                      <td>
                        {p.transactionNumber || p.remarks || "—"}
                        {p.transactionNumber && p.remarks && (
                          <div className="vpm-history-sub">{p.remarks}</div>
                        )}
                      </td>
                      <td>{p.paidBy || "—"}</td>
                      <td className="num"><strong>{money(p.amount)}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
