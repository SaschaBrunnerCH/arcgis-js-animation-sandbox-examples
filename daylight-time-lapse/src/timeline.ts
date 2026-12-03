const START_UTC_MS = Date.parse("2026-06-21T07:30:00Z");
export const LAST_MINUTE = 600;
export const SWEEP_MS = 4_000;
export const PRESETS = { morning: 0, noon: 300, evening: LAST_MINUTE } as const;

const utcClock = formatter("UTC");

function clampMinute(minute: number) {
  return Math.max(0, Math.min(LAST_MINUTE, minute));
}

export function sunDate(minute: number) {
  return new Date(START_UTC_MS + Math.round(clampMinute(minute)) * 60_000);
}

export function advanceMinute(startMinute: number, elapsedMs: number) {
  return clampMinute(startMinute + Math.max(0, elapsedMs) / SWEEP_MS * LAST_MINUTE);
}

function formatter(timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    hourCycle: "h23",
    minute: "2-digit",
    timeZone,
    timeZoneName: "short",
  });
}

export function clockLabel(instant: Date, timeZone = "UTC") {
  return (timeZone === "UTC" ? utcClock : formatter(timeZone)).format(instant);
}
