import UiConfirmDialog from "../../../components/ui/ConfirmDialog";

/** Same props as before; the markup lives in components/ui/ConfirmDialog. */
function ConfirmDialog({ destructive = false, ...props }) {
    return <UiConfirmDialog danger={destructive} {...props} />;
}

export default ConfirmDialog;
