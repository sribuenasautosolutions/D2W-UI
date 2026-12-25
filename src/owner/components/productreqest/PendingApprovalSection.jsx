import { useEffect, useState } from "react";
import { getPendingApprovalRequests } from "../../../services/localProductService";
import "./styles/vehicle-management.css";
import "./styles/product-approval.css";
import { Inbox } from "lucide-react";
import Button from "../../../components/ui/Button";
import FilterBar from "../../../components/ui/FilterBar";
import { ALL, NO_FILTERS, KINDS, matchesFilters, valuesOf } from "./approvalFilters";
import BulkApproveDialog from "./BulkApproveDialog";
import AutoMergeDialog from "./AutoMergeDialog";
import RejectProductsDialog from "./RejectProductsDialog";


const PA_PAGE_SIZE = 25;
function PendingApprovalSection({
    selectedApproval,
    setSelectedApproval,
    refreshSignal,
    query = "",
    onProcessed,
}) {
    const [pendingProducts, setPendingProducts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [pageNumber, setPageNumber] = useState(1);
    const [filters, setFilters] = useState(NO_FILTERS);
    const [selectedIds, setSelectedIds] = useState(() => new Set());
    const [rejecting, setRejecting] = useState(null);
    const [bulkApproving, setBulkApproving] = useState(null);
    const [autoMerging, setAutoMerging] = useState(false);

    useEffect(() => {
    setPageNumber(1);
}, [query, refreshSignal]);
    useEffect(() => {
        loadPendingProducts();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [refreshSignal]);

    const loadPendingProducts = async () => {
        try {
            setLoading(true);
            const response = await getPendingApprovalRequests();
            setPendingProducts(response);
        } catch (error) {
            console.error("Error loading pending products:", error);
        } finally {
            setLoading(false);
        }
    };

    /* Filter using the parent's navbar search */
    const filteredProducts = pendingProducts.filter((product) => {
        if (!matchesFilters(product, filters)) return false;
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
    const filtering = Object.values(filters).some((value) => value !== ALL);
    const totalPages = Math.max(1, Math.ceil(filteredProducts.length / PA_PAGE_SIZE));
const currentPage = Math.min(pageNumber, totalPages);
const pagedProducts = filteredProducts.slice(
    (currentPage - 1) * PA_PAGE_SIZE,
    currentPage * PA_PAGE_SIZE
);
    // Only ticked rows that are on screen count, so nothing hidden is approved or rejected.
    const selectedProducts = pagedProducts.filter((product) => selectedIds.has(product.approvalRequestId));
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

    const statusTone = (status) => {
        const normalized = (status || "").toLowerCase();
        if (normalized.includes("approve")) return "green";
        if (normalized.includes("reject"))  return "red";
        if (normalized.includes("pending")) return "amber";
        return "gray";
    };

    return (
        <div className="pa-pending">
            {/* KPI — single card */}
            <div className="pa-kpi-grid">
                <div className="pa-kpi-card">
                    <span className="pa-kpi-icon" aria-hidden="true"><Inbox size={18} /></span>
                    <div className="pa-kpi-content">
                        <span className="pa-kpi-label">Total Pending</span>
                        <strong className="pa-kpi-value">
                            {pendingProducts.length}
                        </strong>
                    </div>
                </div>
            </div>

            {!loading && pendingProducts.length > 0 && (
                <FilterBar
                    filters={[
                        { key: "brand", label: "Brand", value: filters.brand, onChange: setFilter("brand"), options: choices("brand", "All brands") },
                        { key: "category", label: "Category", value: filters.category, onChange: setFilter("category"), options: choices("category", "All categories") },
                        { key: "kind", label: "Kind", value: filters.kind, onChange: setFilter("kind"), options: KINDS },
                    ]}
                    canReset={filtering}
                    onReset={() => { setFilters(NO_FILTERS); setPageNumber(1); }}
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
                        <div className="pa-bulk-bar">
                            <strong>{selectedProducts.length} selected</strong>
                            <Button small disabled={selectedProducts.length === 0} onClick={() => setBulkApproving(selectedProducts)}>Approve selected</Button>
                            <Button small variant="secondary" disabled={selectedProducts.length === 0} onClick={() => setRejecting(selectedProducts)}>Reject selected</Button>
                            <Button
                                small
                                variant="secondary"
                                disabled={matchedInCatalogueCount === 0}
                                onClick={() => setAutoMerging(true)}
                            >
                                {`Auto-Merge Matching (${matchedInCatalogueCount})`}
                            </Button>
                        </div>
                        <div className="pa-table-scroll">
                            <table className="pa-table">
                                <colgroup>
                                    <col style={{ width: "48px" }} />
                                    <col style={{ width: "26%" }} />
                                    <col style={{ width: "18%" }} />
                                    <col style={{ width: "16%" }} />
                                    <col style={{ width: "14%" }} />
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
        </div>
    );
}

export default PendingApprovalSection;