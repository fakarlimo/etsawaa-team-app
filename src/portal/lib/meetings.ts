import type { Row } from "./domain";

/** Minutes before the start when everyone else may join; the host may open earlier. */
export const JOIN_EARLY_MINUTES = 15;
/** How long after the planned end the room stays joinable. */
export const JOIN_GRACE_MINUTES = 15;

export type MeetingState = "coming" | "live" | "on_hold" | "past" | "cancelled";

export function meetingState(m: Row, now = Date.now()): MeetingState {
  if (m.status === "cancelled") return "cancelled";
  if (m.status === "live") return "live";
  // Empty for 30 minutes: paused, and joining opens it again (it ends by itself after 12 hours).
  if (m.status === "on_hold") return "on_hold";
  if (m.status === "ended") return "past";
  const start = Date.parse(m.starts_at);
  const end = start + Number(m.duration_minutes || 30) * 60000;
  if (now > end + JOIN_GRACE_MINUTES * 60000) return "past";
  return "coming";
}

/** Hosts and administrators open the room early; colleagues from 15 minutes before. */
export function canJoinMeeting(m: Row, options: { host: boolean; admin: boolean; now?: number }) {
  const now = options.now ?? Date.now();
  const start = Date.parse(m.starts_at);
  const end = start + Number(m.duration_minutes || 30) * 60000;
  if (m.status === "on_hold") return true;
  if (!["scheduled", "live"].includes(m.status)) return false;
  if (now > end + JOIN_GRACE_MINUTES * 60000) return false;
  if (m.status === "live" || options.host || options.admin) return true;
  return now >= start - JOIN_EARLY_MINUTES * 60000;
}

/** How long until the start, as a count and its unit, for the time-left badge. */
export function untilParts(startsAt: string, now = Date.now()): { unit: "minutes" | "hours" | "days" | "now"; count: number } {
  const diff = Date.parse(startsAt) - now;
  if (diff <= 0) return { unit: "now", count: 0 };
  const minutes = Math.round(diff / 60000);
  if (minutes < 60) return { unit: "minutes", count: minutes };
  const hours = Math.round(minutes / 60);
  if (hours < 24) return { unit: "hours", count: hours };
  return { unit: "days", count: Math.round(hours / 24) };
}

/** Seconds a person spent in the meeting, summing every session. */
export function attendanceSeconds(sessions: Row[], profileId: string, now = Date.now()) {
  return sessions
    .filter((s) => s.profile_id === profileId)
    .reduce((total, s) => total + Math.max(0, ((s.left_at ? Date.parse(s.left_at) : now) - Date.parse(s.joined_at)) / 1000), 0);
}

/** One line per invitee: total time, and whether they never joined. */
export function attendanceSummary(invitees: Row[], sessions: Row[], now = Date.now()) {
  return invitees.map((person) => {
    const seconds = attendanceSeconds(sessions, person.profile_id, now);
    return { profile_id: String(person.profile_id), role: String(person.role || "member"), seconds, joined: seconds > 0 };
  });
}

/** "12:04" for a number of seconds. */
export function clockText(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** "10:42 am" for a timestamp, in Cairo time and the page language. */
export function timeText(value: string, locale = "en") {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    timeZone: "Africa/Cairo", hour: "numeric", minute: "2-digit", hourCycle: "h12",
  }).format(new Date(value));
}

/** The sessions of one person, joined and left, oldest first. */
export function personSessions(sessions: Row[], profileId: string) {
  return sessions.filter((s) => s.profile_id === profileId).sort((a, b) => a.joined_at.localeCompare(b.joined_at));
}

/** The host of a meeting is its creator (invitees rows also carry a host role). */
export function isMeetingHost(meeting: Row, userId?: string | null) {
  return !!userId && meeting.created_by === userId;
}

/** The meetings a person may open: their own or an invite, admins see all. */
export function visibleMeetings(meetings: Row[], invites: Row[], userId: string, admin: boolean) {
  if (admin) return meetings;
  return meetings.filter((m) => invites.some((i) => i.meeting_id === m.id && i.profile_id === userId));
}

/** Recording label for the list and page. */
export function recordingText(status: string) {
  return status === "ready" ? "Recording ready"
    : status === "failed" ? "Recording failed"
      : status === "recording" ? "Recording now"
        : status === "composing" ? "Recording is being joined"
          : status === "pending" ? "Recording will start with the meeting"
            : "Recording is being prepared";
}

/**
 * An administrator who is not invited and did not book the meeting joins silently: hidden
 * from everyone, watch and listen only, and only while it is live (same rule as meet-token).
 */
export function silentWatcher(m: Row, invites: Row[], me?: { id?: string; role?: string } | null) {
  if (!me?.id || me.role !== "administrator" || m.created_by === me.id) return false;
  return !invites.some((i) => i.meeting_id === m.id && i.profile_id === me.id);
}

/** True while the meeting's latest part is open, i.e. someone can be in the room (website f31f11a).
 * A silent watcher never opens a room, so it can only join while this is true. */
export function meetingRoomOpen(meetingId: string, parts: Row[]) {
  const mine = parts.filter((p) => p.meeting_id === meetingId);
  if (!mine.length) return false;
  const latest = mine.reduce((a, b) => (b.part_no > a.part_no ? b : a));
  return !latest.ended_at;
}
