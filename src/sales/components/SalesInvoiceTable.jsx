import { formatDateTime as formatDate } from "../../utils/formatDate";
import { useState, useEffect } from "react";
import InvoiceHistory from "./InvoiceHistory";
import { billStatusTone } from "../../utils/vendorBillStatus";
import { Eye, Download, Pencil, History, Trash2, MoreVertical, Wallet } from "lucide-react";

const formatMoney = (value) => {
    return `₹ ${Number(value || 0).toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;
};


const formatPaymentMethod = (value) => {
    if (!value) return "-";

    return value
        .replaceAll("_", " ")
        .replace(/\b\w/g, (character) => character.toUpperCase());
};

const PAYMENT_STATUS_LABELS = {
    PAID: "Paid",
    PARTIALLY_PAID: "Partially Paid",
    UNPAID: "Unpaid",
    DRAFT: "Draft",
    CANCELLED: "Cancelled",
    RETURNED: "Returned",
};

// Nothing is payable on these; a missing amount is shown as "-", never as zero.
const formatBalance = (sale) =>
    sale.balanceAmount == null || ["DRAFT", "CANCELLED", "RETURNED"].includes(sale.orderStatus)
        ? "-"
        : formatMoney(sale.balanceAmount);

function PaymentCell({ sale }) {
    const label = PAYMENT_STATUS_LABELS[sale.paymentStatus];
    if (!label) {
        // Status not known: show what the list showed before.
        return (
            <span className="sales-payment-text">
                {formatPaymentMethod(sale.orderStatus === "PENDING_PAYMENT" ? "PENDING" : sale.paymentMethod)}
            </span>
        );
    }
    const method = sale.paymentMethod && sale.paymentMethod !== "PENDING" ? sale.paymentMethod : null;
    return (
        <div className="sales-payment-cell">
            <span className={`sales-status-badge is-${billStatusTone(sale.paymentStatus)}`}>{label}</span>
            {method && <small>{formatPaymentMethod(method)}</small>}
        </div>
    );
}

export default function SalesInvoiceTable({
    sales,
    isSuperAdmin,
    selectedStoreId,
    onViewInvoice,
    onDownloadInvoice,
    onEditInvoice,
    onDeleteInvoice,
    // Store RBAC F2: Edit needs SALES.CREATE (backend amendment permission); permanent delete is
    // Platform Owner only. The backend re-checks both.
    canEditInvoice = false,
    // Collect needs SALES.PAYMENT; the backend re-checks it in the invoice's own store.
    canCollectPayment = false,
    onCollectPayment,
    canPermanentlyDelete = false,
}) {
    const [historyOrderId, setHistoryOrderId] = useState(null);
    const [openActionOrderId, setOpenActionOrderId] = useState(null);
    const showStoreColumn = isSuperAdmin && !selectedStoreId;

    useEffect(() => {
        const handleOutsideClick = (e) => {
            if (!e.target.closest(".sales-action-cell-wrapper")) {
                setOpenActionOrderId(null);
            }
        };
        document.addEventListener("click", handleOutsideClick);
        return () => document.removeEventListener("click", handleOutsideClick);
    }, []);

    return (
        <div className="sales-invoice-table-wrapper">
            {historyOrderId && <InvoiceHistory orderId={historyOrderId} onClose={() => setHistoryOrderId(null)} />}
            <table className="sales-invoice-table">
                <thead>
                    <tr>
                        {showStoreColumn && <th>Store</th>}

                        <th>Invoice</th>
                        <th>Customer</th>
                        <th>Phone</th>
                        <th>Items</th>
                        <th>Payment</th>
                        <th className="sales-amount-col">Amount</th>
                        <th className="sales-amount-col">Balance</th>
                        <th>Date</th>
                        <th style={{ textAlign: "center" }}>Action</th>
                    </tr>
                </thead>

                <tbody>
                    {sales.map((sale, index) => (
                        <tr
                            key={sale.orderId}
                            onClick={() =>
                                sale.orderStatus === "DRAFT" ? onEditInvoice(sale.orderId) : onViewInvoice(sale.orderId)
                            }
                            style={{ cursor: "pointer" }}
                            title={sale.orderStatus === "DRAFT" ? "Click to open draft" : "Click to view invoice"}
                        >
                            {showStoreColumn && (
                                <td>
                                    <div className="sales-store-cell">
                                        <span>
                                            {sale.storeName || "-"}
                                        </span>
                                    </div>
                                </td>
                            )}

                            <td>
                                <div className="sales-invoice-cell">
                                    <span>
                                        {`INV-${String(sale.orderId).padStart(6, "0")}`}
                                    </span>

                                    {sale.orderStatus === "DRAFT" && <span className="sales-payment-badge">Draft</span>}
                                    {sale.edited && <span className="sales-payment-badge">Edited</span>}
                                </div>
                            </td>

                            <td>
                                <span className="sales-customer-name" title={sale.customerName || undefined}>
                                    {sale.customerName || "-"}
                                </span>
                            </td>

                            <td>
                                {sale.phone || "-"}
                            </td>

                            <td>
                                {sale.totalItems ?? 0}
                            </td>

                            <td>
                                <PaymentCell sale={sale} />
                            </td>

                            <td className="sales-amount-col">
                                <span>
                                    {formatMoney(sale.totalAmount)}
                                </span>
                            </td>

                            <td className="sales-amount-col">
                                {formatBalance(sale)}
                            </td>

                            <td>
                                {formatDate(sale.orderDate)}
                            </td>

                            <td onClick={(e) => e.stopPropagation()} className="sales-action-cell">
                                <div className="sales-action-cell-wrapper">
                                    <button
                                        type="button"
                                        className="sales-kebab-btn"
                                        title="Actions"
                                        aria-label="Actions"
                                        aria-expanded={openActionOrderId === sale.orderId}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setOpenActionOrderId(openActionOrderId === sale.orderId ? null : sale.orderId);
                                        }}
                                    >
                                        <MoreVertical size={16} />
                                    </button>

                                    {openActionOrderId === sale.orderId && (
                                        <div
                                            className={`sales-action-menu ${index >= sales.length - 2 && sales.length > 2 ? "sales-action-menu-up" : ""}`}
                                            onClick={(e) => e.stopPropagation()}
                                        >
                                            <button
                                                type="button"
                                                className="sales-action-menu-item"
                                                onClick={() => {
                                                    setOpenActionOrderId(null);
                                                    sale.orderStatus === "DRAFT" ? onEditInvoice(sale.orderId) : onViewInvoice(sale.orderId);
                                                }}
                                            >
                                                <Eye size={15} />
                                                <span>{sale.orderStatus === "DRAFT" ? "Open draft" : "View invoice"}</span>
                                            </button>

                                            {sale.orderStatus !== "DRAFT" && (
                                                <button
                                                    type="button"
                                                    className="sales-action-menu-item"
                                                    onClick={() => {
                                                        setOpenActionOrderId(null);
                                                        onDownloadInvoice(sale.orderId);
                                                    }}
                                                >
                                                    <Download size={15} />
                                                    <span>Download invoice</span>
                                                </button>
                                            )}

                                            {canCollectPayment && ["UNPAID", "PARTIALLY_PAID"].includes(sale.paymentStatus) && (
                                                <button
                                                    type="button"
                                                    className="sales-action-menu-item"
                                                    onClick={() => {
                                                        setOpenActionOrderId(null);
                                                        onCollectPayment(sale.orderId);
                                                    }}
                                                >
                                                    <Wallet size={15} />
                                                    <span>Collect payment</span>
                                                </button>
                                            )}

                                            {canEditInvoice && !["CANCELLED", "RETURNED"].includes(sale.orderStatus) && (
                                                <button
                                                    type="button"
                                                    className="sales-action-menu-item"
                                                    onClick={() => {
                                                        setOpenActionOrderId(null);
                                                        onEditInvoice(sale.orderId);
                                                    }}
                                                >
                                                    <Pencil size={15} />
                                                    <span>Edit invoice</span>
                                                </button>
                                            )}

                                            {sale.edited && (
                                                <button
                                                    type="button"
                                                    className="sales-action-menu-item"
                                                    onClick={() => {
                                                        setOpenActionOrderId(null);
                                                        setHistoryOrderId(sale.orderId);
                                                    }}
                                                >
                                                    <History size={15} />
                                                    <span>Edit history</span>
                                                </button>
                                            )}

                                            {canPermanentlyDelete && (
                                                <button
                                                    type="button"
                                                    className="sales-action-menu-item danger"
                                                    onClick={() => {
                                                        setOpenActionOrderId(null);
                                                        onDeleteInvoice(sale);
                                                    }}
                                                >
                                                    <Trash2 size={15} />
                                                    <span>Delete invoice</span>
                                                </button>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </td>
                        </tr>
                    ))}

                    {sales.length === 0 && (
                        <tr>
                            <td
                                colSpan={showStoreColumn ? 10 : 9}
                                className="sales-empty-row"
                            >
                                No sales invoices found.
                            </td>
                        </tr>
                    )}
                </tbody>
            </table>
        </div>
    );
}
