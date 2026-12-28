import { useMutation, useQuery, useQueryClient, type QueryClient, type UseQueryOptions } from "@tanstack/react-query";
import { useProfile } from "../../state/session";
import { randomUUID } from "expo-crypto";
import i18n from "./i18n";
import { toast } from "../../ui/Overlays";
import type { RatingSummary } from "./ratings";
import { hug as supabase } from "../../api/hug";
import type { Row } from "./domain";
import { learnStaffNumbers, setStaffNumbers, sortStaff } from "./staff-order";
import type { DatabaseRows } from "../types/database.generated";
export { supabase };
export const configured = true;
const isDemo = () => false;
const messages: Record<string, string> = {
  subscriptions_check: "The renewal date must be on or after the start date.",
  ADVANCE_LIMIT: "قيمة السلفة تتجاوز الحد المتاح.",
  ADVANCE_DEDUCTED: "لا يمكن إلغاء سلفة خُصم منها مبلغ بالفعل.",
  PAYOUT_HOLDER: "Enter the account holder name (2–80 characters).",
  PAYOUT_PROVIDER: "Choose a wallet provider.",
  PAYOUT_PHONE: "Enter a valid Egyptian mobile number (11 digits starting with 01).",
  PAYOUT_INSTAPAY: "Enter an InstaPay address such as name@instapay or a valid Egyptian mobile number (up to 60 characters).",
  PAYOUT_PRIMARY_REQUIRED: "Add a primary payout method first.",
  RECEIPT_FILE: "Choose a JPG, PNG, WebP or PDF file no larger than 10 MB.",
  RECEIPT_PATH: "The receipt was not found for this employee. Upload it again.",
  INVALID_PAYMENT_DATE: "Choose a payment date no later than today.",
  RECOVERY_UNAVAILABLE: "Recovery is unavailable here. Contact your system administrator to reset two-factor authentication.",
  RECOVERY_LOCKED: "Recovery is locked for one hour. Try again later.",
  CODE_RATE_LIMIT: "Wait 60 seconds between sends. Only 3 codes can be sent per hour.",
  CODE_INVALID: "The code is incorrect or expired. Request a new code and try again.",
  LOCKED: "This link was tried too many times. Ask the host for a new one.",
  EXPIRED: "This meeting link has expired. Ask the host for a new one.",
  ENDED: "The meeting has ended.",
  FULL: "The meeting is full right now. Try again in a few minutes.",
  RATE_LIMITED: "Too many tries. Wait a minute and open the link again.",
  MEET_NOT_CONFIGURED: "The meeting server is not configured yet. Contact your administrator.",
  GUEST_FAILED: "The meeting could not be opened. Try the link again.",
  MEETING_ENDED: "The meeting has ended.",
  ON_HOLD: "The meeting is on hold because nobody was in it. Join again to open it.",
  MEETING_PART_CLOSED: "This part of the meeting has closed.",
  MEETING_EMPTY: "Nobody is in the meeting right now. You can join silently when it continues.",
  MICROPHONE_NOT_PUBLISHED: "This participant has no active microphone.",
  ROOM_CLOSE_FAILED: "Closing the room will be retried. Try again in a moment.",
  MEETING_NOT_OPEN: "The meeting room opens 15 minutes before the start.",
  MEETING_NOT_LIVE: "You can join silently once the meeting starts.",
  TOKEN_FAILED: "Could not connect to the meeting. Check your connection and retry.",
  MEETING_NEEDS_PEOPLE: "Choose at least one person to invite.",
  MEETING_TIME_PASSED: "Choose a time that has not passed.",
  MEETING_TITLE_REQUIRED: "Enter a meeting title.",
  CONTROL_FAILED: "The action did not work. Try again.",
  ANSWER_INVALID: "The recovery answer is incorrect. Try again.",
  EMAIL_CODE_REQUIRED: "Verify the email code before changing your recovery question.",
  EMAIL_SEND_FAILED: "The email could not be sent. Try again after 60 seconds.",
  RATINGS_LOCKED: "RATINGS_LOCKED",
  INVALID_RATING_DATE: "INVALID_RATING_DATE",
  RATINGS_NOT_APPROVED: "RATINGS_NOT_APPROVED",
  RATINGS_NOT_READY: "RATINGS_NOT_READY",
  ACCOUNT_SUSPENDED: "This employee was suspended on that date.",
  INVALID_STARS: "Enter a positive whole number of stars.",
  INVALID_STARS_DATE: "Choose a date when this employee was eligible for stars.",
  INVALID_STAFF_LEVEL: "Choose a level from 1 to the current maximum.",
  IDEMPOTENCY_CONFLICT: "This change was already submitted with different details. Refresh the page.",
  CANNOT_RATE_SELF: "CANNOT_RATE_SELF",
  NOT_ALLOWED: "You do not have permission to perform this action.",
  SITE_ACTIVITY_UNAVAILABLE: "The store's activity is not available right now.",
  SITE_ACTIVITY_LIMITED: "Too many store searches. Wait a minute and try again.",
  INVALID_PHONE: "Write an Egyptian mobile number of 11 digits, for example 01001234567.",
  INVALID_SESSION: "The Instance ID must start with ses_.",
  DUPLICATE_RECORD: "A matching record already exists.",
  RECORD_ALREADY_EXISTS: "This record already exists.",
  RECORD_CHANGED: "The record changed. Refresh and try again.",
  TRAINING_PERIOD_LOCKED: "These dates affect a finalized pay cycle. Reopen an unpaid statement before changing training.",
  TRAINING_OVERLAP: "This employee already has an open or overlapping training period.",
  INVALID_TRAINING_DAYS: "Enter a whole number of training days from 1 to 366.",
  PERIOD_LOCKED:
    "This period is locked. Use an administrative correction or settlement.",
  // The server says "SITE_STORE_NOT_ACCEPTED (STATUS_DISABLED)": this line must stay before STATUS_DISABLED.
  SITE_STORE_NOT_ACCEPTED: "You can choose Joined only after the store registration and ID card are accepted on etsawaa.com.",
  STATUS_DISABLED: "Employees cannot choose this status.",
  STATUS_HIDDEN_FOR_EMPLOYEE: "This merchant's status is hidden from that employee. Show the status to them first.",
  FILTER_DISABLED: "This filter is unavailable when saving records.",
  NO_THREAD_EMPLOYEE: "Show this merchant to an employee before starting a discussion.",
  ATTENDANCE_INCOMPLETE: "Complete attendance before approving payroll.",
  PENDING_REQUESTS: "Resolve pending requests first.",
  DEDUCTIONS_EXCEED_SALARY:
    "Deductions exceed the salary. Review the statement.",
  CYCLE_NOT_ENDED: "This cycle has not ended yet.",
  COMMENT_REQUIRED: "A comment is required for status changes.",
  STORE_URL_REQUIRED: "Enter a valid store page URL.",
  SITE_STORE_REQUIRED: "Select a store before marking the merchant as joined.",
  SITE_STORE_ALREADY_LINKED: "This store is already linked to another merchant.",
  SITE_STORE_INVALID: "Search for the store again and select it from the results.",
  SITE_STORE_SEARCH_UNAVAILABLE: "Store search is unavailable. Try again.",
  SITE_STORE_SEARCH_LIMITED: "Too many store searches. Wait a minute and try again.",
  REJECTION_REASON_REQUIRED: "Enter a rejection reason.",
  USE_CYCLE_START: "USE_CYCLE_START",
  DOCUMENT_LOCKED: "Locked",
  INVALID_INPUT: "Please complete the required fields.",
  REASON_REQUIRED: "Please complete the required fields.",
  DAY_LOCKED: "Past days are read-only and cannot be changed.",
  RECORD_NOT_FOUND: "The record was not found. Refresh and try again.",
  STALE_RECORD: "Someone else saved changes meanwhile. Reload the page and edit again.",
};
export function errorText(error: unknown) {
  const text =
    error instanceof Error
      ? error.message
      : typeof error === "object" && error !== null && "message" in error
        ? String(error.message)
        : "";
  const field = text.match(/^FIELD_REQUIRED:(.+)$/);
  if (field) return i18n.t("{{field}} is required.", { field: i18n.t(field[1]) });
  // The longest code wins: "PERIOD_LOCKED" also contains the meeting link code "LOCKED".
  const code = Object.keys(messages).filter((k) => text.includes(k)).sort((x, y) => y.length - x.length)[0];
  return i18n.t(code ? messages[code] : "Something went wrong");
}
export async function readRows(
  table: keyof DatabaseRows,
  signal?: AbortSignal,
  filter?: { column: string; values: string[] },
  columns = "*",
  activeOn?: string,
): Promise<Row[]> {
  if (filter && !filter.values.length) return [];
  const rows: Row[] = [];
  // A table without an `id` column needs its own stable order: three meeting tables
  // have a composite (or natural) key instead.
  const order =
    (
      {
        system_settings: ["key"],
        manager_permissions: ["employee_id"],
        shipping_companies: ["business_id"],
        packaging_suppliers: ["business_id"],
        appointment_outcomes: ["appointment_id"],
        target_credits: ["business_id"],
        business_list_meta: ["business_id"],
        meeting_invitees: ["meeting_id", "profile_id"],
        meeting_parts: ["room_name"],
        meeting_notes: ["meeting_id"],
      } as Record<string, string[]>
    )[table] || ["id"];
  let cursor: string | undefined;
  let offset = 0;
  for (;;) {
    let query = supabase.from(table).select(columns).limit(1000);
    for (const column of order) query = query.order(column);
    // One unique column can use a keyset cursor; a composite key pages by offset.
    if (order.length === 1 && cursor) query = query.gt(order[0], cursor);
    if (order.length > 1) query = query.range(offset, offset + 999);
    if (activeOn) query = query.lte("starts_on", activeOn).gte("ends_on", activeOn);
    if (filter) query = query.in(filter.column, filter.values);
    const { data, error } = await (signal ? query.abortSignal(signal) : query);
    if (error) throw error;
    rows.push(...data as Row[]);
    if (data.length < 1000) break;
    cursor = String(rows.at(-1)?.[order[0]]);
    offset += 1000;
  }
  return rows;
}
/**
 * People come back in staff number order, so every list built from them starts in that order.
 * The numbers are read with the people; without an answer the last known order stays.
 */
