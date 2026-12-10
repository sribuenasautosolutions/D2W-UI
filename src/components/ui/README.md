# Shared UI parts

Small components that take their colours, spacing and font from `src/styles/tokens.css`.
Do not hard-code colours in them or around them; add a token first.

## Button

```jsx
import Button from "../components/ui/Button";

<Button onClick={save} loading={saving}>Save</Button>
<Button variant="secondary" small>Cancel</Button>
<Button variant="danger">Delete</Button>
```

## DataTable

```jsx
import DataTable from "../components/ui/DataTable";

<DataTable
    label="Customers"
    columns={[
        { key: "customerName", header: "Name" },
        { key: "total", header: "Total", align: "right", render: (row) => `₹${row.total}` },
    ]}
    rows={rows}
    rowKey={(row) => row.id}
    loading={loading}
    error={error}
    onRetry={load}
    emptyMessage="No customers found."
    onRowClick={(row) => open(row.id)}
/>
```

## FormField

```jsx
import FormField from "../components/ui/FormField";

<FormField label="Phone" value={phone} error={phoneError} onChange={(e) => setPhone(e.target.value)} />
<FormField label="Store" as="select" value={storeId} onChange={(e) => setStoreId(e.target.value)}>
    <option value="">Select a store</option>
</FormField>
```

## Dialog

```jsx
import Dialog from "../components/ui/Dialog";

<Dialog open={open} title="Details" onClose={() => setOpen(false)} footer={<Button>OK</Button>}>
    Content
</Dialog>
```

## ConfirmDialog and useConfirm

Use `useConfirm` to replace `window.confirm`:

```jsx
import useConfirm from "../components/ui/useConfirm";

const [confirm, confirmDialog] = useConfirm();

const remove = async () => {
    const yes = await confirm({
        title: "Delete store",
        message: "This cannot be undone.",
        confirmLabel: "Delete permanently",
        danger: true,
        requireText: store.storeName, // optional: the user must type this
    });
    if (!yes) return;
    // call the API
};

return <>{page}{confirmDialog}</>;
```

`ConfirmDialog` can also be used directly with `open`, `onConfirm`, `onCancel` and `busy`.

## StateViews

```jsx
import { EmptyState, LoadingState, ErrorState } from "../components/ui/StateViews";

<LoadingState message="Loading reports…" />
<ErrorState message={error} onRetry={load} />
<EmptyState title="No reports" message="You do not have access to any report." />
```
