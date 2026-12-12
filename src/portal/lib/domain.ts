import i18n from "./i18n";
import { z } from "zod";
export type Row = Record<string, any>;
export type Role = "administrator" | "team_leader" | "employee";
/** Supervisors have exactly the same rights as administrators. */
/** A group's name in the interface language: the English name in English when there is one, else the Arabic name. */
export const teamName = (team?: { name?: string; name_en?: string | null } | null) =>
  (i18n.language === "en" && team?.name_en) || team?.name || "";
export const isAdminRole = (role?: string | null) =>
  role === "administrator" || role === "team_leader";
export type Profile = {
  id: string;
  full_name: string;
  email: string;
  role: Role;
  active: boolean;
  language: "en" | "ar";
  theme: "light" | "dark";
  job_title?: string | null;
  job_title_id?: string | null;
  phone?: string | null;
  avatar_path?: string;
  cover_path?: string | null;
  birth_date?: string;
  site_user_id?: string | null;
  site_name?: string | null;
  site_linked_at?: string | null;
};
export const merchantStatuses = [
  "lead",
  "awaiting_response",
  "initial_approval",
  "onboarded",
  "rejected",
] as const;
export const supplierStatuses = ["best_offer", "on_hold", "rejected"] as const;
export const governorates = [
  "Cairo",
  "Giza",
  "Alexandria",
  "Dakahlia",
  "Red Sea",
  "Beheira",
  "Fayoum",
  "Gharbia",
  "Ismailia",
  "Monufia",
  "Minya",
  "Qalyubia",
  "New Valley",
  "Suez",
  "Aswan",
  "Assiut",
  "Beni Suef",
  "Port Said",
  "Damietta",
  "Sharqia",
  "South Sinai",
  "Kafr El Sheikh",
  "Matrouh",
  "Luxor",
  "Qena",
  "North Sinai",
  "Sohag",
];
export const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
export const webUrl = (v: unknown) => {
  const value = text(v);
  return value && !/^https?:\/\//i.test(value) ? `https://${value}` : value;
};
export const businessSchema = z
  .object({
    name: z.preprocess(text, z.string().min(2)),
    kind: z.enum(["merchant", "shipping", "packaging"]),
    phone: z.preprocess(text, z.string()),
    url: z.preprocess(
      webUrl,
      z.union([z.literal(""), z.url().refine((v) => /^https?:\/\//i.test(v))]),
    ),
    status: z.string(),
    store_url: z.preprocess(webUrl, z.string()),
    rejection_reason: z.preprocess(text, z.string()),
  })
  .passthrough()
  .superRefine((v, ctx) => {
    if (
      v.status === "onboarded" &&
      !/^https?:\/\/[^ /]+\/.+/.test(v.store_url || "")
    )
      ctx.addIssue({
        code: "custom",
        path: ["store_url"],
        message: "SITE_STORE_REQUIRED",
      });
    if (v.status === "rejected" && !v.rejection_reason?.trim())
      ctx.addIssue({
        code: "custom",
        path: ["rejection_reason"],
        message: "REJECTION_REASON_REQUIRED",
      });
  });
export const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
export function cycleFor(day: string, startDay = 26) {
  const date = new Date(`${day}T12:00:00Z`);
  const y = date.getUTCFullYear(),
    m = date.getUTCMonth();
  const start = new Date(
    Date.UTC(y, m - (date.getUTCDate() < startDay ? 1 : 0), startDay),
  );
  const end = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, startDay - 1),
  );
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return {
    starts_on: iso(start),
    ends_on: iso(end),
    salary_due_on: iso(
      new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 5)),
    ),
    incentive_due_on: iso(
      new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 15)),
    ),
  };
}
export function normalizePhone(value: string) {
  let n = value
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632))
    .replace(/\D/g, "");
  if (n.startsWith("00")) n = n.slice(2);
  else if (n.length >= 9 && n.length <= 11 && n.startsWith("0")) n = `2${n}`;
  return n;
}
export const normalizeUrl = (value: string) => {
  if (!value.trim()) return "";
  try {
    const u = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    const parameters = [...u.searchParams]
      .filter(
        ([key]) =>
          !/^(utm_.*|fbclid|gclid|dclid|msclkid|igshid|mc_eid|mc_cid|ref_src|ref_url)$/i.test(
            key,
          ),
      )
      .map(
        ([key, val]) => `${encodeURIComponent(key)}=${encodeURIComponent(val)}`,
      )
      .sort()
      .join("&");
    const route =
      u.hash.startsWith("#/") || u.hash.startsWith("#!/") ? u.hash : "";
    return (
      u.host.toLowerCase().replace(/^www\./, "") +
      u.pathname.replace(/\/+$/, "") +
      (parameters ? "?" + parameters : "") +
      route
    );
  } catch {
    return value.trim();
  }
};
export const money = (
  amount: number | string,
  currency = "EGP",
  locale = "en",
) =>
  new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-EG", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(Number(amount || 0));
export const dateText = (v: string | undefined, locale = "en", time = false) =>
  v
    ? new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
        timeZone: "Africa/Cairo",
        day: "numeric",
        month: "short",
        year: "numeric",
        ...(time ? { hour: "2-digit", minute: "2-digit" } : {}),
      }).format(new Date(v.length === 10 ? `${v}T12:00:00Z` : v))
    : "—";
export function canAccess(role: Role, page: string) {
  return (
    ![
      "users",
      "settings",
      "expenses",
      "subscriptions",
      "finance",
      "audit",
    ].includes(page) || isAdminRole(role)
  );
}
export function safeCsv(value: unknown) {
  if (typeof value === "number") return value;
  const s = String(value ?? "");
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}
export function comparablePrice(price: Row, product: Row) {
  const units = Number(product.units_per_pack || 1);
  return {
    value: Number(price.price) / (["Pack","Roll"].includes(product.unit)?units:1),
    unit:
      units > 1 && product.unit === "Roll"
        ? "Meter"
        : units > 1 && product.unit === "Pack"
          ? "Piece"
          : product.unit,
    signature: `${product.product_type}|${product.material}|${product.dimensions}`,
  };
}
