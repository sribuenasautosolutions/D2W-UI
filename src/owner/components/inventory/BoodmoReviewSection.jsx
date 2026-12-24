import { formatDateTime } from "../../../utils/formatDate";
import { useCallback, useEffect, useRef, useState } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import Button from "../../../components/ui/Button";
import Dialog from "../../../components/ui/Dialog";
import FormField from "../../../components/ui/FormField";
import { EmptyState, ErrorState, LoadingState } from "../../../components/ui/StateViews";
import {
  getReviewItems,
  getStoreReviewItems,
  rejectReviewItem,
  reviewErrorMessage,
} from "../../../services/boodmoReviewService";
import BoodmoBulkApproveDialog from "./BoodmoBulkApproveDialog";
import BoodmoApproveDialog, { Field, Value } from "./BoodmoApproveDialog";

const REASON_MAX_LENGTH = 1000;

const STATUS_BADGES = {
  PENDING_REVIEW: { label: "Pending review", className: "ui-badge ui-badge--warning" },
  APPROVED: { label: "Approved", className: "ui-badge ui-badge--success" },
  REJECTED: { label: "Rejected", className: "ui-badge ui-badge--neutral" },
};

const ORDER = { PENDING_REVIEW: 0, APPROVED: 1, REJECTED: 2 };

const STATUS_FILTERS = [
  ["PENDING_REVIEW", "Pending review"],
  ["APPROVED", "Approved"],
  ["REJECTED", "Rejected"],
  ["ALL", "All"],
];
const STORE_PAGE_SIZE = 25;

const month = (m, y) => (y ? `${m ? String(m).padStart(2, "0") + "." : ""}${y}` : "");

/** The start and end that the parser read, or "" when it read none. */
function period(suggestion) {
  if (!suggestion?.startYear && !suggestion?.endYear) return "";
  const start = month(suggestion.startMonth, suggestion.startYear) || "?";
  const end = month(suggestion.endMonth, suggestion.endYear) || "now";
  return `${start} – ${end}`;
}

const when = (value) => formatDateTime(value, "");

/**
 * The Boodmo rows of the product's latest completed fetch that need a person. Loads whenever the product or reloadKey
 * changes and reports the pending count, also while hidden, so the switch above can show it.
 *
 * Without productItemId it shows the whole store instead: the latest completed fetch of every product in the store's
 * active inventory, with product and status filters, and reports the store's pending count.
 */
