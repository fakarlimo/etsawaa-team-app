import { normalizePhone } from "./phone";

export const payoutProviders = {
  vodafone_cash: "Vodafone Cash", etisalat_cash: "Etisalat Cash", we_pay: "WE Pay",
  orange_cash: "Orange Cash", other: "Other wallet",
} as const;
export type PayoutMethod = {
  id?: string; profile_id?: string; slot: "primary" | "backup"; kind: "wallet" | "instapay";
  provider: string | null; account: string; holder_name: string;
};
export function walletPhone(value: string): string {
  const normalized = normalizePhone(value);
  return normalized.startsWith("+20") ? `0${normalized.slice(3)}` : normalized;
}
/** Egyptian mobile prefix decides the wallet: 010 Vodafone, 011 Etisalat (e&), 012 Orange, 015 WE. */
export function detectProvider(value: string): keyof typeof payoutProviders | null {
  const phone = walletPhone(value);
  return ({ "010": "vodafone_cash", "011": "etisalat_cash", "012": "orange_cash", "015": "we_pay" } as const)[phone.slice(0, 3) as "010"] ?? null;
}
export function payoutName(method: Pick<PayoutMethod, "kind" | "provider">): string {
  return method.kind === "instapay" ? "InstaPay" : payoutProviders[method.provider as keyof typeof payoutProviders] || "Other wallet";
}
export function validatePayout(input: PayoutMethod): PayoutMethod {
  const method = { ...input, account: input.account.trim(), holder_name: input.holder_name.trim() };
  if (!["primary", "backup"].includes(method.slot) || !["wallet", "instapay"].includes(method.kind)) throw new Error("INVALID_INPUT");
  if (method.holder_name.length < 2 || method.holder_name.length > 80) throw new Error("PAYOUT_HOLDER");
  const phone = walletPhone(method.account);
  if (method.kind === "wallet") {
    if (!/^01[0125]\d{8}$/.test(phone)) throw new Error("PAYOUT_PHONE");
    method.account = phone;
    method.provider = detectProvider(phone);
  } else {
    method.provider = null;
    if (/^01[0125]\d{8}$/.test(phone)) method.account = phone;
    else if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*@instapay$/i.test(method.account)) throw new Error("PAYOUT_INSTAPAY");
    if (method.account.length < 3 || method.account.length > 60) throw new Error("PAYOUT_INSTAPAY");
  }
  return method;
}
export const receiptTypes: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };
export function validateReceipt(file: Pick<File, "type" | "size">) {
  if (!receiptTypes[file.type] || file.size <= 0 || file.size > 10 * 1024 * 1024) throw new Error("RECEIPT_FILE");
}
