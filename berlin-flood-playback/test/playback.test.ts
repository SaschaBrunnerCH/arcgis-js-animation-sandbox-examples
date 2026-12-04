import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { before, test } from "node:test";
import { buildGrid, paintDepth } from "../src/grid.ts";
import { DRY, NO_DATA, decodeFixture, isWet, selectSample, updateDepth } from "../src/playback.ts";
import { cropCoordinate } from "../src/registration.ts";

type Provenance = { member: string; tiffSha256: string; cropSha256: string; values: string };
const source: Parameters<typeof decodeFixture>[0] & {
  terrain: Provenance;
  frames: (Provenance & { elapsedSeconds: number })[];
} = JSON.parse(readFileSync(new URL("../src/berlin-depth.json", import.meta.url), "utf8"));
let fixture: Awaited<ReturnType<typeof decodeFixture>>;
before(async () => { fixture = await decodeFixture(source); });

test("crop edges and pixel centers use the fitted UTM registration and run south by row", () => {
  const { width, height } = fixture;
  assert.deepEqual(cropCoordinate(fixture, 0, 0), [393754, 5817577]);
  assert.deepEqual(cropCoordinate(fixture, width, 0), [394378, 5817577]);
  assert.deepEqual(cropCoordinate(fixture, 0, height), [393754, 5817097]);
  assert.deepEqual(cropCoordinate(fixture, width, height), [394378, 5817097]);
  const { positions } = buildGrid(fixture);
  assert.deepEqual(cropCoordinate(fixture, positions[0], positions[1]), [393757, 5817574]);
  assert.deepEqual(cropCoordinate(fixture, positions[2 * width], positions[2 * width + 1]), [393757, 5817568]);
});

test("the 25 planes and matching DEM preserve the original crop and finite domain", () => {
  const { domain, frames, terrain } = fixture;
  assert.equal(domain.reduce((n, value) => n + value, 0), 4653);
  assert.equal(terrain[58 * 104 + 100], 32.710018157958984);
  assert.equal(frames[12][58 * 104 + 100], 1.5153989791870117);
  for (const plane of [source.terrain, ...source.frames]) {
    const bytes = Buffer.from(plane.values, "base64");
    assert.equal(bytes.length, 33280);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), plane.cropSha256);
  }
  assert.match(source.terrain.member, /BerlinI\/Input_BerlinI\/DEM\.tif$/);
  assert.equal(source.terrain.tiffSha256, "903f99d9a76b5dfe89cc1c31e482fffad14c29edc40d33cd3700bef405c1af2b");
  for (const frame of source.frames) {
    assert.ok(frame.member.endsWith(`_${frame.elapsedSeconds}H.tif`));
  }
  assert.equal(source.frames[12].tiffSha256, "85fb9a781cb3bfe90f6c60a6e429fd4c1303f7f118f412736799ee143f5da68f");
});

test("malformed fields fail instead of treating invalid pixels as dry", async () => {
  const [first, ...rest] = source.frames;
  await assert.rejects(decodeFixture({ ...source, frames: [{ ...first, elapsedSeconds: 1 }, ...rest] }), /elapsed clock/);
  const bytes = Buffer.from(first.values, "base64");
  bytes.writeFloatLE(0, 8 * 4);
  await assert.rejects(decodeFixture({
    ...source, frames: [{ ...first, values: bytes.toString("base64") }, ...rest],
  }), /depth at cell 8/);
  bytes.writeFloatLE(NaN, 8 * 4);
  bytes.writeFloatLE(-0.02, 0);
  await assert.rejects(decodeFixture({
    ...source, frames: [{ ...first, values: bytes.toString("base64") }, ...rest],
  }), /depth at cell 0/);
});

test("an altered finite depth is rejected even when its size, mask, and clock are valid", async () => {
  const [first, ...rest] = source.frames;
  const bytes = Buffer.from(first.values, "base64");
  bytes.writeFloatLE(0.125, 0);
  await assert.rejects(decodeFixture({
    ...source, frames: [{ ...first, values: bytes.toString("base64") }, ...rest],
  }), /depth crop SHA-256/);
});

test("Exact and Smooth agree at each saved time, including the first and final states", () => {
  const depths = new Float32Array(fixture.domain.length);
  for (const [index, time] of fixture.seconds.entries()) {
    const exact = selectSample(fixture.seconds, time, "exact");
    const smooth = selectSample(fixture.seconds, time, "smooth");
    assert.deepEqual(smooth, exact);
    updateDepth(fixture, smooth, depths);
    assert.deepEqual(depths, fixture.frames[index]);
  }
});

