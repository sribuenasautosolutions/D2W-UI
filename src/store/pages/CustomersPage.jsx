import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import SelectStoreNotice from "../../components/SelectStoreNotice";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import FormField from "../../components/ui/FormField";
import { getCustomerDues, searchCustomersByStore } from "../../services/customerService";
import EditCustomerDialog from "../components/EditCustomerDialog";
import { rupees } from "../components/reportFormat";
import "./CustomersPage.css";

const PAGE_SIZE = 20;

/** The active store's customers with their dues (needs CUSTOMERS.VIEW); editing needs CUSTOMERS.UPDATE. */
export default function CustomersPage() {
    const navigate = useNavigate();
    const location = useLocation();
    const { activeStoreId, hasPermission } = useAuth();

    const [search, setSearch] = useState("");
    const [customers, setCustomers] = useState([]);
    const [dues, setDues] = useState(null); // null: not loaded, so no amount is claimed
    const [editing, setEditing] = useState(null);
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const latestRequest = useRef(0);

    // The customer details page is a report; its route needs REPORTS.VIEW.
    const canOpenDetails = hasPermission("REPORTS.VIEW");
    const base = location.pathname.startsWith("/owner") ? "/owner" : "/store";

    const load = useCallback(async () => {
        const request = ++latestRequest.current;
        if (!activeStoreId) return;
        setLoading(true);
        setError("");
        try {
            const [data, owed] = await Promise.all([searchCustomersByStore(activeStoreId, search.trim()), getCustomerDues(activeStoreId).catch(() => null)]);
            if (request !== latestRequest.current) return;
            setCustomers(Array.isArray(data) ? data : []);
            setDues(owed);
            setPage(1);
        } catch (requestError) {
            if (request !== latestRequest.current) return;
            setCustomers([]);
            setError(requestError.response?.data?.message || "Unable to load customers.");
        } finally {
            if (request === latestRequest.current) setLoading(false);
        }
    }, [activeStoreId, search]);

    // Never show one store's customers under another store.
    useEffect(() => {
        setCustomers([]);
        setDues(null);
        setEditing(null);
        setLoading(Boolean(activeStoreId));
    }, [activeStoreId]);

    useEffect(() => {
        const timer = setTimeout(load, 300);
        return () => clearTimeout(timer);
    }, [load]);

    if (!activeStoreId) {
        return <SelectStoreNotice message="Choose a store at the top of the page to see its customers." />;
    }

    const pageCount = Math.max(1, Math.ceil(customers.length / PAGE_SIZE));
    const rows = customers.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

    return (
        <div className="customers-page">
            <h1 className="customers-page__title">Customers</h1>

            <FormField
                className="customers-page__search"
                label="Search by name, phone, GSTIN or email"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
            />

            <DataTable
                stack
                label="Customers"
                columns={[
                    { key: "customerName", header: "Name" },
                    { key: "mobileNumber", header: "Phone" },
                    { key: "dues", header: "Dues", align: "right", render: (row) => (dues ? rupees(dues[row.id]) : "—") },
                    { key: "customerType", header: "Type" },
                    { key: "gstin", header: "GSTIN", render: (row) => row.gstin || "—" },
                    { key: "state", header: "State", render: (row) => row.state || "—" },
                    ...(hasPermission("CUSTOMERS.UPDATE")
                        ? [{
                              key: "edit",
                              header: "",
                              render: (row) => (
                                  <span onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                                      <Button variant="secondary" small aria-label={`Edit ${row.customerName}`} onClick={() => setEditing(row)}>Edit</Button>
                                  </span>
                              ),
                          }]
                        : []),
                ]}
                rows={rows}
                loading={loading}
                error={error}
                onRetry={load}
                emptyMessage={search.trim() ? "No customers match your search." : "No customers yet."}
                onRowClick={
                    canOpenDetails
                        ? (row) =>
                              navigate(`${base}/reports/customers/${row.id}?storeId=${activeStoreId}`, {
                                  state: { from: location.pathname },
                              })
                        : undefined
                }
            />

            {!loading && !error && customers.length > 0 && (
                <div className="customers-page__paging">
                    <span>
                        {customers.length} customers · page {page} of {pageCount}
                    </span>
                    <Button variant="secondary" small disabled={page <= 1} onClick={() => setPage(page - 1)}>
                        Previous
                    </Button>
                    <Button variant="secondary" small disabled={page >= pageCount} onClick={() => setPage(page + 1)}>
                        Next
                    </Button>
                </div>
            )}
            {editing && (
                <EditCustomerDialog
                    customer={editing}
                    storeId={activeStoreId}
                    onClose={() => setEditing(null)}
                    onSaved={() => {
                        setEditing(null);
                        load();
                    }}
                />
            )}
        </div>
    );
}
