import assert from "node:assert/strict";
import test from "node:test";
import Polyline from "@arcgis/core/geometry/Polyline.js";
import SimpleLineSymbol from "@arcgis/core/symbols/SimpleLineSymbol.js";
import CIMSymbol from "@arcgis/core/symbols/CIMSymbol.js";
import source from "../src/energy-charts.json" with { type: "json" };
import { createLinkGraphics, drawLink } from "../src/symbols.ts";
import { compileTimeline, flowReading, frameAt } from "../src/timeline.ts";
import { REPORTERS, seriesId } from "../src/network.ts";

const timeline = compileTimeline(source);
const utc = (time: string) => Date.parse(`2025-01-02T${time}Z`);
const franceAt = (time: number) => frameAt(timeline, time).links.find(({ edge }) => edge.id === "ch:france")!;

test("the published French reading holds until the exact reversal, and a rewind restores it", () => {
  const before = franceAt(utc("07:45:00"));
  const boundary = utc("08:00:00");
  assert.deepEqual(franceAt(boundary - 1), before);
  assert.deepEqual(before.reading, { sourceImportGW: 0.429, forwardGW: -0.429, kind: "inward" });
  assert.deepEqual(franceAt(boundary).reading, { sourceImportGW: -0.052, forwardGW: 0.052, kind: "outward" });
  assert.deepEqual(franceAt(utc("07:45:00")), before);
});

test("the captured time range ends at 08:45 UTC, exclusive", () => {
  assert.equal(franceAt(utc("07:30:00") - 1).reading.kind, "missing");
  assert.equal(franceAt(utc("08:45:00") - 1).reading.forwardGW, 0.052);
  assert.equal(franceAt(utc("08:45:00")).reading.kind, "missing");
});

test("the 29 plotted interfaces cover the union of the six snapshots once", () => {
  const key = (...ids: string[]) => ids.sort().join(":");
  const expected = new Set(REPORTERS.flatMap(({ country, series }) =>
    Object.keys(source.reporters[country][0].values).filter(id => id !== "sum").map(id => key(series, id))));
  const plotted = frameAt(timeline, utc("07:45:00")).links;
  assert.equal(plotted.length, expected.size);
  assert.deepEqual(new Set(plotted.map(({ edge }) => key(seriesId(edge.from), seriesId(edge.to)))), expected);
});

test("priority uses a reported zero, falls back across the border only for missing data, and normalizes its sign", () => {
  const timestamp = "2025-01-02T08:45:00+01:00";
  const readings = (france: number | null, switzerland: number | null) => {
    const frozen = compileTimeline({ interval_minutes: 15, reporters: {
      ch: [{ timestamp, values: { france } }],
      fr: [{ timestamp, values: { switzerland } }],
    } });
    return frameAt(frozen, utc("07:45:00")).links.find(({ edge }) => edge.id === "ch:france")!;
  };
  assert.equal(readings(0, -0.5).reporter, "ch");
  assert.equal(readings(0, -0.5).reading.kind, "zero");
  assert.equal(readings(null, -0.5).reporter, "fr");
  assert.equal(readings(null, -0.5).reading.forwardGW, -0.5);
  assert.equal(readings(null, -0.5).reading.kind, "inward");
  assert.equal(readings(null, null).reporter, null);
});

test("real French observations switch native CIM direction without changing any geometry", () => {
  const earlier = franceAt(utc("07:45:00"));
  const later = franceAt(utc("08:00:00"));
  const link = createLinkGraphics(earlier.edge);
  const geometry = link.stroke.geometry;
  assert.ok(geometry instanceof Polyline);
  assert.ok(link.inward.geometry instanceof Polyline);
  assert.ok(link.outward.geometry instanceof Polyline);
  const { geometry: inward } = link.inward;
  const { geometry: outward } = link.outward;
  assert.deepEqual(inward.paths[0], [...geometry.paths[0]].reverse());
  assert.deepEqual(outward.paths[0], geometry.paths[0]);

  drawLink(link, earlier.reading, false);
  assert.ok(link.inward.visible && !link.outward.visible);
  assert.ok(link.inward.symbol instanceof CIMSymbol);
  assert.ok(link.stroke.symbol instanceof SimpleLineSymbol);
  const earlierWidth = link.stroke.symbol.width;
  const pausedSymbol = link.inward.symbol.toJSON();

  drawLink(link, later.reading, true);
  assert.ok(!link.inward.visible && link.outward.visible);
  assert.ok(link.outward.symbol instanceof CIMSymbol);
  const marker = link.outward.symbol.toJSON().symbol.symbolLayers[0];
  assert.equal(marker.animations[0].type, "CIMSymbolAnimationMoveAlongLine");
  assert.equal(marker.animations[0].animatedSymbolProperties.playAnimation, true);
  assert.ok(link.stroke.symbol.width < earlierWidth);
  assert.equal(link.stroke.geometry, geometry);
  assert.equal(link.inward.geometry, inward);
  assert.equal(link.outward.geometry, outward);
  assert.equal(link.stroke.attributes.edgeId, "ch:france");

  drawLink(link, earlier.reading, false);
  assert.ok(link.inward.visible && !link.outward.visible);
  assert.deepEqual(link.inward.symbol.toJSON(), pausedSymbol);
});

test("reported zero and missing data have different strokes and neither leaves a direction arrow", () => {
  const { edge, reading } = franceAt(utc("07:45:00"));
  const link = createLinkGraphics(edge);
  drawLink(link, reading, true);

  const zero = flowReading(0);
  assert.equal(zero.forwardGW, 0);
  drawLink(link, zero, true);
  assert.ok(!link.inward.visible && !link.outward.visible);
  assert.ok(link.stroke.symbol instanceof SimpleLineSymbol);
  assert.equal(link.stroke.symbol.style, "solid");

  const missing = flowReading(null);
  assert.equal(missing.forwardGW, null);
  drawLink(link, missing, true);
  assert.ok(!link.inward.visible && !link.outward.visible);
  assert.equal(link.stroke.symbol.style, "short-dash");
});