test("between saved times Exact holds and Smooth moves the shoreline without filling NoData", () => {
  const exact = new Float32Array(fixture.domain.length);
  const smooth = new Float32Array(fixture.domain.length);
  updateDepth(fixture, selectSample(fixture.seconds, 450, "exact"), exact);
  updateDepth(fixture, selectSample(fixture.seconds, 450, "smooth"), smooth);
  assert.deepEqual(exact, fixture.frames[1]);
  assert.equal(smooth[1], Math.fround((fixture.frames[1][1] + fixture.frames[2][1]) / 2));
  assert.equal(isWet(exact[1]), false);
  assert.equal(isWet(smooth[1]), true);
  assert.equal(fixture.frames[0][0], 0);
  assert.equal(fixture.domain[0], 1);
  assert.equal(fixture.domain[8], 0);
  assert.ok(Number.isNaN(exact[8]) && Number.isNaN(smooth[8]));

  const grid = buildGrid(fixture);
  const vertices = new Float32Array(grid.positions.length / 2);
  grid.vertexDepth(smooth, vertices);
  const center = grid.triangle(1, 0.5, 0.5)!;
  assert.equal(vertices[center.a] * center.wa + vertices[center.b] * center.wb + vertices[center.c] * center.wc, smooth[1]);
  assert.ok(grid.triangle(0, 0.5, 0.5));
  assert.equal(grid.triangle(8, 0.5, 0.5), undefined);
  assert.equal(grid.indices.includes(8), false);
  assert.ok(grid.indices.every((index) => Number.isFinite(vertices[index])));
});

test("diagonal cells across NoData cannot wet each other, but edge-connected corners remain shared", () => {
  const grid = buildGrid(fixture);
  const frame = fixture.frames[fixture.seconds.indexOf(3600)];
  const vertices = new Float32Array(grid.positions.length / 2);
  grid.vertexDepth(frame, vertices);
  const index = (row: number, col: number) => row * fixture.width + col;
  const depthAt = (row: number, col: number, x: number, y: number) => {
    const { a, b, c, wa, wb, wc } = grid.triangle(index(row, col), x, y)!;
    return vertices[a] * wa + vertices[b] * wb + vertices[c] * wc;
  };

  assert.equal(depthAt(10, 65, 1, 1), frame[index(10, 65)]);
  assert.equal(depthAt(11, 66, 0, 0), frame[index(11, 66)]);
  assert.equal(isWet(depthAt(11, 66, 0.1, 0.1)), false);

  const mean = Math.fround((frame[index(0, 7)] + frame[index(1, 7)] + frame[index(1, 8)]) / 3);
  assert.equal(depthAt(0, 7, 1, 1), mean);
  assert.equal(depthAt(1, 7, 1, 0), mean);
  assert.equal(depthAt(1, 8, 0, 0), mean);
});

test("the 2D painter makes the rising shoreline visible but never colors outside the mask", () => {
  let pixels = new Uint8ClampedArray(0);
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({
      createImageData: (width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) }),
      putImageData: ({ data }: ImageData) => { pixels = data.slice(); },
    }),
  };
  const grid = buildGrid(fixture);
  const draw = paintDepth(canvas as unknown as HTMLCanvasElement, fixture, grid);
  const depths = new Float32Array(fixture.domain.length);
  const vertices = new Float32Array(grid.positions.length / 2);
  const centerPixel = (column: number) => {
    const size = canvas.width / fixture.width;
    const i = (Math.floor(size / 2) * canvas.width + column * size + Math.floor(size / 2)) * 4;
    return [...pixels.slice(i, i + 4)];
  };
  updateDepth(fixture, selectSample(fixture.seconds, 450, "exact"), depths);
  grid.vertexDepth(depths, vertices);
  draw(vertices);
  assert.deepEqual(centerPixel(1), [...DRY, 255]);
  assert.deepEqual(centerPixel(8), [...NO_DATA, 255]);

  updateDepth(fixture, selectSample(fixture.seconds, 450, "smooth"), depths);
  grid.vertexDepth(depths, vertices);
  draw(vertices);
  const [red, , blue, alpha] = centerPixel(1);
  assert.ok(blue > red && alpha === 255);
  assert.deepEqual(centerPixel(8), [...NO_DATA, 255]);
});
