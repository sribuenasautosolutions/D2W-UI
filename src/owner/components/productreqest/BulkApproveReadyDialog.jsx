import { useState } from "react";
import Button from "../../../components/ui/Button";
import Dialog from "../../../components/ui/Dialog";
import { bulkApproveReadyProducts } from "../../../services/localProductService";

/**
 * Confirmation + execution + summary dialog for POST /local-products/bulk-approve-ready.
 * Approves only pending NEW products whose name, brand, category, subcategory (if given),
 * and part type already match existing catalogue records. HSN is optional.
 */
export default function BulkApproveReadyDialog({ onClose, onDone }) {
    const [running, setRunning] = useState(false);
    const [error, setError] = useState("");
    const [summary, setSummary] = useState(null);

    const close = () => {
        if (running) return;
        if (summary) onDone(summary);
        else onClose();
    };

    const runBulkApprove = async () => {
        if (running) return;
        setRunning(true);
        setError("");
        try {
            const data = await bulkApproveReadyProducts(undefined, 100);
            setSummary(data);
        } catch (err) {
            setError(
                err?.response?.data?.message ||
                err?.response?.data?.error ||
                "Bulk approve failed. Please try again."
            );
        } finally {
            setRunning(false);
        }
    };

    return (
        <Dialog
            title="Bulk Approve Ready Products"
            onClose={close}
            footer={summary ? (
                <Button onClick={close}>Close</Button>
            ) : (
                <>
                    <Button variant="secondary" onClick={onClose} disabled={running}>
                        Cancel
                    </Button>
                    <Button onClick={runBulkApprove} loading={running} loadingText="Approving…">
                        Approve Ready (up to 100)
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
                        <strong>{summary.approvedCount}</strong> approved,{" "}
                        <strong>{summary.skippedNotReady}</strong> skipped (not ready or already in Global),{" "}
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
                        Approves pending new products whose <strong>Name</strong>, <strong>Brand</strong>,{" "}
                        <strong>Category</strong>, <strong>Subcategory</strong> (when fetched), and{" "}
                        <strong>Part Type</strong> already exist in your catalogue.
                    </p>
                    <p style={{ margin: 0 }}>
                        <strong>HSN is optional</strong> (uses Part Type default if set, otherwise blank so you can add it later).
                        Existing Global Products are skipped for <strong>Auto-Merge Matching</strong>, and unknown values stay pending.
                    </p>
                </div>
            )}
        </Dialog>
    );
}
