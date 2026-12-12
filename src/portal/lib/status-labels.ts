import { useRows } from "./api";
import { label } from "./i18n";
import { statusesFor } from "./workspace";

/**
 * The name everyone sees for a built-in status: the admin's rename when there is
 * one, the built-in English label otherwise. Statuses that are not in the table
 * (and everything that is not a status) fall back to label().
 */
export function statusLabel(
  kind: string | null | undefined,
  status: string,
  rules: Array<{ kind?: string; status?: string; display_name?: string | null }>,
): string {
  const row = rules.find((rule) => rule.kind === kind && rule.status === status);
  const renamed = (row?.display_name || "").trim();
  if (renamed) return renamed;
  return label(status);
}

/** True when the value is a built-in merchant/shipping/packaging status. */
export const isBuiltInStatus = (kind: string, status: string) =>
  (["merchant", "shipping", "packaging"].includes(kind) && statusesFor(kind).includes(status));

/** The rules table, shared by every screen that shows a status name. */
export function useStatusRules() {
  return useRows("status_filter_visibility");
}

/** For a known kind: returns a function that names a status in the current language. */
export function useStatusLabels(kind: string) {
  const { data: rules = [] } = useStatusRules();
  return (status: string) => statusLabel(kind, status, rules);
}
