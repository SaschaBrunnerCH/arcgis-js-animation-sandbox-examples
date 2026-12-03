export type Position = { longitude: number; latitude: number };
export type Observation = Position & { id: string; observedAt: number; atStop?: true };
export type Vehicle = { observation: Observation; reportedFresh: boolean };
export type Snapshot = {
  kind: "empty" | "stale" | "observed";
  vehicles: ReadonlyMap<string, Vehicle>;
  acceptedAt: ReadonlyMap<string, number>;
};
export const emptySnapshot: Snapshot = { kind: "empty", vehicles: new Map(), acceptedAt: new Map() };

export const POLL_MS = 15_000;
export const FRESH_MS = 90_000;
export const TWEEN_MS = 850;
export const MAX_VEHICLES = 64;
const MAX_RECENT_IDS = MAX_VEHICLES * 2;

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const within = (value: unknown, limit: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= limit;
const timestamp = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/u;

export function parseVehicles(payload: unknown): ReadonlyMap<string, Observation> {
  if (!isObject(payload) || !Array.isArray(payload.data) || "errors" in payload) {
    throw new Error("Expected an MBTA Vehicles JSON:API collection.");
  }
  const observations = new Map<string, Observation>();
  let hasVehicleResource = false;
  for (const resource of payload.data) {
    if (!isObject(resource) || resource.type !== "vehicle" ||
        typeof resource.id !== "string" || !resource.id.trim() || !isObject(resource.attributes)) continue;
    const { latitude, longitude, updated_at, current_status } = resource.attributes;
    const observedAt = typeof updated_at === "string" && timestamp.test(updated_at) ? Date.parse(updated_at) : NaN;
    if ((!within(latitude, 90) && latitude !== null) || (!within(longitude, 180) && longitude !== null) ||
        (!Number.isFinite(observedAt) && updated_at !== null)) continue;
    hasVehicleResource = true;
    if (latitude !== null && longitude !== null && updated_at !== null &&
        observedAt > (observations.get(resource.id)?.observedAt ?? -Infinity)) {
      observations.set(resource.id, {
        id: resource.id, latitude, longitude, observedAt, ...(current_status === "STOPPED_AT" && { atStop: true }),
      });
    }
  }
  if (payload.data.length && !hasVehicleResource) throw new Error("MBTA Vehicles JSON:API collection has no valid vehicle resources.");
  return observations;
}

export function isFresh(observedAt: number, now: number): boolean {
  return observedAt >= now - FRESH_MS && observedAt <= now + 10_000;
}

// excerpt:start
export function reconcileVehicles(previous: Snapshot, observations: ReadonlyMap<string, Observation>, now: number): Snapshot {
  if (!observations.size) return { ...previous, kind: "empty", vehicles: new Map() };
  const fresh = [...observations.values()].filter(report => isFresh(report.observedAt, now));
  if (!fresh.length) return { ...previous, kind: "stale" };

  const vehicles = new Map<string, Vehicle>();
  const acceptedAt = new Map(previous.acceptedAt);
  for (const report of fresh) {
    if (vehicles.size === MAX_VEHICLES) break;
    const last = previous.vehicles.get(report.id)?.observation;
    // A repeat or out-of-order report cannot rewind or resurrect a marker.
    if (!last && report.observedAt <= (acceptedAt.get(report.id) ?? -Infinity)) continue;
    const observation = last && last.observedAt >= report.observedAt ? last : report;
    vehicles.set(report.id, { observation, reportedFresh: true });
  }
  for (const [id, last] of previous.vehicles) {
    if (vehicles.size === MAX_VEHICLES) break;
    if (observations.has(id) && !vehicles.has(id)) vehicles.set(id, { ...last, reportedFresh: false });
  }
  for (const [id, { observation }] of vehicles) {
    acceptedAt.delete(id);
    acceptedAt.set(id, observation.observedAt);
  }
  for (const id of acceptedAt.keys()) {
    if (acceptedAt.size <= MAX_RECENT_IDS) break;
    acceptedAt.delete(id);
  }
  return { kind: vehicles.size ? "observed" : "empty", vehicles, acceptedAt };
}

export function easePosition(from: Position, to: Position, elapsedMs: number): Position {
  if (elapsedMs <= 0) return from;
  if (elapsedMs >= TWEEN_MS) return to;
  const t = elapsedMs / TWEEN_MS;
  const fraction = t * t * (3 - 2 * t);
  return {
    longitude: from.longitude + (to.longitude - from.longitude) * fraction,
    latitude: from.latitude + (to.latitude - from.latitude) * fraction,
  };
}
// excerpt:end

export function retryDelay(retryAfter: string | null, streak: number, now: number): number {
  const fallback = Math.min(120_000, POLL_MS * 2 ** streak);
  if (!retryAfter) return fallback;
  const seconds = /^\d+$/u.test(retryAfter) ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - now;
  return Number.isFinite(seconds) ? Math.max(fallback, seconds) : fallback;
}
