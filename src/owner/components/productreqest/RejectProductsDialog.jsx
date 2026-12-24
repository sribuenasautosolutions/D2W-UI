import { useState } from "react";
import Button from "../../../components/ui/Button";
import Dialog from "../../../components/ui/Dialog";
import FormField from "../../../components/ui/FormField";
import { rejectLocalProduct } from "../../../services/localProductService";

const REASON_MAX_LENGTH = 255;

/** Rejects one or more pending products with one reason. onDone(rejectedCount) runs when at least one was rejected. */
export default function RejectProductsDialog({ products, onClose, onDone }) {
    const [reason, setReason] = useState("");
    const [showErrors, setShowErrors] = useState(false);
    const [saving, setSaving] = useState(false);
    const [failures, setFailures] = useState(null); // null until the first try
    const [rejected, setRejected] = useState(0);
    const finished = failures !== null;

    const close = () => {
        if (saving) return;
        if (rejected > 0) onDone(rejected);
        else onClose();
    };

    const reject = async () => {
        setShowErrors(true);
        if (saving || !reason.trim()) return;
        setSaving(true);
        const failed = [];
        let count = 0;
        // One at a time, so one refused product does not stop the others.
        for (const product of products) {
            try {
                await rejectLocalProduct(product.approvalRequestId, reason.trim());
                count += 1;
            } catch (error) {
                failed.push({ product, message: error?.response?.data?.message || "Could not be rejected." });
            }
        }
        if (failed.length === 0) {
            onDone(count);
            return;
        }
        setRejected(count);
        setFailures(failed);
        setSaving(false);
    };

    return (
        <Dialog
            title={products.length === 1 ? "Reject product" : `Reject ${products.length} products`}
            onClose={close}
            footer={finished ? (
                <Button onClick={close}>Close</Button>
            ) : (
                <>
                    <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
                    <Button variant="danger" onClick={reject} loading={saving} loadingText="Rejecting…">Reject</Button>
                </>
            )}
        >
            {finished ? (
                <>
                    <div>{rejected} rejected, {failures.length} not rejected.</div>
                    <ul className="pa-bulk-list">
                        {failures.map(({ product, message }) => (
                            <li key={product.approvalRequestId}><strong>{product.partNumber}</strong> – {message}</li>
                        ))}
                    </ul>
                </>
            ) : (
                <>
                    <ul className="pa-bulk-list">
                        {products.map((product) => (
                            <li key={product.approvalRequestId}><strong>{product.partNumber}</strong> – {product.productName}</li>
                        ))}
                    </ul>
                    <div>The product is not added to the catalogue. The store keeps its own stock. This cannot be undone.</div>
                    <FormField
                        as="textarea"
                        rows={3}
                        label="Reason *"
                        maxLength={REASON_MAX_LENGTH}
                        value={reason}
                        onChange={(event) => setReason(event.target.value)}
                        error={showErrors && !reason.trim() ? "Enter a reason" : undefined}
                    />
                </>
            )}
        </Dialog>
    );
}
