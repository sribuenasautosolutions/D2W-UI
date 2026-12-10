import { useCallback } from "react";
import Button from "../../../components/ui/Button";
import Dialog from "../../../components/ui/Dialog";
import { ErrorState, LoadingState } from "../../../components/ui/StateViews";
import { listOrganizationStores } from "../../../services/organizationService";
import { getUserAssignments, getUserStoreAccess, listRoles } from "../../../services/userManagementService";
import { formatRoleName } from "../platformAdmins/formatRoleName";
import useLoad from "./useLoad";

/** Read-only: a member's stores and roles inside this organization. Anything elsewhere is left out. */
export default function MemberAccessDialog({ organization, member, onClose }) {
    const load = useCallback(async () => {
        const [stores, access, assignments, roles] = await Promise.all([
            listOrganizationStores(organization.id),
            getUserStoreAccess(member.userId),
            getUserAssignments(member.userId),
            listRoles(),
        ]);
        const storeNames = new Map(stores.map((s) => [String(s.id), s.storeName]));
        const roleById = new Map(roles.map((r) => [String(r.id), r]));
        return {
            stores: access
                .filter((a) => a.active && storeNames.has(String(a.storeId)))
                .map((a) => ({ id: a.storeId, name: storeNames.get(String(a.storeId)) })),
            roles: assignments
                .filter((a) => a.active)
                .map((a) => ({ ...a, role: roleById.get(String(a.roleId)) }))
                .filter(
                    (a) =>
                        storeNames.has(String(a.storeId)) ||
                        (a.role?.scope === "ORGANIZATION" && String(a.role.organizationId) === String(organization.id))
                )
                .map((a) => ({
                    id: a.id,
                    name: formatRoleName(a.role?.name || `Role #${a.roleId}`),
                    where: storeNames.get(String(a.storeId)) || "Whole organization",
                })),
        };
    }, [organization.id, member.userId]);
    const { data, loading, error, reload } = useLoad(load, "Unable to load this member's access");

    return (
        <Dialog
            title={`Access of ${member.userName}`}
            onClose={onClose}
            footer={<Button variant="secondary" onClick={onClose}>Close</Button>}
        >
            {loading ? (
                <LoadingState message="Loading access…" />
            ) : error ? (
                <ErrorState message={error} onRetry={reload} />
            ) : (
                <>
                    <strong>Store access</strong>
                    {data.stores.length ? (
                        <ul className="org-list">{data.stores.map((s) => <li key={s.id}>{s.name}</li>)}</ul>
                    ) : (
                        <p className="org-muted">No store in this organization</p>
                    )}
                    <strong>Roles</strong>
                    {data.roles.length ? (
                        <ul className="org-list">
                            {data.roles.map((r) => (
                                <li key={r.id}>
                                    <span>{r.name}</span>
                                    <span className="org-muted">{r.where}</span>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p className="org-muted">No role in this organization</p>
                    )}
                </>
            )}
        </Dialog>
    );
}