export default function BoodmoReviewSection({ storeId, productItemId, reloadKey, hidden, pendingOnly = false, onCountChange, onFitmentsChanged }) {
  const storeWide = !productItemId;
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(null); // { tone: "success" | "error", text }
  const [approving, setApproving] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const [bulkItems, setBulkItems] = useState(null); // the pending rows offered to the bulk approval
  const [statusFilter, setStatusFilter] = useState("PENDING_REVIEW");
  const [productFilter, setProductFilter] = useState("");
  const [page, setPage] = useState(0);
  const request = useRef(0);
  const onCountRef = useRef(onCountChange);
  useEffect(() => { onCountRef.current = onCountChange; }, [onCountChange]);

  const load = useCallback(async () => {
    if (!storeId) return;
    const token = ++request.current;
    setLoading(true);
    setError("");
    try {
      const result = storeWide
        ? await getStoreReviewItems(storeId, {
          status: statusFilter,
          productItemId: productFilter || undefined,
          page,
          size: STORE_PAGE_SIZE,
        })
        : await getReviewItems(storeId, productItemId, pendingOnly ? "PENDING_REVIEW" : "ALL");
      if (token !== request.current) return;
      setData(result);
      onCountRef.current?.(result?.pendingCount ?? 0);
    } catch (e) {
      if (token !== request.current) return;
      setError(reviewErrorMessage(e, "Unable to load the review items."));
      onCountRef.current?.(null);
    } finally {
      if (token === request.current) setLoading(false);
    }
  }, [storeId, productItemId, storeWide, pendingOnly, statusFilter, productFilter, page]);

  // The parent mounts a new section for another product, so a reload keeps what is shown, including the last notice.
  useEffect(() => {
    load();
  }, [load, reloadKey]);

  const approved = (item) => {
    setApproving(null);
    setNotice({
      tone: "success",
      text: item?.fitmentResult === "EXISTING"
        ? `Row ${item.rowNo} approved. The product already had this fitment, so nothing was added.`
        : `Row ${item?.rowNo} approved. The fitment was added.`,
    });
    // The fitment list and this list are loaded again.
    if (onFitmentsChanged) onFitmentsChanged();
    if (storeWide || !onFitmentsChanged) load();
  };

  const bulkApproved = (count) => {
    setBulkItems(null);
    if (count > 0) setNotice({ tone: "success", text: `${count} row${count === 1 ? "" : "s"} approved.` });
    if (onFitmentsChanged) onFitmentsChanged();
    if (storeWide || !onFitmentsChanged) load();
  };

  const rejected = (item) => {
    setRejecting(null);
    setNotice({ tone: "success", text: `Row ${item?.rowNo} rejected. No fitment was changed.` });
    load();
  };

  if (hidden) return null;

  // The store list comes sorted by product and row from the backend; one product's list is sorted here, pending first.
  const items = storeWide
    ? data?.items || []
    : [...(data?.items || [])].sort((a, b) => (ORDER[a.status] ?? 9) - (ORDER[b.status] ?? 9) || a.rowNo - b.rowNo);
  const pendingItems = items.filter((item) => item.status === "PENDING_REVIEW");
  const filter = (setter) => (event) => { setter(event.target.value); setPage(0); setNotice(null); };

  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-xs text-slate-500">
        Rows of the latest compatibility fetch{storeWide ? " of each product in this store" : ""} that could not be matched
        automatically. Approve a row by choosing the D2W vehicle it describes, or reject it. Nothing is saved until you
        approve.
      </p>

      {storeWide && (
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[16rem]">
            <FormField label="Product" as="select" value={productFilter} onChange={filter(setProductFilter)}>
              <option value="">All products ({data?.pendingCount ?? "…"} pending)</option>
              {(data?.products || []).map((product) => (
                <option key={product.productItemId} value={product.productItemId}>
                  {product.partNumber || "No part number"} · {product.itemName || "Unnamed"} ({product.pendingCount} pending)
                </option>
              ))}
            </FormField>
          </div>
          <div className="min-w-[12rem]">
            <FormField label="Status" as="select" value={statusFilter} onChange={filter(setStatusFilter)}>
              {STATUS_FILTERS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </FormField>
          </div>
        </div>
      )}

      {notice && (
        <div
          className={`flex items-start gap-2 rounded-lg border px-4 py-3 text-sm ${notice.tone === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700"}`}
          role="status"
        >
          {notice.tone === "success" ? <CircleCheck size={17} className="mt-0.5 shrink-0" /> : <CircleAlert size={17} className="mt-0.5 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      {loading && !data && <LoadingState message="Loading review items…" />}
      {error && <ErrorState message={error} onRetry={load} />}
      {!error && data && items.length === 0 && (
        <EmptyState
          title="Nothing to review"
          message={storeWide
            ? statusFilter === "PENDING_REVIEW" ? "No row of the store's latest fetches is waiting for a decision." : "No row matches these filters."
            : !data.runId ? "This product has no completed compatibility fetch yet."
              : pendingOnly ? "No row of the latest fetch is waiting for a decision." : "Every row of the latest fetch was matched automatically."}
        />
      )}

      {!error && pendingItems.length > 1 && (
        <div>
          <Button variant="secondary" small disabled={loading} onClick={() => { setNotice(null); setBulkItems(pendingItems); }}>
            Approve several…
          </Button>
        </div>
      )}

      {items.map((item) => (
        <ReviewCard
          key={item.id}
          item={item}
          showProduct={storeWide}
          onApprove={() => { setNotice(null); setApproving(item); }}
          onReject={() => { setNotice(null); setRejecting(item); }}
        />
      ))}

      {storeWide && data && data.totalPages > 1 && (
        <div className="flex items-center justify-between gap-3 text-sm text-slate-600">
          <span>
            Page {data.page + 1} of {data.totalPages} · {data.totalItems} rows
          </span>
          <div className="flex gap-2">
            <Button variant="secondary" small disabled={loading || data.page === 0} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <Button variant="secondary" small disabled={loading || data.page + 1 >= data.totalPages} onClick={() => setPage((p) => p + 1)}>
              Next
            </Button>
          </div>
        </div>
      )}

      {approving && (
        <BoodmoApproveDialog
          storeId={storeId}
          item={approving}
          onClose={() => setApproving(null)}
          onApproved={approved}
          onStale={load}
        />
      )}
      {bulkItems && (
        <BoodmoBulkApproveDialog
          storeId={storeId}
          items={bulkItems}
          onClose={() => setBulkItems(null)}
          onDone={bulkApproved}
        />
      )}
      {rejecting && (
        <RejectDialog
          storeId={storeId}
          item={rejecting}
          onClose={() => setRejecting(null)}
          onRejected={rejected}
          onStale={load}
        />
      )}
    </div>
  );
}

function ReviewCard({ item, showProduct, onApprove, onReject }) {
  const source = item.source || {};
  const parsed = item.suggestion || {};
  const badge = STATUS_BADGES[item.status] || { label: item.status, className: "ui-badge" };
  const pending = item.status === "PENDING_REVIEW";
  const variant = [parsed.variantName, parsed.variantType].filter(Boolean).join(" · ");
  const generation = parsed.generationName ? `${parsed.generationName}${parsed.facelift ? " (facelift)" : ""}` : "";

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4" aria-label={`Boodmo row ${item.rowNo}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          {showProduct && (
            <div className="mb-1 break-words text-sm text-slate-700">
              <span className="font-mono font-semibold text-slate-900">{item.partNumber || "No part number"}</span>
              {" · "}
              {item.itemName || "Unnamed product"}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Row {item.rowNo}</span>
            <span className={badge.className}>{badge.label}</span>
            {item.outcome === "ERROR" && <span className="ui-badge">Could not be created</span>}
          </div>
          <div className="mt-1 break-words font-mono text-sm font-semibold text-slate-900">
            <Value>{source.model}</Value>
          </div>
        </div>
        {pending && (
          <div className="flex shrink-0 gap-2">
            <Button variant="secondary" small onClick={onReject}>Reject…</Button>
            <Button small onClick={onApprove}>Approve…</Button>
          </div>
        )}
      </div>

      <div className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-400">From Boodmo, as received</div>
      <div className="mt-1 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Field label="Make"><Value>{source.maker}</Value></Field>
        <Field label="Years"><Value>{source.year}</Value></Field>
        <Field label="Engine"><Value>{source.engine}</Value></Field>
        <Field label="Engine code"><Value>{source.engine_code}</Value></Field>
        <Field label="Fuel"><Value>{source.fuel}</Value></Field>
        <Field label="Horsepower"><Value>{source.power_hp}</Value></Field>
      </div>

      <div className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-400">Read from the title (not saved)</div>
      <div className="mt-1 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Field label="Model"><Value>{parsed.model}</Value></Field>
        <Field label="Generation"><Value>{generation}</Value></Field>
        <Field label="Variant name and type"><Value>{variant}</Value></Field>
        <Field label="Transmission"><Value>{parsed.transmission}</Value></Field>
        <Field label="Engine capacity"><Value>{parsed.engineCapacity}</Value></Field>
        <Field label="Month and year range"><Value>{period(parsed)}</Value></Field>
      </div>

      <div className="mt-3">
        <div className="text-xs font-semibold text-slate-500">Why it was not matched automatically</div>
        {(item.reasons || []).length > 0 ? (
          <ul className="m-0 mt-1 list-disc pl-5 text-sm text-slate-800">
            {item.reasons.map((reason, index) => <li key={index}>{reason}</li>)}
          </ul>
        ) : (
          <div className="text-sm"><Value /></div>
        )}
      </div>

      {item.status === "APPROVED" && (
        <p className="m-0 mt-3 text-sm text-emerald-800">
          Approved by {item.decidedBy || "a user"} on {when(item.decidedAt)}. Linked to variant {item.variantId}
          {item.fitmentResult === "EXISTING" ? " (the product already had this fitment)." : " (fitment added)."}
        </p>
      )}
      {item.status === "REJECTED" && (
        <p className="m-0 mt-3 text-sm text-slate-600">
          Rejected by {item.decidedBy || "a user"} on {when(item.decidedAt)}: {item.rejectReason}
        </p>
      )}
    </section>
  );
}

function RejectDialog({ storeId, item, onClose, onRejected, onStale }) {
  const [reason, setReason] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [stale, setStale] = useState(false);

  const reject = async () => {
    setShowErrors(true);
    if (saving || stale || !reason.trim()) return;
    setSaving(true);
    setSaveError("");
    try {
      onRejected(await rejectReviewItem(storeId, item.id, reason.trim(), item.version));
    } catch (e) {
      const status = e?.response?.status;
      setSaveError(reviewErrorMessage(e, "Unable to reject this row."));
      if (status === 409 || status === 404) {
        setStale(true);
        onStale?.();
      }
      setSaving(false);
    }
  };

  return (
    <Dialog
      title={`Reject Boodmo row ${item.rowNo}`}
      onClose={() => !saving && onClose()}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="danger" onClick={reject} loading={saving} loadingText="Rejecting…" disabled={stale}>
            Reject row
          </Button>
        </>
      }
    >
      <div className="break-words font-mono text-sm font-semibold"><Value>{item.source?.model}</Value></div>
      <div>No fitment is added. A later fetch will not ask about this row again.</div>
      <FormField
        as="textarea"
        rows={3}
        label="Reason *"
        maxLength={REASON_MAX_LENGTH}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        error={showErrors && !reason.trim() ? "Enter a reason" : undefined}
      />
      {saveError && <div className="text-sm text-red-700" role="alert">{saveError}</div>}
    </Dialog>
  );
}
