import type { Row } from "./domain";

export function accountPausedOn(pauses: Row[], profileId: string, day: string) {
  return pauses.some((pause) => pause.profile_id === profileId && pause.starts_on <= day &&
    (!pause.resumes_on || pause.resumes_on > day));
}

export function accountPauseOverlaps(pauses: Row[], profileId: string, startsOn: string, endsOn: string) {
  return pauses.some((pause) => pause.profile_id === profileId && pause.starts_on <= endsOn &&
    (!pause.resumes_on || pause.resumes_on > startsOn));
}
