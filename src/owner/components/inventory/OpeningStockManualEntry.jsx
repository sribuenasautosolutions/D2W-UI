import { useCallback, useEffect, useRef, useState } from "react";
import { createLocalProduct, getMyLocalProducts } from "../../../services/localProductService";
import { getAllBrands } from "../../../services/brandService";
import { searchProductByPartNumber } from "../../../services/productFitmentService";
import ProductUnitFields from "../../../components/ProductUnitFields";
import TablePagination from "../../../components/ui/TablePagination";
import { stockPriceError } from "../../../utils/mrpLimit";
import { wholeQuantityError } from "../../../utils/wholeQuantity";

const OPENING_GST_PERCENTAGE = 18;

const emptyForm = {
  partNumber: "",
  productName: "",
  brand: "",
  hsnCode: "",
  quantity: "",
  mrp: "",
  purchasePrice: "",
  sellingPrice: "",
};

const DEFAULT_UNIT = { stockUnit: "PCS", packSize: null, contentsUnit: null };

/** The product already saved under this part number, in the order the server uses: this store's, then the catalogue. */
async function findSavedProduct(partNumber, storeId) {
  const part = partNumber.trim().toLowerCase();
  if (!part || !storeId) return null;
  const own = await getMyLocalProducts(storeId).catch(() => []);
  const local = (own || []).find((p) => p.partNumber?.trim().toLowerCase() === part && p.status !== "MERGED");
  return local || (await searchProductByPartNumber(partNumber.trim()).catch(() => null)) || null;
}

const PRICE_FIELDS = ["mrp", "purchasePrice", "sellingPrice"];

// Opening stock prices are entered and saved manually.
const REQUIRED_FIELDS = [
  ["partNumber", "Part Number"], ["productName", "Part Name"], ["brand", "Brand"],
  ["quantity", "Opening Quantity"], ["mrp", "MRP"],
   ["sellingPrice", "Selling Price"],
];

const ALL_FIELDS = [
  ["partNumber", "Part Number"],
  ["productName", "Part Name"],
  ["brand", "Brand"],
  ["hsnCode", "HSN Code"],
  ["quantity", "Opening Quantity"],
  ["mrp", "MRP"],
  ["purchasePrice", "Purchase Price"],
  ["sellingPrice", "Selling Price"],
];

function requestError(error, fallback) {
  const body = error?.response?.data;

  if (body?.fieldErrors) return Object.values(body.fieldErrors).join("; ");
  if (error?.response?.status === 403)
    return body?.message || "You are not authorized to manage opening stock for this store.";
  if (error?.response?.status === 401) return "Your session expired. Please sign in again.";

  return body?.message || (typeof body === "string" ? body : "") || error?.message || fallback;
}

