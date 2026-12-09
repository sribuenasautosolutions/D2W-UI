const NAME_PATTERN = /^[\p{L} .'-]+$/u;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[0-9]{10}$/;
const PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,72}$/;

/**
 * Validates user profile fields against com.DTO.UserRequestDTO / UserUpdateRequestDTO.
 */
export function validateUserProfileForm(values, { requirePassword = false } = {}) {
    const errors = {};
    const name = (values.name || "").trim();
    const email = (values.email || "").trim();
    const phone = (values.phone || "").trim();
    const password = values.password || "";

    if (!name) {
        errors.name = "Name is required";
    } else if (name.length < 2 || name.length > 80) {
        errors.name = "Name must be between 2 and 80 characters";
    } else if (!NAME_PATTERN.test(name)) {
        errors.name = "Name must not contain numbers or invalid characters";
    }

    if (!email) {
        errors.email = "Email is required";
    } else if (email.length > 150 || !EMAIL_PATTERN.test(email)) {
        errors.email = "Enter a valid email address";
    }

    if (!phone) {
        errors.phone = "Phone is required";
    } else if (!PHONE_PATTERN.test(phone)) {
        errors.phone = "Phone must contain exactly 10 digits";
    }

    if (requirePassword && !password) {
        errors.password = "Password is required";
    } else if (password && !PASSWORD_PATTERN.test(password)) {
        errors.password = "Password must be 8–72 chars with uppercase, lowercase, number, and symbol";
    }

    return errors;
}

export function buildUserCreatePayload(values, { roleId = null, storeId = null } = {}) {
    return {
        name: (values.name || "").trim(),
        email: (values.email || "").trim(),
        phone: (values.phone || "").trim(),
        password: values.password || "",
        roleId: roleId != null && roleId !== "" ? Number(roleId) : null,
        storeId: storeId != null && storeId !== "" ? Number(storeId) : null,
    };
}

export function buildUserProfileUpdatePayload(values) {
    return {
        name: (values.name || "").trim(),
        email: (values.email || "").trim(),
        phone: (values.phone || "").trim(),
    };
}

export function buildUserUpdatePayload(values, { roleId = null, storeId = null, active = undefined } = {}) {
    const payload = {
        name: (values.name || "").trim(),
        email: (values.email || "").trim(),
        phone: (values.phone || "").trim(),
        newPassword: values.password ? values.password : "",
        roleId: roleId != null && roleId !== "" ? Number(roleId) : null,
        storeId: storeId != null && storeId !== "" ? Number(storeId) : null,
    };
    if (active !== undefined) {
        payload.active = Boolean(active);
    }
    return payload;
}
