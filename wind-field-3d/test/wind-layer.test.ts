import { deepEqual, equal, ok, rejects } from "node:assert/strict";
import { before, test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { bindTrailVisibility, createSelection } from "../src/selection.ts";
import type { SelectionState } from "../src/selection.ts";

async function loadSdk() {
  // The SDK's raster decoder expects the browser/worker name for the global object.
  Object.defineProperty(globalThis, "self", { value: globalThis, configurable: true });
  const [{ default: ArcGISMap }, { default: Basemap }, { default: ImageryTileLayer }, { default: PixelBlock }, { loadWind }] =
    await Promise.all([
      import("@arcgis/core/Map.js"),
      import("@arcgis/core/Basemap.js"),
      import("@arcgis/core/layers/ImageryTileLayer.js"),
      import("@arcgis/core/layers/support/PixelBlock.js"),
      import("../src/wind-layer.ts"),
    ]);
  return { ArcGISMap, Basemap, ImageryTileLayer, PixelBlock, loadWind };
}

let sdk: Awaited<ReturnType<typeof loadSdk>>;
before(async () => { sdk = await loadSdk(); });

function decodedTile(valid: boolean) {
  const pixelBlock = new sdk.PixelBlock({
    width: 1,
    height: 1,
    pixels: [Float32Array.of(20), Float32Array.of(90)],
    mask: Uint8Array.of(Number(valid)),
    validPixelCount: Number(valid),
  });
  return { pixelBlock };
}

function windFixture() {
  const { ArcGISMap, Basemap, ImageryTileLayer, loadWind } = sdk;
  const basemap = new Basemap();
  const map = new ArcGISMap({ basemap });
  const states: SelectionState[] = [];
  const layerView = { spatialReferenceSupported: true, updating: true };
  const selection = createSelection(
    (slice, signal, report) => loadWind(map, async () => layerView, slice, signal, report),
    state => states.push(state),
    1_000,
  );
  return {
    basemap,
    map,
    states,
    selection,
    windLayer() {
      const layer = map.layers.getItemAt(0);
      ok(layer instanceof ImageryTileLayer);
      return layer;
    },
    dispose() {
      selection.cancel();
      map.destroy();
    },
  };
}

test("one usable decoded tile keeps a field even while the renderer is still updating", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(sdk.ImageryTileLayer.prototype, "fetchTile", async (_level: number, _row: number, col: number) => {
    if (col === 0) throw new Error("Tile request failed");
    return decodedTile(col === 2);
  });
  const side = windFixture();
  t.after(() => side.dispose());
  const loading = side.selection.select(1, true);
  const layer = side.windLayer();
  await rejects(layer.fetchTile(0, 0, 0), /Tile request failed/);
  await layer.fetchTile(0, 0, 1);
  await setImmediate();
  equal(side.states.at(-1)?.phase, "loading");

  await layer.fetchTile(0, 0, 2);
  await setImmediate();
  const ready = side.states.at(-1);
  equal(ready?.phase, "ready");
  if (ready?.phase === "ready") equal(ready.missingTiles, true);
  t.mock.timers.tick(2_000);
  await loading;
  equal(side.windLayer(), layer);
});

test("an empty-only field times out and removes its unusable layer", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(sdk.ImageryTileLayer.prototype, "fetchTile", async () => decodedTile(false));
  const side = windFixture();
  t.after(() => side.dispose());
  const loading = side.selection.select(7, true);
  await side.windLayer().fetchTile(0, 0, 0);
  await setImmediate();
  equal(side.states.at(-1)?.phase, "loading");
  t.mock.timers.tick(1_000);
  await loading;
  equal(side.states.at(-1)?.phase, "error");
  equal(side.map.layers.length, 0);
});

test("the system preference removes and restores the correct monthly layers without changing the basemaps", async t => {
  t.mock.method(sdk.ImageryTileLayer.prototype, "fetchTile", async () => decodedTile(true));
  const january = windFixture();
  const july = windFixture();
  const preference = Object.assign(new EventTarget(), { matches: true });
  const sync = (matches: boolean) => {
    preference.matches = matches;
    preference.dispatchEvent(new Event("change"));
  };
  const stop = bindTrailVisibility(preference, visible => {
    void january.selection.select(1, visible);
    void july.selection.select(7, visible);
  });
  t.after(() => {
    stop();
    january.dispose();
    july.dispose();
  });
  for (const side of [january, july]) equal(side.map.layers.length, 0);

  for (let cycle = 0; cycle < 2; cycle++) {
    sync(false);
    for (const [side, month] of [[january, 1], [july, 7]] as const) {
      equal(side.map.layers.length, 1);
      const layer = side.windLayer();
      const dimensions = layer.multidimensionalDefinition?.map(({ dimensionName, values }) => [dimensionName, values]);
      deepEqual(dimensions, [["StdPressure", [17_500]], ["StdTime", [month]]]);
      await layer.fetchTile(0, 0, 0);
    }
    await setImmediate();
    for (const side of [january, july]) equal(side.states.at(-1)?.phase, "ready");

    sync(true);
    for (const side of [january, july]) {
      equal(side.map.layers.length, 0);
      equal(side.map.basemap, side.basemap);
      equal(side.states.at(-1)?.phase, "hidden");
    }
  }
});