async function inStaffOrder(client: QueryClient, people: Promise<Row[]>) {
  const [rows] = await Promise.all([people, client.fetchQuery({
    queryKey: ["profile-addresses"], queryFn: () => rpc<Record<string, string>>("profile_addresses", {}), staleTime: 60000, retry: false,
  }).then(setStaffNumbers, () => undefined)]);
  learnStaffNumbers(rows);
  return sortStaff(rows);
}
const peopleTables = ["profiles", "employees"];
export function useRows(
  table: keyof DatabaseRows,
  options: { enabled?: boolean; columns?: string; activeOn?: string; filter?: { column: string; values: string[] }; refetchInterval?: UseQueryOptions<Row[]>["refetchInterval"] } = {},
) {
  return useQuery({
    queryKey: ["rows", table, isDemo() ? "sample" : "live", useProfile()?.id, options.columns, options.activeOn, ...(options.filter ? [options.filter] : [])],
    queryFn: ({ signal, client }) => {
      const rows = readRows(table, signal, options.filter, options.columns, options.activeOn);
      return peopleTables.includes(table) ? inStaffOrder(client, rows) : rows;
    },
    refetchInterval: options.refetchInterval,
    enabled: options.enabled,
    staleTime: 30000,
  });
}
/**
 * Active people with the fields the team space already publishes (name, avatar, job title).
 * An employee may not read the profiles table directly, so meetings use this instead.
 */
