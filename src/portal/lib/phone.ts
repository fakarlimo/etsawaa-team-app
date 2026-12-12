/**
 * Turns what people type into the international format WhatsApp and SMS need.
 * Egyptian mobiles may be typed locally (01001234567) and become +201001234567.
 * Returns "" for an empty value; other values are returned as typed (the server checks them).
 */
export function normalizePhone(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const digits = raw.replace(/[\s\-()]/g, "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  if (/^01[0125]\d{8}$/.test(digits)) return `+2${digits}`;
  if (/^00\d{10,15}$/.test(digits)) return `+${digits.slice(2)}`;
  if (/^20\d{10}$/.test(digits)) return `+${digits}`;
  return digits;
}
