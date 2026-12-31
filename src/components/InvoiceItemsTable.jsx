import { ProductUnitLabel } from "./ProductUnitFields";
import { invoiceColumnWidths, visibleInvoiceColumns } from "./invoiceColumns";

const money = (value) => Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dash = (value) => (value === null || value === undefined || value === "" ? "-" : value);

const SALE_STYLE = { table: "vy-table", num: "num", details: "vy-partno", count: "vy-count" };
const BORDERED_STYLE = { table: "invoice-items", num: "invoice-num", details: "invoice-partno", sub: "invoice-sub", count: "invoice-items-count" };

/**
 * Item table of the sales invoice, for the invoice page and the settings preview.
 * `bordered` is the Navy and Soft layout. Proforma and vendor bills have their own tables.
 * items and totals: see the `doc` object in InvoiceThemeSwitch.jsx.
 */
export default function InvoiceItemsTable({ items, totals, hasDiscount, settings, bordered = false }) {
  const show = visibleInvoiceColumns(settings, bordered);
  const style = bordered ? BORDERED_STYLE : SALE_STYLE;
  const hasText = (v) => v != null && String(v).trim() !== "" && String(v).trim() !== "-" && String(v).trim() !== "—";
  const hasPos = (v) => Number(v || 0) > 0;
  const hasItemsData = items.length > 0;
  const hasPartNo = !hasItemsData || items.some((i) => hasText(i.partNo));
  const hasBrand = !hasItemsData || items.some((i) => hasText(i.brand));
  const hasHsn = !hasItemsData || items.some((i) => hasText(i.hsn));
  const hasMrp = !hasItemsData || items.some((i) => hasPos(i.mrp));
  const hasRate = !hasItemsData || items.some((i) => hasPos(i.rate));
  const hasGst = !hasItemsData || items.some((i) => hasPos(i.gstPct) || hasPos(i.gst));
  const hasDiscountData = hasDiscount && (!hasItemsData || items.some((i) => hasPos(i.discountPct) || hasPos(i.discountAmount)));
  const withSub = (value, sub) => <><span>{value}</span><small className={style.sub}>({sub})</small></>;

  // Printed under the item name, because these have no column of their own in this layout.
  const details = (item) => [
    bordered && show.partNo && hasText(item.partNo) && `Part No: ${dash(item.partNo)}`,
    !bordered && show.brand && hasText(item.brand) && `Brand: ${dash(item.brand)}`,
    show.hsn && hasText(item.hsn) && `HSN: ${dash(item.hsn)}`,
    show.batch && item.batchNo && `Batch: ${item.batchNo}`,
  ].filter(Boolean);

  const gstCell = (item) => {
    if (show.gstRate && show.taxAmount) return withSub(money(item.gst), `${item.gstPct}%`);
    return show.taxAmount ? money(item.gst) : `${item.gstPct}%`;
  };

  // Heading, cell and total of a column stay together, so hiding one can never shift the others.
  const columns = [
    show.slNo && { key: "slNo", head: "Sl No", cell: (item, index) => index + 1 },
    {
      key: "item", head: "Item Description", total: "Total",
      cell: (item) => {
        const lines = details(item);
        return <>
          <strong>{dash(item.name)}</strong>
          {show.unit && item.showUnit && <ProductUnitLabel product={item.raw} />}
          {lines.length > 0 && <small className={style.details}>{lines.map((line, index) => [index > 0 && " ", <span key={line}>{line}</span>])}</small>}
        </>;
      },
    },
    !bordered && show.partNo && hasPartNo && { key: "partNo", head: "Part No", className: "vy-partno-col", cell: (item) => dash(item.partNo) },
    bordered && show.brand && hasBrand && { key: "brand", head: "Brand", cell: (item) => dash(item.brand) },
    { key: "qty", head: "Qty", num: true, cell: (item) => (show.unit ? item.qty : item.qtyOnly), total: show.unit ? totals.qty : totals.qtyOnly },
    show.mrp && hasMrp && { key: "mrp", head: "MRP", num: true, cell: (item) => money(item.mrp) },
    show.rate && hasRate && { key: "rate", head: "Rate", num: true, cell: (item) => money(item.rate) },
    hasDiscountData && show.discount && { key: "discount", head: "Discount", num: true, cell: (item) => (item.discountAmount > 0 ? withSub(money(item.discountAmount), `${item.discountPct}%`) : "-"), total: money(totals.discount) },
    show.taxable && { key: "taxable", head: "Taxable", num: true, cell: (item) => money(item.taxable), total: money(totals.taxable) },
    (show.gstRate || show.taxAmount) && hasGst && { key: "gst", head: !show.taxAmount ? "GST %" : show.gstRate ? "GST" : "GST Amt", num: true, cell: gstCell, total: show.taxAmount && money(totals.gst) },
    { key: "amount", head: "Amount", num: true, cell: (item) => <strong>{money(item.amount)}</strong>, total: money(totals.amount) },
  ].filter(Boolean);
  const widths = invoiceColumnWidths(columns.map((column) => column.key), bordered);

  return <>
    <table className={style.table}>
      <colgroup>{widths.map((width, index) => <col key={columns[index].key} style={{ width: `${width}%` }} />)}</colgroup>
      <thead>
        <tr>{columns.map(({ key, head, num }) => <th key={key} className={num && style.num || undefined}>{head}</th>)}</tr>
      </thead>
      <tbody>
        {items.map((item, index) => <tr key={item.key}>
          {columns.map(({ key, num, className, cell }) => <td key={key} className={num ? style.num : className}>{cell(item, index)}</td>)}
        </tr>)}
        {!items.length && <tr><td colSpan={columns.length} style={{ textAlign: "center" }}>No items found.</td></tr>}
      </tbody>
      {items.length > 0 && <tfoot>
        <tr>{columns.map(({ key, num, total }) => <td key={key} className={num && total ? style.num : undefined}>{total}</td>)}</tr>
      </tfoot>}
    </table>
    <div className={style.count}>Total Items: {items.length}</div>
  </>;
}
