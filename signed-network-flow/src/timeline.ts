import { EDGES, REPORTERS, seriesId, type Edge, type Reporter } from "./network.ts";

type Values = Partial<Record<string, number | null>>;
export type ExchangeSource = {
  interval_minutes: number;
  reporters: Partial<Record<Reporter, readonly { timestamp: string; values: Values }[]>>;
};

export const MINUTE_MS = 60_000;
export const WALL_MS_PER_INTERVAL = 2_500;

export function compileTimeline(source: ExchangeSource) {
  const slots = new Map<number, Partial<Record<Reporter, Values>>>();
  for (const { country } of REPORTERS) {
    for (const { timestamp, values } of source.reporters[country] ?? []) {
      const start = Date.parse(timestamp);
      if (!Number.isFinite(start)) continue;
      if (!slots.has(start)) slots.set(start, {});
      slots.get(start)![country] = values;
    }
  }
  return [...slots].sort(([a], [b]) => a - b).map(([start, values]) => {
    return { start, end: start + source.interval_minutes * MINUTE_MS, values };
  });
}

export function flowReading(sourceImportGW: number | null | undefined, atFrom = true) {
  if (sourceImportGW == null || !Number.isFinite(sourceImportGW)) {
    return { sourceImportGW: null, forwardGW: null, kind: "missing" } as const;
  }
  if (sourceImportGW === 0) {
    return { sourceImportGW: 0, forwardGW: 0, kind: "zero" } as const;
  }
  const forwardGW = atFrom ? -sourceImportGW : sourceImportGW;
  return {
    sourceImportGW,
    forwardGW,
    kind: forwardGW < 0 ? "inward" : "outward",
  } as const;
}

export type Reading = ReturnType<typeof flowReading>;

function borderReading(edge: Edge, values: Partial<Record<Reporter, Values>> | undefined) {
  for (const { country, node } of REPORTERS) {
    if (node !== edge.from && node !== edge.to) continue;
    const atFrom = node === edge.from;
    const reading = flowReading(values?.[country]?.[seriesId(atFrom ? edge.to : edge.from)], atFrom);
    if (reading.kind !== "missing") return { reading, reporter: country };
  }
  return { reading: flowReading(null), reporter: null };
}

export function frameAt(timeline: ReturnType<typeof compileTimeline>, time: number) {
  const interval = timeline.find(({ start, end }) => start <= time && time < end);
  return {
    interval,
    links: EDGES.map((edge) => ({
      edge,
      ...borderReading(edge, interval?.values),
    })),
  };
}
