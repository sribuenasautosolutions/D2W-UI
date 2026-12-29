import { useEffect, useState } from "react";
import {
    fetchMissingEnrichment,
    fetchSingleEnrichment,
    getEnrichmentFailures,
    getEnrichmentStatus,
    getPendingApprovalRequests,
    pauseEnrichment,
    resumeEnrichment,
    retryEnrichmentFitments,
} from "../../../services/localProductService";
import Dialog from "../../../components/ui/Dialog";
import "./styles/vehicle-management.css";
import "./styles/product-approval.css";
import { Inbox, CheckCircle2, Clock, AlertCircle } from "lucide-react";
import Button from "../../../components/ui/Button";
import FilterBar from "../../../components/ui/FilterBar";
import { ALL, NO_FILTERS, KINDS, canFetch, matchesFilters, newestFirst, valuesOf } from "./approvalFilters";
import BulkApproveDialog from "./BulkApproveDialog";
import AutoMergeDialog from "./AutoMergeDialog";
import BulkApproveReadyDialog from "./BulkApproveReadyDialog";
import RejectProductsDialog from "./RejectProductsDialog";


const PA_PAGE_SIZE = 25;
function PendingApprovalSection({
    selectedApproval,
    setSelectedApproval,
    refreshSignal,
    query = "",
    onProcessed,
    onToast,
}) {
    const [pendingProducts, setPendingProducts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [pageNumber, setPageNumber] = useState(1);
    const [filters, setFilters] = useState(NO_FILTERS);
    const [fetchFilter, setFetchFilter] = useState(ALL);
    const [selectedIds, setSelectedIds] = useState(() => new Set());
    const [rejecting, setRejecting] = useState(null);
    const [bulkApproving, setBulkApproving] = useState(null);
    const [autoMerging, setAutoMerging] = useState(false);
    const [bulkApproveReadyOpen, setBulkApproveReadyOpen] = useState(false);
    const [enrichmentStatus, setEnrichmentStatus] = useState(null);
    const [fetchingAll, setFetchingAll] = useState(false);
    const [fetchingId, setFetchingId] = useState(null);
    const [fetchingSelected, setFetchingSelected] = useState(false);
    const [togglingPause, setTogglingPause] = useState(false);
    const [failureRows, setFailureRows] = useState(null);
    const [loadingFailures, setLoadingFailures] = useState(false);
    const [showQueuedModal, setShowQueuedModal] = useState(false);

    useEffect(() => {
    setPageNumber(1);
}, [query, refreshSignal]);
    useEffect(() => {
        loadPendingProducts();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [refreshSignal]);

    /** quiet: keeps the table on screen while the list is loaded again. */
    const loadPendingProducts = async ({ quiet = false } = {}) => {
        try {
            if (!quiet) setLoading(true);
            const response = await getPendingApprovalRequests();
            setPendingProducts(newestFirst(response));
        } catch (error) {
            console.error("Error loading pending products:", error);
        } finally {
            if (!quiet) setLoading(false);
        }
    };

    const loadEnrichmentStatus = async () => {
        try {
            const status = await getEnrichmentStatus();
            setEnrichmentStatus(status);
        } catch {
            // Keep UI quiet if enrichment endpoint isn't available yet.
        }
    };

    useEffect(() => {
        loadEnrichmentStatus();
    }, [refreshSignal]);

    // The list holds each product's fetch status, so load it again whenever a fetch moves on.
    const fetchProgress = enrichmentStatus
        ? [enrichmentStatus.queued, enrichmentStatus.running, enrichmentStatus.fetched, enrichmentStatus.notFound, enrichmentStatus.failed].join("|")
        : "";
    useEffect(() => {
        if (fetchProgress) loadPendingProducts({ quiet: true });
    }, [fetchProgress]);

    // Poll only while jobs are actively queued/running. A pause stops new jobs, but a running one still finishes.
    const activeEnrichment =
        enrichmentStatus && (enrichmentStatus.running > 0 || (enrichmentStatus.queued > 0 && !enrichmentStatus.paused));
    useEffect(() => {
        if (!activeEnrichment) return undefined;
        const timer = setInterval(loadEnrichmentStatus, 7000);
        return () => clearInterval(timer);
    }, [activeEnrichment]);

    const handleFetchAllMissing = async () => {
        if (fetchingAll) return;
        setFetchingAll(true);
        try {
            const res = await fetchMissingEnrichment(undefined, 200);
            await loadEnrichmentStatus();
            onToast?.(
                `Catalog fetch queued: ${res.queued} new, ${res.alreadyCached} cached, ${res.skippedActive} already active.`,
                "success"
            );
        } catch (error) {
            console.error("Failed to queue catalog fetch", error);
            onToast?.(
                error?.response?.data?.message || "Failed to queue catalog fetch. Check V54 migration and backend logs.",
                "error"
            );
        } finally {
            setFetchingAll(false);
        }
    };

    const handleFetchSingle = async (product) => {
        if (fetchingId != null) return;
        setFetchingId(product.approvalRequestId);
        try {
            const res = await fetchSingleEnrichment(product.approvalRequestId);
            await loadEnrichmentStatus();
            onToast?.(`Fetch queued for ${product.partNumber} (${res.status}).`, "success");
        } catch (error) {
            console.error("Failed to queue single fetch", error);
            onToast?.(
                error?.response?.data?.message || `Failed to queue fetch for ${product.partNumber}.`,
                "error"
            );
        } finally {
            setFetchingId(null);
        }
    };

    /** Queues only the ticked parts, one after the other. One that fails does not stop the rest. */
    const handleFetchSelected = async (products) => {
        if (fetchingSelected || products.length === 0) return;
        setFetchingSelected(true);
        const failed = [];
        for (const product of products) {
            try {
                await fetchSingleEnrichment(product.approvalRequestId);
            } catch (error) {
                console.error(`Failed to queue fetch for ${product.partNumber}`, error);
                failed.push(product);
            }
        }
        await loadEnrichmentStatus();
        // Those that could not be queued stay ticked, to try again.
        setSelectedIds(new Set(failed.map((product) => product.approvalRequestId)));
        setFetchingSelected(false);
        const queued = products.length - failed.length;
        onToast?.(
            failed.length > 0
                ? `${queued} queued, ${failed.length} could not be queued.`
                : `Fetch queued for ${queued} selected part${queued === 1 ? "" : "s"}.`,
            failed.length > 0 ? "error" : "success"
        );
    };

    const handleTogglePause = async () => {
        if (togglingPause || !enrichmentStatus) return;
        setTogglingPause(true);
        try {
            if (enrichmentStatus.paused) await resumeEnrichment();
            else await pauseEnrichment();
            await loadEnrichmentStatus();
        } catch (error) {
            console.error("Failed to toggle enrichment pause", error);
        } finally {
            setTogglingPause(false);
        }
    };

    const handleRetryFitments = async () => {
        try {
            const res = await retryEnrichmentFitments(50);
            await loadEnrichmentStatus();
            onProcessed?.(`Fitment retry: ${res.imported} imported, ${res.failed} failed.`);
        } catch (error) {
            console.error("Failed to retry fitments", error);
        }
    };

    const handleViewFailures = async () => {
        if (loadingFailures) return;
        setLoadingFailures(true);
        try {
            const rows = await getEnrichmentFailures(50);
            setFailureRows(rows || []);
        } catch (error) {
            console.error("Failed to load enrichment failures", error);
            onToast?.(error?.response?.data?.message || "Could not load failure details.", "error");
        } finally {
            setLoadingFailures(false);
        }
    };

    /* Filter using the parent's navbar search + fetch status filter */
    const matchesFetchFilter = (product) => {
        if (fetchFilter === ALL) return true;
        const st = product.fetchStatus || "NOT_FETCHED";
        if (fetchFilter === "ACTIVE") return st === "QUEUED" || st === "RUNNING";
        return st === fetchFilter;
    };
    const filteredProducts = pendingProducts.filter((product) => {
        if (!matchesFilters(product, filters)) return false;
        if (!matchesFetchFilter(product)) return false;
        const q = String(query || "").trim().toLowerCase();
        if (!q) return true;
        return (
            (product.productName || "").toLowerCase().includes(q) ||
            (product.partNumber || "").toLowerCase().includes(q) ||
            (product.brand || "").toLowerCase().includes(q)
        );
    });
    const setFilter = (key) => (value) => {
        setFilters((old) => ({ ...old, [key]: value }));
        setPageNumber(1);
    };
    const choices = (key, all) => [{ value: ALL, label: all }, ...valuesOf(pendingProducts, key)];
    const filtering = Object.values(filters).some((value) => value !== ALL) || fetchFilter !== ALL;
    const totalPages = Math.max(1, Math.ceil(filteredProducts.length / PA_PAGE_SIZE));
const currentPage = Math.min(pageNumber, totalPages);
const pagedProducts = filteredProducts.slice(
    (currentPage - 1) * PA_PAGE_SIZE,
    currentPage * PA_PAGE_SIZE
);
    // Only ticked rows that are on screen count, so nothing hidden is approved or rejected.
    const selectedProducts = pagedProducts.filter((product) => selectedIds.has(product.approvalRequestId));
    const fetchableSelected = selectedProducts.filter(canFetch);
    const allOnPageSelected = pagedProducts.length > 0 && selectedProducts.length === pagedProducts.length;
    const toggleOne = (id) => setSelectedIds((before) => {
        const next = new Set(before);
        if (!next.delete(id)) next.add(id);
        return next;
    });
    const toggleAll = () => setSelectedIds(
        allOnPageSelected ? new Set() : new Set(pagedProducts.map((product) => product.approvalRequestId))
    );
    const finish = (count, verb) => {
        setRejecting(null);
        setBulkApproving(null);
        setSelectedIds(new Set());
        onProcessed?.(`${count} product${count === 1 ? "" : "s"} ${verb}.`);
    };
    const matchedInCatalogueCount = pendingProducts.filter((product) => product.inCatalogue === true).length;
    const finishAutoMerge = (summary) => {
        setAutoMerging(false);
        setSelectedIds(new Set());
        const merged = summary?.mergedCount ?? 0;
        const failed = summary?.failedCount ?? 0;
        const unmatched = summary?.skippedNoMatch ?? 0;
        const msg = failed > 0
            ? `Auto-merge complete: ${merged} merged, ${unmatched} unmatched, ${failed} failed.`
            : `Auto-merge complete: ${merged} merged, ${unmatched} unmatched left pending.`;
        onProcessed?.(msg);
    };
    const finishBulkApproveReady = (summary) => {
        setBulkApproveReadyOpen(false);
        setSelectedIds(new Set());
        const approved = summary?.approvedCount ?? 0;
        const skipped = summary?.skippedNotReady ?? 0;
        const failed = summary?.failedCount ?? 0;
        onProcessed?.(
            failed > 0
                ? `Bulk approve complete: ${approved} approved, ${skipped} skipped, ${failed} failed.`
                : `Bulk approve complete: ${approved} approved, ${skipped} skipped.`
        );
    };

    const statusTone = (status) => {
        const normalized = (status || "").toLowerCase();
        if (normalized.includes("approve")) return "green";
        if (normalized.includes("reject"))  return "red";
        if (normalized.includes("pending")) return "amber";
        return "gray";
    };

    const fetchedCount = pendingProducts.filter((p) => p.fetchStatus === "FETCHED").length;
    const activeCount = pendingProducts.filter((p) => p.fetchStatus === "QUEUED" || p.fetchStatus === "RUNNING").length;
    const failedCount = pendingProducts.filter((p) => p.fetchStatus === "FAILED").length;
    const fetchTotal = enrichmentStatus
        ? enrichmentStatus.fetched + enrichmentStatus.queued + enrichmentStatus.running + enrichmentStatus.notFound + enrichmentStatus.failed
        : 0;
    const fetchPercent = fetchTotal > 0 ? Math.min(100, Math.round((enrichmentStatus.fetched / fetchTotal) * 100)) : 0;
    const clickKpi = (target) => {
        setFetchFilter((current) => (current === target ? ALL : target));
        setPageNumber(1);
    };

    return (
        <div className="pa-pending">
            {/* Compact clickable KPI row */}
            <div className="pa-kpi-row">
                <button
                    type="button"
                    className={`pa-kpi-mini pa-kpi-mini--blue${fetchFilter === ALL ? " is-active" : ""}`}
                    onClick={() => { setFetchFilter(ALL); setPageNumber(1); }}
                >
                    <span className="pa-kpi-mini__icon" aria-hidden="true"><Inbox size={15} /></span>
                    <span className="pa-kpi-mini__body">
                        <span className="pa-kpi-mini__label">Total Pending</span>
                        <strong className="pa-kpi-mini__value">{pendingProducts.length}</strong>
                    </span>
                </button>
                <button
                    type="button"
                    className={`pa-kpi-mini pa-kpi-mini--green${fetchFilter === "FETCHED" ? " is-active" : ""}`}
                    onClick={() => clickKpi("FETCHED")}
                >
                    <span className="pa-kpi-mini__icon" aria-hidden="true"><CheckCircle2 size={15} /></span>
                    <span className="pa-kpi-mini__body">
                        <span className="pa-kpi-mini__label">Fetched &amp; Ready</span>
                        <strong className="pa-kpi-mini__value">{fetchedCount}</strong>
                    </span>
                </button>
                <button
                    type="button"
                    className={`pa-kpi-mini pa-kpi-mini--amber${fetchFilter === "ACTIVE" ? " is-active" : ""}`}
                    onClick={() => clickKpi("ACTIVE")}
                >
                    <span className="pa-kpi-mini__icon" aria-hidden="true"><Clock size={15} /></span>
                    <span className="pa-kpi-mini__body">
                        <span className="pa-kpi-mini__label">Queued / Running</span>
                        <strong className="pa-kpi-mini__value">{activeCount}</strong>
                    </span>
                </button>
                <button
                    type="button"
                    className={`pa-kpi-mini pa-kpi-mini--red${fetchFilter === "FAILED" ? " is-active" : ""}`}
                    onClick={() => clickKpi("FAILED")}
                >
                    <span className="pa-kpi-mini__icon" aria-hidden="true"><AlertCircle size={15} /></span>
                    <span className="pa-kpi-mini__body">
                        <span className="pa-kpi-mini__label">Failed</span>
                        <strong className="pa-kpi-mini__value">{failedCount}</strong>
                    </span>
                </button>
            </div>

            {!loading && pendingProducts.length > 0 && (
                <FilterBar
                    filters={[
                        { key: "brand", label: "Brand", value: filters.brand, onChange: setFilter("brand"), options: choices("brand", "All brands") },
                        { key: "category", label: "Category", value: filters.category, onChange: setFilter("category"), options: choices("category", "All categories") },
                        { key: "kind", label: "Kind", value: filters.kind, onChange: setFilter("kind"), options: KINDS },
                        {
                            key: "fetchStatus",
                            label: "Fetch Status",
                            value: fetchFilter,
                            onChange: (value) => { setFetchFilter(value); setPageNumber(1); },
                            options: [
                                { value: ALL, label: "All fetch states" },
                                { value: "FETCHED", label: "Fetched" },
                                { value: "ACTIVE", label: "Queued / Running" },
                                { value: "PART_NOT_FOUND", label: "Not found" },
                                { value: "FAILED", label: "Failed" },
                                { value: "NOT_FETCHED", label: "Not fetched" },
                            ],
                        },
                    ]}
                    canReset={filtering}
                    onReset={() => { setFilters(NO_FILTERS); setFetchFilter(ALL); setPageNumber(1); }}
                />
            )}

            {/* Table */}
            <div className="pa-panel">
                {loading ? (
                    <div className="pa-empty">
                        <div className="pa-empty-icon">⏳</div>
                        <div className="pa-empty-title">
                            Loading pending approvals…
                        </div>
                    </div>
                ) : filteredProducts.length === 0 ? (
                    <div className="pa-empty">
                        <div className="pa-empty-icon"><Inbox size={24} aria-hidden="true" /></div>
                        <div className="pa-empty-title">
                            No pending products found
                        </div>
                        <div>
                            {pendingProducts.length === 0
                                ? "New submissions will show up here for review."
                                : "Try a different search or filter."}
                        </div>
                    </div>
                ) : (
                    <>
                        <div className="pa-toolbar-split">
                            <div className="pa-toolbar-group">
                                <strong>{selectedProducts.length} selected</strong>
                                <Button small disabled={selectedProducts.length === 0} onClick={() => setBulkApproving(selectedProducts)}>Approve selected</Button>
                                <Button small variant="secondary" disabled={selectedProducts.length === 0} onClick={() => setRejecting(selectedProducts)}>Reject selected</Button>
                                <Button
                                    small
                                    variant="secondary"
                                    disabled={fetchingSelected || fetchableSelected.length === 0}
                                    onClick={() => handleFetchSelected(fetchableSelected)}
                                >
                                    {fetchingSelected ? "Queueing…" : `Fetch selected (${fetchableSelected.length})`}
                                </Button>
                            </div>
                            <div className="pa-toolbar-group">
                                <Button
                                    small
                                    variant="secondary"
                                    disabled={fetchingAll}
                                    onClick={handleFetchAllMissing}
                                >
                                    {fetchingAll ? "Queueing…" : "Fetch All Missing"}
                                </Button>
                                {enrichmentStatus && (enrichmentStatus.queued > 0 || enrichmentStatus.running > 0 || enrichmentStatus.paused) && (
                                    <Button
                                        small
                                        variant="secondary"
                                        disabled={togglingPause}
                                        onClick={handleTogglePause}
                                    >
                                        {enrichmentStatus.paused ? "Resume Fetch" : "Pause Fetch"}
                                    </Button>
                                )}
                                <Button
                                    small
                                    variant="secondary"
                                    onClick={() => setBulkApproveReadyOpen(true)}
                                >
                                    Bulk Approve Ready
                                </Button>
                                <Button
                                    small
                                    disabled={matchedInCatalogueCount === 0}
                                    onClick={() => setAutoMerging(true)}
                                >
                                    {`Auto-Merge Matching (${matchedInCatalogueCount})`}
                                </Button>
                            </div>
                        </div>
                        {enrichmentStatus && (enrichmentStatus.queued > 0 || enrichmentStatus.running > 0 || enrichmentStatus.fetched > 0 || enrichmentStatus.failed > 0 || enrichmentStatus.notFound > 0 || enrichmentStatus.fitmentFailed > 0) && (
                            <div className={`pa-fetch-strip${enrichmentStatus.paused ? " is-paused" : ""}`}>
                                <strong>Catalog Fetch:</strong>
                                <div className="pa-fetch-progress" aria-hidden="true">
                                    <span style={{ width: `${fetchPercent}%` }} />
                                </div>
                                <span className="pa-fetch-meta">
                                    <strong>{enrichmentStatus.fetched}</strong> / {fetchTotal} fetched •{" "}
                                    {enrichmentStatus.queued + enrichmentStatus.running > 0 ? (
                                        <button
                                            type="button"
                                            onClick={() => setShowQueuedModal(true)}
                                            className="pa-fetch-queue-link"
                                        >
                                            {enrichmentStatus.queued + enrichmentStatus.running} active/queued
                                        </button>
                                    ) : (
                                        <span>0 active/queued</span>
                                    )}{" "}
                                    • {enrichmentStatus.notFound} not found
                                </span>
                                {enrichmentStatus.failed > 0 ? (
                                    <button
                                        type="button"
                                        onClick={handleViewFailures}
                                        disabled={loadingFailures}
                                        className="pa-fetch-fail-link"
                                    >
                                        {loadingFailures ? "Loading…" : `${enrichmentStatus.failed} failed`}
                                    </button>
                                ) : (
                                    <span className="pa-fetch-meta">0 failed</span>
                                )}
                                {enrichmentStatus.paused && (
                                    <span className="pa-fetch-paused">
                                        Paused{enrichmentStatus.pausedReason ? ` — ${enrichmentStatus.pausedReason}` : ""}
                                    </span>
                                )}
                                {enrichmentStatus.fitmentFailed > 0 && (
                                    <Button small variant="secondary" onClick={handleRetryFitments}>
                                        {`Retry Fitments (${enrichmentStatus.fitmentFailed})`}
                                    </Button>
                                )}
                            </div>
                        )}
                        <div className="pa-table-scroll">
                            <table className="pa-table">
                                <colgroup>
                                    <col style={{ width: "44px" }} />
                                    <col style={{ width: "22%" }} />
                                    <col style={{ width: "15%" }} />
                                    <col style={{ width: "13%" }} />
                                    <col style={{ width: "11%" }} />
                                    <col style={{ width: "13%" }} />
                                    <col />
                                </colgroup>
                                <thead>
                                    <tr>
                                        <th className="pa-th pa-check">
                                            <input
                                                type="checkbox"
                                                aria-label="Select all on this page"
                                                checked={allOnPageSelected}
                                                onChange={toggleAll}
                                            />
                                        </th>
                                        <th className="pa-th">Product</th>
                                        <th className="pa-th">Part Number</th>
                                        <th className="pa-th">Brand</th>
                                        <th className="pa-th">Status</th>
                                        <th className="pa-th">Fetch Status</th>
                                        <th className="pa-th">Action</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {pagedProducts.map((product) => (
                                        <tr
                                            key={product.approvalRequestId}
                                            className={
                                                "pa-tr" +
                                                (selectedApproval?.approvalRequestId === product.approvalRequestId
                                                    ? " is-selected"
                                                    : "")
                                            }
                                        >
                                            <td className="pa-td pa-check">
                                                <input
                                                    type="checkbox"
                                                    aria-label={`Select ${product.productName}`}
                                                    checked={selectedIds.has(product.approvalRequestId)}
                                                    onChange={() => toggleOne(product.approvalRequestId)}
                                                />
                                            </td>
                                            <td className="pa-td-strong">
                                                {product.productName}
                                            </td>
                                            <td className="pa-td-mono">
                                                {product.partNumber}
                                            </td>
                                            <td className="pa-td">
                                                {product.brand}
                                            </td>
                                            <td className="pa-td">
                                                <span
                                                    className={`pa-badge pa-badge--${statusTone(product.status)}`}
                                                >
                                                    {product.status}
                                                </span>
                                            </td>
                                            <td className="pa-td">
                                                {product.fetchStatus === "FETCHED" ? (
                                                    <span className="pa-badge pa-badge--green">
                                                        {`Fetched${product.fetchCompatibilityCount > 0 ? ` (${product.fetchCompatibilityCount})` : ""}`}
                                                    </span>
                                                ) : product.fetchStatus === "QUEUED" ? (
                                                    <span className="pa-badge pa-badge--amber">Queued</span>
                                                ) : product.fetchStatus === "RUNNING" ? (
                                                    <span className="pa-badge pa-badge--amber">Running</span>
                                                ) : product.fetchStatus === "PART_NOT_FOUND" ? (
                                                    <span className="pa-badge pa-badge--gray">Not found</span>
                                                ) : product.fetchStatus === "FAILED" ? (
                                                    <button
                                                        type="button"
                                                        className="pa-badge pa-badge--red"
                                                        style={{ border: "none", cursor: "pointer" }}
                                                        title={product.fetchFailureMessage || "Click to view failure details"}
                                                        onClick={handleViewFailures}
                                                    >
                                                        Failed
                                                    </button>
                                                ) : (
                                                    <span style={{ color: "var(--c-text-faint)" }}>—</span>
                                                )}
                                            </td>
                                            <td className="pa-td pa-td-center">
                                                <div className="pa-row-actions">
                                                    <button
                                                        type="button"
                                                        className="pa-approve-btn"
                                                        onClick={() =>
                                                            setSelectedApproval(product)
                                                        }
                                                    >
                                                        Approve
                                                    </button>
                                                    <Button
                                                        small
                                                        variant="secondary"
                                                        disabled={fetchingId === product.approvalRequestId}
                                                        onClick={() => handleFetchSingle(product)}
                                                    >
                                                        {fetchingId === product.approvalRequestId ? "…" : "Fetch"}
                                                    </Button>
                                                    <Button small variant="secondary" onClick={() => setRejecting([product])}>
                                                        Reject
                                                    </Button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <div className="pa-table-footer">
                            {filteredProducts.length} of {pendingProducts.length} products
                        </div>
                        {filteredProducts.length > PA_PAGE_SIZE && (
                            <div className="pa-pager">
                                <button type="button" onClick={() => setPageNumber(currentPage - 1)} disabled={currentPage <= 1}>Previous</button>
                                <span>Page {currentPage} of {totalPages}</span>
                                <button type="button" onClick={() => setPageNumber(currentPage + 1)} disabled={currentPage >= totalPages}>Next</button>
                            </div>
                        )}
                    </>
                )}
            </div>

            {bulkApproving && (
                <BulkApproveDialog
                    products={bulkApproving}
                    onClose={() => setBulkApproving(null)}
                    onDone={(count) => finish(count, "approved and added to catalogue")}
                />
            )}
            {rejecting && (
                <RejectProductsDialog
                    products={rejecting}
                    onClose={() => setRejecting(null)}
                    onDone={(count) => finish(count, "rejected")}
                />
            )}
            {autoMerging && (
                <AutoMergeDialog
                    matchedCount={matchedInCatalogueCount}
                    totalPending={pendingProducts.length}
                    onClose={() => setAutoMerging(false)}
                    onDone={finishAutoMerge}
                />
            )}
            {bulkApproveReadyOpen && (
                <BulkApproveReadyDialog
                    onClose={() => setBulkApproveReadyOpen(false)}
                    onDone={finishBulkApproveReady}
                />
            )}
            {failureRows !== null && (
                <Dialog
                    wide
                    title={`Fetch Failures (${failureRows.length})`}
                    onClose={() => setFailureRows(null)}
                    footer={<Button onClick={() => setFailureRows(null)}>Close</Button>}
                >
                    {failureRows.length === 0 ? (
                        <div>No failed fetch rows found.</div>
                    ) : (
                        <div className="pa-mini-table-wrap">
                            <table className="pa-mini-table">
                                <thead>
                                    <tr>
                                        <th>Part Number</th>
                                        <th>Code</th>
                                        <th>Reason</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {failureRows.map((row) => (
                                        <tr key={row.id}>
                                            <td className="pa-td-mono"><strong>{row.partNumber}</strong></td>
                                            <td>
                                                <span className="pa-badge pa-badge--red">
                                                    {row.failureCode || "FAILED"}
                                                </span>
                                            </td>
                                            <td style={{ color: "var(--c-text-soft)" }}>
                                                {row.failureMessage || "No failure message recorded."}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </Dialog>
            )}
            {showQueuedModal && (
                <Dialog
                    wide
                    title={`Queued / Running (${activeCount})`}
                    onClose={() => setShowQueuedModal(false)}
                    footer={<Button onClick={() => setShowQueuedModal(false)}>Close</Button>}
                >
                    {activeCount === 0 ? (
                        <div>No queued or running parts right now.</div>
                    ) : (
                        <div className="pa-mini-table-wrap">
                            <table className="pa-mini-table">
                                <thead>
                                    <tr>
                                        <th>Part Number</th>
                                        <th>Product</th>
                                        <th>Brand</th>
                                        <th>Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {pendingProducts
                                        .filter((p) => p.fetchStatus === "QUEUED" || p.fetchStatus === "RUNNING")
                                        .map((p) => (
                                            <tr key={p.approvalRequestId}>
                                                <td className="pa-td-mono"><strong>{p.partNumber}</strong></td>
                                                <td>{p.productName}</td>
                                                <td>{p.brand || "—"}</td>
                                                <td>
                                                    <span className="pa-badge pa-badge--amber">
                                                        {p.fetchStatus === "RUNNING" ? "Running" : "Queued"}
                                                    </span>
                                                </td>
                                            </tr>
                                        ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </Dialog>
            )}
        </div>
    );
}

export default PendingApprovalSection;