export function useTeamDirectory() {
  return useQuery<Row[]>({
    queryKey: ["team-directory", isDemo()],
    queryFn: ({ client }) => inStaffOrder(client, rpc<Row[]>("team_directory", {})),
    staleTime: 60000,
  });
}
/** Names of every profile (admins and former staff too), for showing who added or owned a record. */
export function usePeopleNames() {
  return useQuery<Row[]>({
    queryKey: ["people-names", isDemo()],
    queryFn: ({ client }) => inStaffOrder(client, rpc<Row[]>("people_names", {})),
    staleTime: 300000,
  });
}
export function useBusinessHistory(businessId: string) {
  return useQuery<Row[]>({
    queryKey: ["business-history", businessId, isDemo() ? "sample" : "live"],
    queryFn: async ({ signal }) => {
      const rows: Row[] = [];
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await supabase.from("business_history").select("*")
          .eq("business_id", businessId).order("created_at").order("id")
          .range(offset, offset + 999).abortSignal(signal);
        if (error) throw error;
        rows.push(...data);
        if (data.length < 1000) return rows;
      }
    },
    staleTime: 30000,
  });
}
export function useDirectory() {
  return useQuery<Row[]>({
    queryKey: ["directory", isDemo()],
    queryFn: ({ client }) => inStaffOrder(client, rpc<Row[]>("directory", {})),
    staleTime: 60000,
  });
}
export function useEmployeeAccountPauses() {
  return useQuery<Row[]>({
    queryKey: ["employee-account-pauses", isDemo() ? "sample" : "live"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("employee_account_pauses");
      if (error) throw error;
      return data as Row[];
    },
    staleTime: 30000,
  });
}
export async function command(
  action: string,
  payload: Row,
  key: string = randomUUID(),
  signal?: AbortSignal,
): Promise<Row> {
  if (["end_meeting", "cancel_meeting", "restart_meeting"].includes(action)) {
    const { data, error } = await supabase.functions.invoke("meet-room", {
      body: { action, meeting_id: payload.id, key },
      signal,
    });
    if (error) {
      const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
      throw new Error(body?.error || "REQUEST_FAILED");
    }
    return data || {};
  }
  const request = supabase.rpc("app_command", {
    p_action: action,
    p_payload: payload,
    p_key: key,
  });
  const { data, error } = await (signal
    ? request.abortSignal(signal)
    : request);
  if (error) throw error;
  return data || {};
}
export async function serverCommand<T = Row>(
  action: string,
  payload: Row,
): Promise<T> {
  const { data, error } = await supabase.functions.invoke("operations", {
    body: { action, payload },
  });
  if (error) {
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(body?.error || "REQUEST_FAILED");
  }
  if (data?.error) throw new Error(data.error);
  return data;
}
const QUIET_ACTIONS = new Set(["ensure_cycle", "calculate_statement", "check_duplicate", "read_business_thread", "send_business_thread_message"]);

