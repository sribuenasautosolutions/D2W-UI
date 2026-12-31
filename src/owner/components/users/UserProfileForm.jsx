import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { validateUserProfileForm } from "./userFormHelpers";

/**
 * Reusable global User profile form (User identity fields only: name, email, phone, password).
 * Used for both user creation and profile editing without coupling to legacy store/role fields.
 */
function UserProfileForm({
    initialValues = {},
    mode = "edit",
    canSubmit = true,
    busy = false,
    serverError = "",
    serverFieldErrors = {},
    submitLabel,
    onSubmit,
    onCancel,
}) {
    const isCreate = mode === "create";
    const [values, setValues] = useState({
        name: initialValues.name || "",
        email: initialValues.email || "",
        phone: initialValues.phone || "",
        password: "",
        active: initialValues.active !== undefined ? Boolean(initialValues.active) : true,
    });
    const [clientErrors, setClientErrors] = useState({});
    const [showPassword, setShowPassword] = useState(false);

    const mergedErrors = { ...clientErrors, ...serverFieldErrors };

    const handleChange = (field, value) => {
        setValues((prev) => ({ ...prev, [field]: value }));
        setClientErrors((prev) => {
            if (!prev[field]) return prev;
            const next = { ...prev };
            delete next[field];
            return next;
        });
    };

    const handleSubmit = (event) => {
        event.preventDefault();
        if (!canSubmit || busy) return;
        const errors = validateUserProfileForm(values, { requirePassword: isCreate });
        if (Object.keys(errors).length > 0) {
            setClientErrors(errors);
            return;
        }
        onSubmit?.(values);
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-3">
            {serverError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">
                    {serverError}
                </div>
            )}

            <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
                <input
                    type="text"
                    value={values.name}
                    disabled={!canSubmit || busy}
                    onChange={(e) => handleChange("name", e.target.value)}
                    placeholder="Enter full name"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none disabled:bg-slate-50"
                />
                {mergedErrors.name && <p className="mt-1 text-xs text-red-600">{mergedErrors.name}</p>}
            </div>

            <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email *</label>
                <input
                    type="email"
                    value={values.email}
                    disabled={!canSubmit || busy}
                    onChange={(e) => handleChange("email", e.target.value)}
                    placeholder="user@company.com"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none disabled:bg-slate-50"
                />
                {mergedErrors.email && <p className="mt-1 text-xs text-red-600">{mergedErrors.email}</p>}
            </div>

            <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Phone (10 digits) *</label>
                <input
                    type="text"
                    value={values.phone}
                    disabled={!canSubmit || busy}
                    onChange={(e) => handleChange("phone", e.target.value.replace(/\D/g, "").slice(0, 10))}
                    placeholder="9876543210"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none disabled:bg-slate-50"
                />
                {mergedErrors.phone && <p className="mt-1 text-xs text-red-600">{mergedErrors.phone}</p>}
            </div>

            {isCreate && (
                <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Password *</label>
                    <div className="relative">
                        <input
                            type={showPassword ? "text" : "password"}
                            value={values.password}
                            disabled={!canSubmit || busy}
                            onChange={(e) => handleChange("password", e.target.value)}
                            placeholder="Min 8 chars, upper, lower, number, symbol"
                            autoComplete="new-password"
                            className="w-full rounded-xl border border-slate-200 px-3 py-2 pr-9 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none disabled:bg-slate-50"
                        />
                        <button
                            type="button"
                            onClick={() => setShowPassword((v) => !v)}
                            aria-label={showPassword ? "Hide password" : "Show password"}
                            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-slate-600"
                        >
                            {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                    </div>
                    {mergedErrors.password && (
                        <p className="mt-1 text-xs text-red-600">{mergedErrors.password}</p>
                    )}
                </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
                {onCancel && (
                    <button
                        type="button"
                        onClick={onCancel}
                        disabled={busy}
                        className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                        Cancel
                    </button>
                )}
                {canSubmit && (
                    <button
                        type="submit"
                        disabled={busy}
                        className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                        {busy ? "Saving…" : submitLabel || (isCreate ? "Create User" : "Save Profile")}
                    </button>
                )}
            </div>
        </form>
    );
}

export default UserProfileForm;
