import { useEffect, useRef, useState } from "react";
import api from "../../../services/api";
import { getVariantReviewCandidates } from "../../../services/vehicleService";
import Button from "../../../components/ui/Button";
import Dialog from "../../../components/ui/Dialog";
import FormField from "../../../components/ui/FormField";

const REASON_MAX_LENGTH = 500;

const FIELD_LABELS = {
    variantName: "Variant name",
    variantType: "Variant type",
    engineCapacity: "Engine capacity",
    engineCode: "Engine code",
    region: "Region",
    variantStartMonth: "Start month",
    variantEndYear: "End year",
    variantEndMonth: "End month",
    enginePowerHp: "Engine power (hp)",
};

/**
 * Shown when the backend finds similar variants. Saves `payload` only after the user confirms it is a
 * different vehicle and gives a reason. The backend checks again, so it can answer with a new list.
 * Optional onUseExisting(variantId) adds "Use this variant" to each active candidate and saves nothing.
 */
export default function VariantReviewDialog({ payload, candidates: firstCandidates, onClose, onSaved, onUseExisting }) {
    const [candidates, setCandidates] = useState(firstCandidates);
    const [listChanged, setListChanged] = useState(false);
    const [confirmed, setConfirmed] = useState(false);
    const [reason, setReason] = useState("");
    const [showErrors, setShowErrors] = useState(false);
    const [saveError, setSaveError] = useState("");
    const [saving, setSaving] = useState(false);
    const introRef = useRef(null);

    // Start at the list, not at the reason field below it.
    useEffect(() => {
        introRef.current?.focus({ preventScroll: true });
        introRef.current?.closest(".ui-dialog")?.scrollTo(0, 0);
    }, [candidates]);

    const save = async () => {
        setShowErrors(true);
        setSaveError("");
        if (!confirmed || !reason.trim()) return;

        setSaving(true);
        try {
            const response = await api.post("/vehicle-variants", {
                ...payload,
                differentFromVariantIds: candidates.map((candidate) => candidate.variantId),
                differentVariantReason: reason.trim(),
            });
            onSaved(response);
        } catch (error) {
            const updated = getVariantReviewCandidates(error);
            if (updated) {
                // The earlier confirmation was for another list, so ask again.
                setCandidates(updated);
                setListChanged(true);
                setConfirmed(false);
                setShowErrors(false);
            } else {
                setSaveError(
                    error.response?.data?.errors?.join(", ") ||
                    error.response?.data?.message ||
                    error.message ||
                    "Error saving variant"
                );
            }
            setSaving(false);
        }
    };

    return (
        <Dialog
            wide
            title="Similar variants already exist"
            onClose={() => !saving && onClose()}
            footer={
                <>
                    <Button variant="secondary" onClick={onClose} disabled={saving}>
                        Go back
                    </Button>
                    <Button onClick={save} loading={saving} loadingText="Saving…">
                        Save as different variant
                    </Button>
                </>
            }
        >
            <div ref={introRef} tabIndex={-1} style={{ outline: "none" }}>
                {listChanged
                    ? "The list of similar variants has changed. Check it again before you save."
                    : `“${payload.variantName}” has not been saved. Check whether it is one of these variants.`}
            </div>

            {candidates.map((candidate) => (
                <section key={candidate.variantId} aria-label={`Variant ${candidate.variantId}`}>
                    <div className="vm-cell-strong">
                        {candidate.variantFullName || candidate.variantName}{" "}
                        <span className={`vm-badge ${candidate.isActive !== false ? "vm-badge-green" : "vm-badge-gray"}`}>
                            {candidate.isActive !== false ? "Active" : "Inactive"}
                        </span>{" "}
                        <span className="vm-badge vm-badge-gray">ID {candidate.variantId}</span>
                        {onUseExisting && candidate.isActive !== false && (
                            <>
                                {" "}
                                <Button variant="secondary" small onClick={() => onUseExisting(candidate.variantId)} disabled={saving}>
                                    Use this variant
                                </Button>
                            </>
                        )}
                    </div>
                    <div className="vm-table-scroll">
                        <table className="vm-table">
                            <thead>
                                <tr>
                                    <th>Difference</th>
                                    <th>Saved</th>
                                    <th>New</th>
                                </tr>
                            </thead>
                            <tbody>
                                {(candidate.differences || []).map((difference) => (
                                    <tr key={difference.field}>
                                        <td>{FIELD_LABELS[difference.field] || difference.field}</td>
                                        <td>{difference.saved?.trim() ? difference.saved : "Not set"}</td>
                                        <td>{difference.requested?.trim() ? difference.requested : "Not set"}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>
            ))}

            <FormField
                as="textarea"
                rows={3}
                label="Why is this a different variant? *"
                maxLength={REASON_MAX_LENGTH}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                error={showErrors && !reason.trim() ? "Enter a reason" : undefined}
            />

            <div className="ui-field">
                <label className="ui-check">
                    <input
                        type="checkbox"
                        checked={confirmed}
                        onChange={(event) => setConfirmed(event.target.checked)}
                    />
                    I checked every variant above. This is a different vehicle.
                </label>
                {showErrors && !confirmed && (
                    <span className="ui-field__error" role="alert">
                        Confirm that this is a different vehicle
                    </span>
                )}
            </div>

            {saveError && (
                <div className="vm-alert vm-alert-error" role="alert">
                    <span>{saveError}</span>
                </div>
            )}
        </Dialog>
    );
}