// Include related summaries and detail queries, while keeping unrelated domains fresh.
function invalidateCommand(cache: ReturnType<typeof useQueryClient>, action: string) {
  if (["calculate_statement", "check_duplicate"].includes(action)) return;
  const keys = new Set(["notes"]);
  const tables = new Set(["notifications"]);
  const add = (names: string) => names.split(" ").forEach((name) => tables.add(name));
  if (/appointment|meeting/.test(action)) {
    add("appointments appointment_outcomes meetings meeting_invitees meeting_notes meeting_chat meeting_comments meeting_media meeting_parts meeting_recordings meeting_sessions");
  }
  if (/business|merchant|shipping|packaging|duplicate|comment|appointment|reassign|work_list|daily_list|filter|visibility|transfer|added_by|rename_status/.test(action)) {
    add("business_records contact_numbers business_comments business_list_meta shipping_companies shipping_offers packaging_suppliers packaging_products packaging_prices work_list_items daily_list_items business_thread_messages business_threads workspace_actions duplicate_reviews business_status_changes business_links business_photos business_voice_notes admin_filter_members target_credits status_filter_visibility employee_filter_visibility admin_filters");
    for (const key of ["business-history", "business-timeline", "merchant-tab-counts", "saved-filters", "work-list-progress", "credit-business-details"]) keys.add(key);
    keys.add("work-activity");
  }
  if (/rating|star|attendance|adjustment|advance|compensation|salary|pay|statement|credit|cycle|received|request|training|employment|start_date|level|settlement/.test(action)) {
    add("work_cycles employees employee_training_periods statements target_credits approval_requests daily_ratings rating_reviews attendance_records employee_adjustments employee_cycle_terms compensation_rules statement_items advances payments financial_obligations");
    for (const key of ["rating-summary", "advances", "advance-limit", "advance-cycles", "staff-in-training", "dashboard-performance", "credit-business-details"]) keys.add(key);
    add("settlements");
    keys.add("estimate");
  }
  if (/expense|subscription|payment|transfer/.test(action)) add("expenses subscriptions subscription_occurrences payments financial_obligations settlements transfer_items transfer_requests");
  if (/profile|user|employee|employment|job_title|team|request|level/.test(action)) {
    add("profiles employees teams team_memberships job_titles manager_permissions identity_documents");
    for (const key of ["team", "directory", "team-directory", "people-names", "employee-account-pauses", "job-titles", "team-profile", "staff-identity", "profile-addresses"]) keys.add(key);
  }
  if (/setting|lookup/.test(action)) add("system_settings lookup_values");
  if (/job/.test(action)) add("job_queue");
  if (/request|payment|received/.test(action)) add("payout_methods employee_notes employee_note_files");
  if (/appointment|meeting|work_list|business/.test(action)) add("appointments meetings");
  if (/meeting/.test(action)) { keys.add("meeting-media"); keys.add("meeting-recording"); }
  if (/shipping/.test(action)) add("shipping_coverage");
  if (/credit|business|merchant/.test(action)) keys.add("estimate");
  if (/thread/.test(action)) keys.add("business-thread");
  if (/payout|request/.test(action)) { keys.add("payout-methods"); add("payout_methods"); }
  void cache.invalidateQueries({ predicate: ({ queryKey: [root, table] }) =>
    keys.has(String(root)) || (root === "rows" && (table === 'audit_logs' || tables.has(String(table)))) });
}

