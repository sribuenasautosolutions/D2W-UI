import { useState } from "react";
import toast from "react-hot-toast";
import Button from "../../components/ui/Button";
import Dialog from "../../components/ui/Dialog";
import FormField from "../../components/ui/FormField";
import useGstLookup from "../../components/useGstLookup";
import { updateCustomer } from "../../services/customerService";
import { customerFormErrors, customerPayload, customerToForm, isRegistered } from "../../utils/customerForm";
import { STATE_NAMES } from "../../utils/gstin";

const TYPES = [["WALK_IN", "Walk-in"], ["RETAIL", "Retail"], ["GARAGE", "Garage"], ["B2B", "Business (B2B)"]];

/** Edits a saved customer. The server replaces the whole record, so every field is sent back. Issued bills keep their own copy. */
export default function EditCustomerDialog({ customer, storeId, onClose, onSaved }) {
    const [form, setForm] = useState(() => ({ ...customerToForm(customer), customerType: customer.customerType ?? "WALK_IN" }));
    const [errors, setErrors] = useState({});
    const [busy, setBusy] = useState(false);
    const { lookup, verifyGst, changeField, cancelLookup } = useGstLookup(form, setForm, { storeId, purpose: "CUSTOMER_UPDATE" });
    const registered = isRegistered(form);
    const field = (key) => ({
        value: form[key],
        error: errors[key],
        onChange: (event) => changeField(key, event.target.value),
    });

    const save = async (event) => {
        event.preventDefault();
        const wrong = customerFormErrors(form, customer);
        setErrors(wrong);
        if (Object.keys(wrong).length) return;

        cancelLookup();
        setBusy(true);
        try {
            await updateCustomer(customer.id, { ...customerPayload(form, customer), customerType: form.customerType, storeId: Number(storeId) });
            toast.success("Customer updated");
            onSaved();
        } catch (failure) {
            const data = failure.response?.data;
            setErrors({ ...(data?.fieldErrors || {}), form: data?.message || "Unable to save the customer. Please try again." });
            setBusy(false);
        }
    };

    return (
        <Dialog
            title="Edit customer"
            onClose={busy ? undefined : onClose}
            footer={
                <>
                    <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
                    <Button type="submit" form="edit-customer-form" loading={busy}>Save</Button>
                </>
            }
        >
            <form id="edit-customer-form" className="customers-page__form" onSubmit={save} noValidate>
                <FormField label="Customer name *" maxLength={150} {...field("customerName")} />
                <FormField label="Mobile number *" inputMode="numeric" maxLength={10} {...field("mobileNumber")} />
                <FormField label="Type" as="select" {...field("customerType")}>
                    {TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </FormField>
                <FormField label="GST registration type *" as="select" {...field("gstRegistrationType")}>
                    <option value="UNREGISTERED">Unregistered</option>
                    <option value="REGISTERED">Registered</option>
                </FormField>
                {registered && (
                    <>
                        <FormField
                            label="GSTIN *"
                            maxLength={15}
                            autoComplete="off"
                            {...field("gstin")}
                            onChange={(event) => changeField("gstin", event.target.value.toUpperCase().replace(/[^0-9A-Z]/g, ""))}
                        />
                        <div className="customers-page__lookup">
                            <Button variant="secondary" onClick={verifyGst} loading={lookup.busy} loadingText="Verifying..." disabled={form.gstin.length !== 15 || busy}>
                                Verify GST
                            </Button>
                            {lookup.message && <span className={lookup.failed ? "ui-field__error" : undefined} role="status">{lookup.message}</span>}
                        </div>
                        <FormField label="Legal name *" maxLength={200} {...field("legalName")} />
                        <FormField label="Trade name (optional)" maxLength={200} {...field("tradeName")} />
                    </>
                )}
                <FormField label="State (optional)" maxLength={100} list="edit-customer-states" {...field("state")} />
                <datalist id="edit-customer-states">
                    {STATE_NAMES.map((name) => <option key={name} value={name} />)}
                </datalist>
                <FormField label="Email (optional)" type="email" maxLength={150} {...field("email")} />
                <FormField label="Billing address (optional)" as="textarea" rows={2} maxLength={500} {...field("billingAddress")} />
                <label className="customers-page__check">
                    <input type="checkbox" checked={form.differentShipping} onChange={(event) => changeField("differentShipping", event.target.checked)} />
                    Ship to a different address
                </label>
                {form.differentShipping && (
                    <FormField label="Shipping address (optional)" as="textarea" rows={2} maxLength={500} {...field("shippingAddress")} />
                )}
                {errors.form && <p className="ui-field__error" role="alert">{errors.form}</p>}
            </form>
        </Dialog>
    );
}
