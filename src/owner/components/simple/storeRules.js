import { GSTIN_ERROR, isValidGstin } from "../../../utils/gstin";

/** Same rules as com.DTO.StoreRequestDTO, in plain words. */
export function storeProblems(values, place) {
    const errors = {};
    if (!/^[A-Za-z0-9]{15}$/.test(values.gstno.trim())) errors.gstno = "Enter all 15 letters and numbers";
    else if (!isValidGstin(values.gstno)) errors.gstno = GSTIN_ERROR;
    if (!/^\d{6}$/.test(values.pincode.trim())) errors.pincode = "Enter 6 digits";
    else if (place.status === "failed") errors.pincode = "This pincode was not found";
    else if (place.status === "loading") errors.pincode = "Still finding the district, try again";
    if (!values.address.trim()) errors.address = "Enter the address";
    return errors;
}

export const placeHint = (place) =>
    place.status === "ready" ? `${place.district}, ${place.state}` : place.status === "loading" ? "Finding the district…" : "Finds the district and state";
