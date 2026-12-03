import { MAX_VEHICLES } from "./vehicles.ts";
import type { Observation, Position, Snapshot } from "./vehicles.ts";

const RETENTION_MS = 180_000;
const MAX_REPORTS = 16;
const MAX_TRACKS = MAX_VEHICLES * 2;
const MAX_GAP_MS = 45_000;
const HOLD_MS = 30_000;
const TRAIL_MS = 60_000;

type BufferedReport = Observation & { breakBefore: boolean };
type Track = { reports: BufferedReport[]; omittedAt?: number };
type BufferedPosition = {
  position: Position;
  observedAt: number;
  state: "observed" | "interpolated" | "last-known";
  atStop?: true;
};
type GapReason = "waiting" | "omission-gap" | "time-gap";
type TrackSample = {
  marker?: BufferedPosition;
  hasSegment?: boolean;
  moving?: boolean;
  nextChangeAt?: number;
  gap?: GapReason;
};

const connects = (before: BufferedReport, after: BufferedReport) =>
  !after.breakBefore && after.observedAt - before.observedAt <= MAX_GAP_MS;

// excerpt:start
function sampleTrack(reports: BufferedReport[], playhead: number, now: number, step: boolean): TrackSample {
  const index = reports.findLastIndex(report => report.observedAt <= Math.min(playhead, now));
  const next = reports[index + 1];
  const after = next && next.observedAt <= now ? next : undefined;
  if (index < 0) return { nextChangeAt: after?.observedAt };

  const before = reports[index];
  const connected = after && connects(before, after);
  const observedAt = before.observedAt;
  const age = playhead - observedAt;
  if (connected) {
    const moving = !step && (after.longitude !== before.longitude || after.latitude !== before.latitude);
    const fraction = age / (after.observedAt - observedAt);
    const position = moving && age > 0 ? {
      longitude: before.longitude + (after.longitude - before.longitude) * fraction,
      latitude: before.latitude + (after.latitude - before.latitude) * fraction,
    } : before;
    return {
      marker: {
        position, observedAt, state: moving && age > 0 ? "interpolated" : "observed",
        ...(before.atStop && { atStop: true }),
      },
      hasSegment: true,
      moving,
      nextChangeAt: after.observedAt,
    };
  }

  const gap = after ? after.breakBefore ? "omission-gap" : "time-gap" : "waiting";
  if (age >= HOLD_MS) return { nextChangeAt: after?.observedAt, gap };
  return {
    marker: {
      position: before, observedAt, state: age === 0 ? "observed" : "last-known",
      ...(age === 0 && before.atStop && { atStop: true }),
    },
    nextChangeAt: Math.min(age === 0 ? observedAt + 1 : observedAt + HOLD_MS, after?.observedAt ?? Infinity),
    gap,
  };
}
// excerpt:end

export class VehicleBuffer {
  private readonly tracks = new Map<string, Track>();

  record(snapshot: Snapshot, received: ReadonlyMap<string, Observation>, now: number) {
    this.prune(now);
    for (const [id, track] of this.tracks) {
      if (!received.has(id)) track.omittedAt = now;
    }
    if (snapshot.kind !== "observed") return;
    for (const [id, { observation, reportedFresh }] of snapshot.vehicles) {
      // Reconciliation retains the incoming object only when it accepts that report.
      if (!reportedFresh || observation !== received.get(id)) continue;
      const track: Track = this.tracks.get(id) ?? { reports: [] };
      if (observation.observedAt <= (track.reports.at(-1)?.observedAt ?? -Infinity)) continue;
      if (track.omittedAt !== undefined && observation.observedAt < track.omittedAt) continue;
      const breakBefore = track.omittedAt !== undefined;
      track.reports.push({ ...observation, breakBefore });
      if (track.reports.length > MAX_REPORTS) track.reports.shift();
      if (breakBefore) track.omittedAt = undefined;
      this.tracks.delete(id);
      this.tracks.set(id, track);
    }
    for (const id of this.tracks.keys()) {
      if (this.tracks.size <= MAX_TRACKS) break;
      this.tracks.delete(id);
    }
  }

  prune(now: number) {
    for (const [id, track] of this.tracks) {
      while (track.reports[0]?.observedAt < now - RETENTION_MS) track.reports.shift();
      if (!track.reports.length) this.tracks.delete(id);
    }
  }

  sample(playhead: number, now: number, step = false) {
    const markers = new Map<string, BufferedPosition>();
    let hasSegment = false;
    let moving = false;
    let nextChangeAt = Infinity;
    for (const [id, { reports }] of this.tracks) {
      const sample = sampleTrack(reports, playhead, now, step);
      if (sample.marker) markers.set(id, sample.marker);
      hasSegment ||= Boolean(sample.hasSegment);
      moving ||= Boolean(sample.moving);
      nextChangeAt = Math.min(nextChangeAt, sample.nextChangeAt ?? Infinity);
    }
    return { markers, hasSegment, moving, nextChangeAt };
  }

  nextSegmentStart(playhead: number, now: number): number | undefined {
    let start: number | undefined;
    for (const { reports } of this.tracks.values()) {
      for (let i = 1; i < reports.length; i++) {
        const before = reports[i - 1];
        const after = reports[i];
        if (after.observedAt > now || (start !== undefined && before.observedAt >= start)) break;
        if (before.observedAt <= playhead || !connects(before, after)) continue;
        start = before.observedAt;
        break;
      }
    }
    return start;
  }

  recentTrail(id: string, anchorAt: number, time: number): Position[] {
    const reports = this.tracks.get(id)?.reports;
    if (!reports || anchorAt > time || anchorAt < time - TRAIL_MS) return [];
    const end = reports.findLastIndex(report => report.observedAt === anchorAt);
    if (end < 0) return [];
    let start = end;
    while (start > 0 && reports[start - 1].observedAt >= time - TRAIL_MS &&
      connects(reports[start - 1], reports[start])) start--;
    return reports.slice(start, end + 1);
  }

  inspectQueue(playhead: number, now: number) {
    const queued: number[] = [];
    const gaps = new Map<string, GapReason | "missing">();
    let busCount = 0;
    for (const [id, { reports, omittedAt }] of this.tracks) {
      const before = queued.length;
      for (const { observedAt } of reports) {
        if (playhead < observedAt && observedAt <= now) queued.push(observedAt);
      }
      if (queued.length > before) busCount++;
      const missing = omittedAt !== undefined || reports.some(report => report.observedAt > now && report.breakBefore);
      const gap = missing ? "missing" : sampleTrack(reports, playhead, now, true).gap;
      if (gap) gaps.set(id, gap);
    }
    return { queued: queued.sort((a, b) => a - b), busCount, gaps };
  }
}