export default function OpeningStockManualEntry({
  storeId,
  validatePrices,
  onSelectApproved,
  onCreated,
  compact = false,
}) {
  const [form, setForm] = useState(emptyForm);
  const [unit, setUnit] = useState(DEFAULT_UNIT);
  const [unitLocked, setUnitLocked] = useState(false); // the part already exists and keeps its own unit
  const [brands, setBrands] = useState([]);
  const [requests, setRequests] = useState([]);
  const [reqPage, setReqPage] = useState(1);
  const [reqPageSize, setReqPageSize] = useState(25);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const submitting = useRef(false);
  const context = useRef(storeId);
  const unitLookup = useRef(0);

  const resetUnit = useCallback(() => {
    unitLookup.current += 1;
    setUnit(DEFAULT_UNIT);
    setUnitLocked(false);
  }, []);

  const showSavedUnit = async () => {
    const request = ++unitLookup.current;
    const saved = await findSavedProduct(form.partNumber, storeId);
    if (request !== unitLookup.current || !saved) return;
    setUnit({ stockUnit: saved.stockUnit || "PCS", packSize: saved.packSize ?? null, contentsUnit: saved.contentsUnit || null });
    setUnitLocked(true);
  };

  useEffect(() => {
    context.current = storeId;
    setForm(emptyForm);
    resetUnit();
    setRequests([]);
    setError("");
    setSuccess("");
  }, [storeId, resetUnit]);

  const refresh = useCallback(async () => {
    if (!storeId) {
      setRequests([]);
      return;
    }
    setLoading(true);
    try {
      const data = await getMyLocalProducts(storeId);
      if (context.current === storeId) setRequests(data || []);
    } catch (err) {
      if (context.current === storeId) {
        setError(requestError(err, "Unable to load approval requests. Please retry."));
      }
    } finally {
      setLoading(false);
    }
  }, [storeId]);

  // Only load approval requests when the full (non-compact) view is active
  useEffect(() => {
    if (!compact) refresh();
  }, [refresh, compact]);

  useEffect(() => {
    getAllBrands()
      .then(setBrands)
      .catch((err) => setError(requestError(err, "Unable to load brands. Please retry.")));
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    if (submitting.current) return;

    setError("");
    setSuccess("");

    const errors = [];

    REQUIRED_FIELDS.forEach(([key, label]) => {
      if (!String(form[key]).trim()) errors.push(`${label} is required`);
    });

    if (!storeId) errors.push("Select a receiving store");

    // HSN is optional, but if entered it must be 4–8 digits
    const hsn = form.hsnCode.trim();
    if (hsn && !/^\d{4,8}$/.test(hsn)) {
      errors.push("HSN Code must contain 4 to 8 digits");
    }

    const quantity = Number(form.quantity);
    const quantityError = String(form.quantity).trim() ? wholeQuantityError(form.quantity, 1) : "";
    if (quantityError) errors.push(quantityError);

    for (const key of PRICE_FIELDS) {
      if (key === "purchasePrice" && !String(form[key]).trim()) continue;
      if (!Number.isFinite(Number(form[key])) || Number(form[key]) <= 0) {
        errors.push(`${key === "mrp" ? "MRP" : key === "purchasePrice" ? "Purchase price" : "Selling price"} must be greater than zero`);
      }
    }
    const enteredPrices = PRICE_FIELDS.filter(key => String(form[key]).trim());
    if (!unitLocked && Boolean(unit.packSize) !== Boolean(unit.contentsUnit)) {
      errors.push("Enter both pack size and contents unit, or leave both empty");
    }
    if (validatePrices) validatePrices({ ...form, enteredPriceFields: enteredPrices }, errors);
    const gst = OPENING_GST_PERCENTAGE;
    const priceError = stockPriceError(form.sellingPrice, gst, form.mrp);
    if (priceError) errors.push(priceError);

    if (errors.length) {
      setError(errors.join("; "));
      return;
    }

    const submittedStore = storeId;
    submitting.current = true;
    setBusy(true);

    try {
      // A saved part keeps its own unit, so only a new part sends one.
      const saved = unitLocked || (await findSavedProduct(form.partNumber, submittedStore));
      const result = await createLocalProduct(
        {
          partNumber: form.partNumber.trim(),
          productName: form.productName.trim(),
          brand: form.brand.trim(),
          hsnCode: hsn || null,
          quantity,
          gstPercentage: gst,
          mrp: Number(form.mrp),
          purchasePrice: String(form.purchasePrice).trim() ? Number(form.purchasePrice) : null,
          sellingPrice: Number(form.sellingPrice),
          ...(saved ? {} : unit),
        },
        submittedStore
      );

      if (result?.success === false) throw new Error(result.message || "Unable to add opening stock.");
      if (result?.success !== true) {
        throw new Error(
          "The server response did not confirm successful inventory creation. Please refresh inventory before retrying."
        );
      }

      if (context.current === submittedStore) {
        const approvalMessage = result.approvalRequestId
          ? ` Approval Request ID: #${result.approvalRequestId}.`
          : "";
        setSuccess(
          `${result.message || "Opening stock processed successfully."} Quantity: ${quantity}.${approvalMessage}`
        );
        setForm(emptyForm);
        resetUnit();
        if (!compact) await refresh();
        onCreated?.(result, { partNumber: form.partNumber.trim() });
      }
    } catch (err) {
      setError(requestError(err, "Submission failed. Check your connection and retry."));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  const selectApproved = async (request) => {
    if (submitting.current || request.approvalStatus !== "APPROVED" || !request.globalProductId) return;

    submitting.current = true;
    setBusy(true);
    setError("");

    try {
      const product = await searchProductByPartNumber(request.partNumber);
      if (!product || Number(product.id) !== Number(request.globalProductId)) {
        throw new Error("Approved product is no longer available. Refresh requests.");
      }
      onSelectApproved?.({
        ...request,
        ...product,
        mrp: request.mrp,
        purchasePrice: request.purchasePrice,
        sellingPrice: request.sellingPrice,
      });
    } catch (err) {
      setError(requestError(err, "Unable to select the approved product."));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };
  return (
    <div className={`opening-manual-panel${compact ? " opening-manual-panel--compact" : ""}`}>
      {!compact && (
        <>
          <h3>Manual Entry — Opening Stock</h3>
          <p>
            Enter the product details, MRP and opening quantity. Other prices fill automatically
            and can be edited before saving.
          </p>
        </>
      )}

      <form onSubmit={submit}>
        <fieldset
          disabled={busy}
          className={`bulk-edit-grid opening-manual-fields${
            compact ? " opening-manual-fields--compact" : ""
          }`}
        >
          {ALL_FIELDS.map(([key, label]) => {
            const isPrice = PRICE_FIELDS.includes(key);
            const isQuantity = key === "quantity";
            const isOptional = key === "hsnCode" || key === "purchasePrice";

            return (
              <label key={key} htmlFor={`opening-manual-${key}`}>
                {label} {!isOptional && <span className="stock-req">*</span>}


                <input
                  id={`opening-manual-${key}`}
                  name={key}
                  required={!isOptional}
                  value={form[key]}
                  type={isPrice || isQuantity ? "number" : "text"}
                  min={isPrice ? "0.01" : isQuantity ? "1" : undefined}
                  step={isPrice ? "0.01" : isQuantity ? "any" : undefined}
                  maxLength={
                    { partNumber: 100, productName: 200, brand: 150, hsnCode: 8 }[key]
                  }
                  list={key === "brand" ? "opening-manual-brands" : undefined}
                  placeholder={isOptional ? "Optional" : undefined}
                  onChange={(event) => {
                    if (key === "partNumber") resetUnit();
                    setForm(current => ({ ...current, [key]: event.target.value }));
                  }}
                  onBlur={key === "partNumber" ? showSavedUnit : undefined}
                />
              </label>
            );
          })}

          <div style={{ gridColumn: "1 / -1" }}>
            <ProductUnitFields value={unit} onChange={setUnit} disabled={unitLocked} />
          </div>

          <datalist id="opening-manual-brands">
            {brands.map((brand) => (
              <option key={brand.id} value={brand.brandName} />
            ))}
          </datalist>
        </fieldset>

        <p>Enter MRP and selling price manually. Purchase price is optional. Prices are saved as entered. GST: 18%.</p>
        <button
          type="submit"
          className="bulk-button bulk-button--primary"
          disabled={busy || !storeId}
        >
          {busy ? "Saving…" : "Save Opening Stock"}
        </button>
      </form>

      {error && <div role="alert" className="bulk-alert bulk-alert--error">{error}</div>}
      {success && <div role="status" className="bulk-alert bulk-alert--success">{success}</div>}

      {!compact && (
        <>
          <div className="bulk-preview-head">
            <h3>Product Approval Requests</h3>
            <button
              type="button"
              className="bulk-button"
              onClick={refresh}
              disabled={loading || busy || !storeId}
            >
              Refresh Requests
            </button>
          </div>

          {loading && <p>Loading approval requests…</p>}

          <div className="bulk-table-wrap">
            <table className="bulk-table opening-manual-table">
              <thead>
                <tr>
                  <th>Request</th>
                  <th>Part Number</th>
                  <th>Part Name</th>
                  <th>Brand</th>
                  <th>Status</th>
                  <th>Review / Opening Stock</th>
                </tr>
              </thead>
              <tbody>
                {requests
                  .slice((Math.min(reqPage, Math.max(1, Math.ceil(requests.length / reqPageSize))) - 1) * reqPageSize,
                         Math.min(reqPage, Math.max(1, Math.ceil(requests.length / reqPageSize))) * reqPageSize)
                  .map((request) => {
                  const status =
                    request.approvalStatus ||
                    (request.status === "MERGED" ? "APPROVED" : request.status);

                  return (
                    <tr key={request.id}>
                      <td>#{request.approvalRequestId || "—"}</td>
                      <td>{request.partNumber}</td>
                      <td>{request.productName}</td>
                      <td>{request.brand}</td>
                      <td>
                        <span
                          className={`bulk-status bulk-status--${
                            status === "APPROVED" ? "valid" : status === "REJECTED" ? "invalid" : "duplicate_in_file"
                          }`}
                        >
                          {status}
                        </span>
                      </td>
                      <td>
                        {request.remarks && <span>{request.remarks}</span>}
                        <button
                          type="button"
                          className="bulk-button"
                          disabled={busy || status !== "APPROVED" || !request.globalProductId}
                          onClick={() => selectApproved(request)}
                        >
                          Add to Opening Stock
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {!requests.length && !loading && (
                  <tr>
                    <td colSpan="6">No approval requests for this store.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <TablePagination
            totalItems={requests.length}
            page={reqPage}
            pageSize={reqPageSize}
            onPageChange={setReqPage}
            onPageSizeChange={setReqPageSize}
            itemLabel="requests"
          />
        </>
      )}
    </div>
  );
}