export function useCommand() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: ({
      action,
      payload,
      key,
    }: {
      action: string;
      payload: Row;
      key?: string;
    }) => command(action, payload, key),
    onSuccess: (_data, { action }) => {
      invalidateCommand(cache, action);
      // Opening a cycle or running a calculation saves nothing the user typed.
      if (!QUIET_ACTIONS.has(action)) toast(i18n.t("Saved successfully"));
    },
    onError: (e) => toast(errorText(e)),
  });
}

/** The primary administrator (the owner account): never disabled, no attendance or salary. */
export function usePrimaryAdmin(): string | undefined {
  const { data = [] } = useRows("system_settings");
  const value = data.find((x) => x.key === "primary_admin")?.value;
  return typeof value === "string" ? value : undefined;
}

export async function rpc<T>(name: string, args: Row): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data as T;
}
export function useRatingSummary(cycleId?: string) {
  return useQuery({
    queryKey: ["rating-summary", cycleId, isDemo()],
    queryFn: () => rpc<RatingSummary[]>("rating_cycle_summary", { p_cycle: cycleId }),
    enabled: !!cycleId, staleTime: 30000,
  });
}
export function useRatingMutation() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: ({ name, args }: { name: string; args: Row }) => rpc(name, args),
    onSuccess: () => {
      invalidateCommand(cache, 'rating');
      toast(i18n.t("Saved successfully"));
    },
    onError: (error) => toast(errorText(error)),
  });
}

/**
 * Permanent merchant deletion (administrators only). The database removes the records and
 * reports the stored files; this then removes those voice notes and photos from storage.
 * Merchants that counted toward a target are kept and reported as skipped.
 */
export async function deleteMerchants(args: { ids?: string[]; allArchived?: boolean }) {
  const result = await rpc<{ deleted: number; skipped: number; voice_paths: string[]; photo_paths: string[] }>(
    "delete_merchants", { p_ids: args.ids ?? null, p_all_archived: !!args.allArchived });
  if (!isDemo()) {
    for (const [bucket, paths] of [["voice-notes", result.voice_paths], ["merchant-photos", result.photo_paths]] as const) {
      for (let i = 0; i < (paths?.length || 0); i += 100) {
        // A file left behind is harmless; the records are already gone.
        await supabase.storage.from(bucket).remove(paths.slice(i, i + 100)).catch(() => undefined);
      }
    }
  }
  return result;
}
export function useDeleteMerchants() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: deleteMerchants,
    onSuccess: (result) => {
      invalidateCommand(cache, 'delete_merchants');
      toast(i18n.t("{{count}} merchants deleted permanently", { count: result.deleted }));
      if (result.skipped) toast(i18n.t("{{count}} merchants were kept because they count toward a target. Archive them instead.", { count: result.skipped }));
    },
    onError: (e) => toast(errorText(e)),
  });
}
