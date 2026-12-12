export type Channel = "email" | "whatsapp" | "sms";
export function notificationEnabled(channel: Channel, override?: boolean | null, global?: boolean | null) {
  return override ?? global ?? (channel === "email");
}
export function normalizeRecoveryAnswer(answer: string) {
  return answer.toLowerCase().replace(/[\u064b-\u065f\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660))
    .replace(/\s+/g, " ").trim();
}
export function greetingByHour(hour: number) {
  return hour >= 5 && hour < 12 ? "Good morning, {{name}}" : "Good evening, {{name}}";
}
export function cairoGreeting(date = new Date()) {
  return greetingByHour(Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Cairo", hour: "numeric", hourCycle: "h23" }).format(date)));
}
/** Both surfaces share direction, width and browser RTL scroll model, so signed offsets copy unchanged. */
export function syncedScrollLeft(left: number, max: number) {
  return Math.sign(left) * Math.min(Math.abs(left), Math.max(0, max));
}
export const recoveryQuestions = [
  "What was the name of your first school?",
  "In which city were you born?",
  "What was the name of your childhood best friend?",
  "What was the first company you worked for?",
  "What was the name of your first pet?",
  "What was your favorite childhood food?",
];
