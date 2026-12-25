import { useState } from "react";
import Button from "../../../components/ui/Button";
import Dialog from "../../../components/ui/Dialog";
import { autoMergeMatchingProducts } from "../../../services/localProductService";

/**
 * Confirmation + execution + summary dialog for POST /local-products/auto-merge-matching.
 * Reuses the existing manual merge workflow on the backend; unmatched products remain pending.
 */
export default function AutoMergeDialog({ matchedCount, totalPending, onClose, onDone }) {
    const [running, setRunning] = useState(false);
    const [error, setError] = useState("");
    const [summary, setSummary] = useState(null);

    const unmatchedCount = Math.max(0, totalPending - matchedCount);

    const close = () => {
        if (running) return;
        if (summary) onDone(summary);
        else onClose();
    };

    const runAutoMerge = async () => {
        if (running || matchedCount === 0) return;
        setRunning(true);
        setError("");
        try {
            const data = await autoMergeMatchingProducts();
            setSummary(data);
        } catch (err) {
            setError(
                err?.response?.data?.message ||
                err?.response?.data?.error ||
                "Auto-merge failed. Please try again."
            );
        } finally {
            setRunning(false);
        }
    };

    return (
        <Dialog
            title="Auto-Merge Matching Products"
            onClose={close}
            footer={summary ? (
                <Button onClick={close}>Close</Button>
            ) : (
                <>
                    <Button variant="secondary" onClick={onClose} disabled={running}>
                        Cancel
                    </Button>
                    <Button
                        onClick={runAutoMerge}
                        loading={running}
                        loadingText="Merging…"
                        disabled={matchedCount === 0}
                    >
                        {`Auto-Merge ${matchedCount}`}
                    </Button>
                </>
            )}
        >
            {error && (
                <div className="pa-bulk-reason" role="alert" style={{ marginBottom: 12 }}>
                    {error}
                </div>
            )}

            {summary ? (
                <div>
                    <div style={{ marginBottom: 10 }}>
                        <strong>{summary.mergedCount}</strong> merged,{" "}
                        <strong>{summary.skippedNoMatch}</strong> unmatched (left pending),{" "}
                        <strong>{summary.failedCount}</strong> failed{" "}
                        (out of <strong>{summary.totalPending}</strong> pending).
                    </div>
                    {summary.failed && summary.failed.length > 0 && (
                        <>
                            <div style={{ fontWeight: 600, marginBottom: 6 }}>
                                Failed products ({summary.failed.length}):
                            </div>
                            <ul className="pa-bulk-list">
                                {summary.failed.map((item) => (
                                    <li key={item.approvalRequestId}>
                                        <strong>{item.partNumber}</strong>
                                        {item.productName ? ` – ${item.productName}` : ""}
                                        <div className="pa-bulk-reason">{item.reason}</div>
                                    </li>
                                ))}
                            </ul>
                        </>
                    )}
                </div>
            ) : (
                <div>
                    <p style={{ margin: "0 0 8px" }}>
                        <strong>{matchedCount}</strong> pending product{matchedCount === 1 ? "" : "s"} match an existing Global Product by part number and will be merged using the standard merge rules (stock, batches, unit checks, and ledger entries).
                    </p>
                    <p style={{ margin: 0 }}>
                        <strong>{unmatchedCount}</strong> unmatched product{unmatchedCount === 1 ? "" : "s"} will remain <strong>pending</strong> for manual review.
                    </p>
                </div>
            )}
        </Dialog>
    );
}
