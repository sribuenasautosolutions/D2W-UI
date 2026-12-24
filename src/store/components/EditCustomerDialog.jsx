import { useState } from "react";
import toast from "react-hot-toast";
import Button from "../../components/ui/Button";
import Dialog from "../../components/ui/Dialog";
import FormField from "../../components/ui/FormField";
import { updateCustomer } from "../../services/customerService";

const TYPES = [["WALK_IN", "Walk-in"], ["RETAIL", "Retail"], ["GARAGE", "Garage"], ["B2B", "Business (B2B)"]];
const FIELDS = ["customerName", "legalName", "mobileNumber", "email", "customerType", "gstRegistrationType", "gstin", "state", "billingAddress", "shippingAddress"];

/** Edits a saved customer. The server replaces the whole record, so every field is sent back. Issued bills keep their own copy. */
export default function EditCustomerDialog({ customer, storeId, onClose, onSaved }) {
    const [form, setForm] = useState(() => Object.fromEntries(FIELDS.map((key) => [key, customer[key] ?? ""])));
    const [errors, setErrors] = useState({});
    const [busy, setBusy] = useState(false);
    const registered = form.gstRegistrationType === "REGISTERED";
    const field = (key) => ({
        value: form[key],
        error: errors[key],
        onChange: (event) => setForm((old) => ({ ...old, [key]: event.target.value })),
    });

    const save = async (event) => {
        event.preventDefault();
        const wrong = {};
        if (!form.customerName.trim()) wrong.customerName = "Enter the customer name.";
        if (!/^\d{10}$/.test(form.mobileNumber.trim())) wrong.mobileNumber = "Enter a 10-digit mobile number.";
        if (registered && !/^[0-9A-Za-z]{15}$/.test(form.gstin.trim())) wrong.gstin = "Enter the 15-character GSTIN.";
        setErrors(wrong);
        if (Object.keys(wrong).length) return;

        const values = Object.fromEntries(FIELDS.map((key) => [key, String(form[key]).trim() || null]));
        setBusy(true);
        try {
            await updateCustomer(customer.id, { ...values, gstin: values.gstin?.toUpperCase() ?? null, storeId: Number(storeId) });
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
                <FormField label="Name" maxLength={150} {...field("customerName")} />
                <FormField label="Mobile number" inputMode="numeric" maxLength={10} {...field("mobileNumber")} />
                <FormField label="Legal name" maxLength={200} {...field("legalName")} />
                <FormField label="Email" type="email" maxLength={254} {...field("email")} />
                <FormField label="Type" as="select" {...field("customerType")}>
                    {TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </FormField>
                <FormField label="GST registration" as="select" {...field("gstRegistrationType")}>
                    <option value="UNREGISTERED">Not registered</option>
                    <option value="REGISTERED">Registered</option>
                </FormField>
                <FormField label="GSTIN" maxLength={15} {...field("gstin")} />
                <FormField label="State" maxLength={100} {...field("state")} />
                <FormField label="Billing address" as="textarea" rows={2} maxLength={500} {...field("billingAddress")} />
                <FormField label="Shipping address" as="textarea" rows={2} maxLength={500} {...field("shippingAddress")} />
                {errors.form && <p className="ui-field__error" role="alert">{errors.form}</p>}
            </form>
        </Dialog>
    );
}
