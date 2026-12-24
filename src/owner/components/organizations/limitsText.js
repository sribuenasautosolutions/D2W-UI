import { count } from "../../../utils/count";

/** "5 stores and 20 people", from the limits an organization asked for. */
export const limitsText = ({ maxStores, maxMembers }) =>
    [maxStores != null && count(maxStores, "store"), maxMembers != null && `${maxMembers} people`].filter(Boolean).join(" and ");
