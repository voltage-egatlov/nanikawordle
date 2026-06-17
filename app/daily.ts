import { ANSWERS } from "./words";

const EASTERN_TZ = "America/New_York";

// The day Wordle launched — used so the puzzle number lines up roughly with
// the real game. (Our word order differs, so the number is cosmetic.)
const EPOCH_DAY = Math.floor(Date.UTC(2021, 5, 19) / 86_400_000);

// Calendar day number (days since 1970) for the given instant, in Eastern time.
export function easternDayNumber(now: Date = new Date()): number {
  const ymd = new Intl.DateTimeFormat("en-CA", {
    timeZone: EASTERN_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const [y, m, d] = ymd.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

export function puzzleNumber(dayNumber: number): number {
  return dayNumber - EPOCH_DAY + 1;
}

// Deterministic word of the day — everyone gets the same word on the same date.
export function answerForDay(dayNumber: number): string {
  const idx = ((dayNumber % ANSWERS.length) + ANSWERS.length) % ANSWERS.length;
  return ANSWERS[idx];
}

// Seconds remaining until the next midnight in Eastern time.
export function secondsUntilNextEasternMidnight(now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: EASTERN_TZ,
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const secondsIntoDay = get("hour") * 3600 + get("minute") * 60 + get("second");
  return 86_400 - secondsIntoDay;
}

export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${pad(sec)}`;
}

export function easternDateLabel(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: EASTERN_TZ,
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(now);
}
