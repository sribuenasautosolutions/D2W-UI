import { useState } from "react";

/**
 * Confirmation dialog for Platform Admin lifecycle actions (P1 §11.6). When `requireText` is set the
 * confirm button stays disabled until exactly that text is typed.
 */
function ConfirmDialog({ title, message, confirmLabel, destructive = false, requireText = null, busy = false, error = "", onConfirm, onCancel }) {
    const [typed, setTyped] = useState("");
    const canConfirm = !busy && (!requireText || typed.trim() === requireText);

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
            <div className="bg-white rounded-2xl shadow-xl w-full max-w-md">
                <div className="px-5 py-4 border-b border-slate-200">
                    <h2 id="confirm-title" className="text-base font-semibold text-slate-900">{title}</h2>
                </div>
                <div className="px-5 py-4 space-y-3 text-sm text-slate-700">
                    <p>{message}</p>
                    {requireText && (
                        <label className="block text-xs text-slate-600">
                            Type <span className="font-semibold text-slate-900">{requireText}</span> to confirm
                            <input
                                type="text"
                                value={typed}
                                onChange={(e) => setTyped(e.target.value)}
                                className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-indigo-500"
                                autoComplete="off"
                            />
                        </label>
                    )}
                    {error && <p className="text-xs text-red-600" role="alert">{error}</p>}
                </div>
                <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-200">
                    <button type="button" onClick={onCancel} disabled={busy} className="px-4 py-2 text-xs font-medium rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50">
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={onConfirm}
                        disabled={!canConfirm}
                        className={`px-4 py-2 text-xs font-semibold rounded-xl text-white disabled:opacity-50 ${destructive ? "bg-red-600 hover:bg-red-700" : "bg-indigo-600 hover:bg-indigo-700"}`}
                    >
                        {busy ? "Working…" : confirmLabel}
                    </button>
                </div>
            </div>
        </div>
    );
}

export default ConfirmDialog;
