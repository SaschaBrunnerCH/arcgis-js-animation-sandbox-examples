import { deepEqual, equal, throws } from "node:assert/strict";
import { test } from "node:test";
import { easePosition, emptySnapshot, FRESH_MS, isFresh, MAX_VEHICLES, parseVehicles, reconcileVehicles, retryDelay, TWEEN_MS } from "../src/vehicles.ts";

const now = Date.parse("2026-12-03T05:30:00Z");
const resource = (id: string, secondsAgo: number, longitude = -71.09) => ({
  id, type: "vehicle",
  attributes: { latitude: 42.35, longitude, updated_at: new Date(now - secondsAgo * 1000).toISOString() },
});
const reports = (...data: unknown[]) => parseVehicles({ data });
const initial = () => reconcileVehicles(emptySnapshot, reports(resource("A", 12)), now);

test("the JSON:API parser ignores invalid records and keeps the newest report per ID", () => {
  const offsetTime = "2026-12-03T00:29:55-05:00";
  const newest = resource("A", 5, -71.08);
  const result = reports(
    null,
    resource("A", 10),
    resource(" ", 0),
    resource("B", 0, Infinity),
    resource("C", 0, -181),
    { ...resource("D", 0), type: "trip" },
    { ...resource("E", 0), attributes: { latitude: 92, longitude: 0, updated_at: offsetTime } },
    { ...resource("F", 0), attributes: { latitude: "42.35", longitude: 0, updated_at: offsetTime } },
    { ...resource("G", 0), attributes: { latitude: 0, longitude: 0, updated_at: "invalid" } },
    { ...newest, attributes: { ...newest.attributes, updated_at: offsetTime } },
    resource("A", 6),
  );
  deepEqual([...result.values()], [{ id: "A", longitude: -71.08, latitude: 42.35, observedAt: now - 5_000 }]);
});

test("only STOPPED_AT identifies a bus at a transit stop", () => {
  const data = ["STOPPED_AT", "INCOMING_AT", "IN_TRANSIT_TO", null, "unknown"].map((current_status, index) => {
    const vehicle = resource(String(index), 0);
    return { ...vehicle, attributes: { ...vehicle.attributes, current_status } };
  });
  deepEqual([...reports(...data).values()].map(report => report.atStop), [true, undefined, undefined, undefined, undefined]);
});

test("empty or explicitly unavailable observations clear markers, unlike a wholly malformed collection", () => {
  const previous = initial();
  const unavailable = resource("A", 0);
  for (const data of [
    reports(),
    reports(null, { ...unavailable, attributes: { ...unavailable.attributes, longitude: null } }),
    reports({ ...unavailable, attributes: { ...unavailable.attributes, updated_at: null } }),
  ]) {
    const snapshot = reconcileVehicles(previous, data, now);
    equal(snapshot.kind, "empty");
    equal(snapshot.vehicles.size, 0);
  }
  for (const payload of [
    null, { data: {} }, { data: [null] }, { data: [resource("A", 0, NaN)] },
    { data: [{ ...unavailable, attributes: {} }] }, { errors: [{ code: "rate_limit" }] }, { data: [], errors: [] },
  ]) {
    throws(() => parseVehicles(payload), /JSON:API collection/);
  }
});

test("newer reports advance a vehicle and repeats or older reports do not rewind it", () => {
  const previous = initial();
  const newer = reconcileVehicles(previous, reports(resource("A", 7, -71.07), resource("B", 2)), now);
  equal(newer.kind, "observed");
  equal(newer.vehicles.get("A")?.observation.longitude, -71.07);
  equal(newer.vehicles.get("B")?.observation.observedAt, now - 2_000);
  for (const secondsAgo of [7, 9]) {
    const next = reconcileVehicles(newer, reports(resource("A", secondsAgo, -71.15)), now);
    equal(next.vehicles.get("A")?.observation, newer.vehicles.get("A")?.observation);
    equal(next.vehicles.has("B"), false);
  }
});

test("older or duplicate reports cannot resurrect a marker omitted from a poll", () => {
  const previous = initial();
  for (const missing of [reports(), reports(resource("B", 2))]) {
    let snapshot = reconcileVehicles(previous, missing, now);
    equal(snapshot.vehicles.has("A"), false);
    for (const secondsAgo of [13, 12]) {
      snapshot = reconcileVehicles(snapshot, reports(resource("A", secondsAgo, -71.15)), now);
      equal(snapshot.vehicles.has("A"), false);
    }
    const returned = reconcileVehicles(snapshot, reports(resource("A", 11, -71.07)), now);
    equal(returned.vehicles.get("A")?.observation.longitude, -71.07);
  }
});

test("stale-only responses retain the last good set without accepting new stale positions", () => {
  const previous = initial();
  const stale = reconcileVehicles(previous, reports(resource("B", 91), resource("A", -30)), now);
  equal(stale.kind, "stale");
  equal(stale.vehicles, previous.vehicles);
  equal(isFresh(now - FRESH_MS - 1, now), false);
  equal(isFresh(now + 30_000, now), false);

  const recovered = reconcileVehicles(stale, reports(resource("A", 1, -71.06)), now);
  equal(recovered.kind, "observed");
  equal(recovered.vehicles.get("A")?.observation.longitude, -71.06);
});

test("mixed snapshots retain only relevant last known vehicles and prioritize a bounded fresh set", () => {
  const previous = initial();
  const mixed = reconcileVehicles(previous, reports(resource("A", 92), resource("B", 1), resource("C", 92)), now);
  equal(mixed.kind, "observed");
  equal(mixed.vehicles.get("A")?.observation, previous.vehicles.get("A")?.observation);
  equal(mixed.vehicles.get("A")?.reportedFresh, false);
  equal(mixed.vehicles.get("B")?.reportedFresh, true);
  equal(mixed.vehicles.has("C"), false);
  const large = reports(resource("A", 92), ...Array.from({ length: MAX_VEHICLES + 3 }, (_, i) => resource(`B${i}`, 1)));
  const bounded = reconcileVehicles(previous, large, now);
  equal(bounded.vehicles.size, MAX_VEHICLES);
  equal(bounded.vehicles.has("A"), false);
});

test("easing stays between observations and settles exactly with no extrapolation", () => {
  const start = { longitude: -71.1, latitude: 42.4 };
  const end = { longitude: -71.08, latitude: 42.37 };
  equal(easePosition(start, end, -1), start);
  const early = easePosition(start, end, TWEEN_MS / 4);
  const late = easePosition(start, end, TWEEN_MS * 3 / 4);
  equal(start.longitude < early.longitude && early.longitude < late.longitude && late.longitude < end.longitude, true);
  equal(start.latitude > early.latitude && early.latitude > late.latitude && late.latitude > end.latitude, true);
  equal(easePosition(start, end, TWEEN_MS), end);
  equal(easePosition(start, end, TWEEN_MS * 10), end);
});

test("rate limits back off without an exposed header and honor a longer Retry-After", () => {
  equal(retryDelay(null, 1, now), 30_000);
  equal(retryDelay("invalid", 2, now), 60_000);
  equal(retryDelay(null, 20, now), 120_000);
  equal(retryDelay("65", 1, now), 65_000);
  equal(retryDelay(new Date(now + 75_000).toUTCString(), 1, now), 75_000);
});
