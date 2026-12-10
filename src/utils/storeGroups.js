/** Groups stores under their Organization name. `organizations` entries are { id, name, active? }. */
export function groupStoresByOrganization(stores = [], organizations = []) {
    const known = new Map();
    for (const organization of organizations) {
        if (organization?.id == null || !organization.name) continue;
        known.set(Number(organization.id), { ...known.get(Number(organization.id)), ...organization });
    }

    const groups = new Map();
    for (const store of stores || []) {
        const id = store.organizationId == null ? null : Number(store.organizationId);
        const key = id == null ? "none" : String(id);
        if (!groups.has(key)) {
            const organization = id == null ? null : known.get(id);
            groups.set(key, {
                key,
                name: organization?.name || (id == null ? "Your stores" : `Organization #${id}`),
                active: organization?.active,
                stores: [],
            });
        }
        groups.get(key).stores.push(store);
    }

    const byText = (a, b) => String(a ?? "").localeCompare(String(b ?? ""));
    return [...groups.values()]
        .map((group) => ({ ...group, stores: [...group.stores].sort((a, b) => byText(a.storeName, b.storeName)) }))
        .sort((a, b) => byText(a.name, b.name));
}

/** A matching Organization name keeps all its stores; otherwise stores match on name or code. */
export function filterStoreGroups(groups, search) {
    const query = search.trim().toLowerCase();
    if (!query) return groups;
    const has = (value) => String(value ?? "").toLowerCase().includes(query);

    return groups
        .map((group) =>
            has(group.name)
                ? group
                : { ...group, stores: group.stores.filter((s) => has(s.storeName) || has(s.storeCode)) }
        )
        .filter((group) => group.stores.length > 0);
}
