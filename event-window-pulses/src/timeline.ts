export type EventRecord = {
  id: string;
  network: string;
  type: string;
  magnitude: number;
  magnitude_type: string;
  occurred_ms: number;
  updated_ms: number;
  longitude: number;
  latitude: number;
  depth_km: number;
};

// excerpt:start
export const PULSE_MS = 140_000;
export const RIPPLE_DELAYS = [0, .24] as const;

export function eventsAt<T extends Pick<EventRecord, "occurred_ms">>(
  events: readonly T[], time: number, windowMs: number | null,
) {
  return events.flatMap((event) => {
    const age = time - event.occurred_ms;
    const eligible = age >= 0 && (windowMs === null || age < windowMs);
    if (!eligible) return [];
    return [{ event, pulseProgress: age < PULSE_MS ? age / PULSE_MS : null }];
  });
}

export function rippleFrame(progress: number | null, delay: number) {
  if (progress === null || progress < delay || progress >= 1) return null;
  const remaining = (1 - progress) / (1 - delay);
  return { spread: 1 - remaining ** 1.5, opacity: .9 * remaining };
}
// excerpt:end

export function advanceReplay(time: number, elapsedMs: number, rate: number, end: number) {
  return Math.min(end, time + Math.max(0, elapsedMs) * rate);
}

export function depthZ(km: number) {
  return -km * 1000;
}

export function markerSize(magnitude: number) {
  return 7 + Math.max(0, magnitude - 4) * 5;
}
