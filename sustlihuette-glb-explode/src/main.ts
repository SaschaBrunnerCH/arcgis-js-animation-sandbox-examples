import "@esri/calcite-components/main.css";
import "./style.css";
import "@arcgis/map-components/components/arcgis-scene";
import "@arcgis/map-components/components/arcgis-navigation-toggle";
import "@arcgis/map-components/components/arcgis-zoom";
import "@esri/calcite-components/components/calcite-shell";
import Basemap from "@arcgis/core/Basemap.js";
import ArcGISMap from "@arcgis/core/Map.js";
import Camera from "@arcgis/core/Camera.js";
import Graphic from "@arcgis/core/Graphic.js";
import esriConfig from "@arcgis/core/config.js";
import { watch, whenOnce } from "@arcgis/core/core/reactiveUtils.js";
import Point from "@arcgis/core/geometry/Point.js";
import MeshTransform from "@arcgis/core/geometry/support/MeshTransform.js";
import { createFromGLTF } from "@arcgis/core/geometry/support/meshUtils.js";
import ElevationLayer from "@arcgis/core/layers/ElevationLayer.js";
import GraphicsLayer from "@arcgis/core/layers/GraphicsLayer.js";
import TileLayer from "@arcgis/core/layers/TileLayer.js";
import MeshSymbol3D from "@arcgis/core/symbols/MeshSymbol3D.js";
import FillSymbol3DLayer from "@arcgis/core/symbols/FillSymbol3DLayer.js";
import Environment from "@arcgis/core/views/3d/environment/Environment.js";
import basement from "./models/01-basement.glb?url";
import groundFloor from "./models/02-ground-floor.glb?url";
import upperFloor from "./models/03-upper-floor.glb?url";
import attic from "./models/04-attic.glb?url";
import roof from "./models/05-roof.glb?url";
import { createExplodeMotion, explodedTranslation } from "./explode.ts";

esriConfig.request.useIdentity = false;

const scene = document.querySelector("arcgis-scene")!;
const controls = document.querySelector<HTMLFieldSetElement>("#controls")!;
const toggle = document.querySelector<HTMLButtonElement>("#toggle")!;
const reset = document.querySelector<HTMLButtonElement>("#reset")!;
const slider = document.querySelector<HTMLInputElement>("#progress")!;
const percentage = document.querySelector<HTMLOutputElement>("#percentage")!;
const status = document.querySelector<HTMLParagraphElement>("#status")!;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const parts = [
  ["basement", basement],
  ["ground floor", groundFloor],
  ["upper floor", upperFloor],
  ["attic", attic],
  ["roof", roof],
] as const;
const anchor = new Point({ longitude: 8.470733, latitude: 46.75169, z: 2255.86 });
const layer = new GraphicsLayer({ id: "hut-parts", elevationInfo: { mode: "absolute-height" } });
const defaultFov = 58;
const minimumVerticalFov = 41;

function fail(message: string, error: unknown) {
  console.error(message, error);
  document.body.dataset.state = "error";
  controls.disabled = true;
  status.textContent = `${message} Reload to try again.`;
}

async function setup() {
  document.body.dataset.state = "loading";
  scene.environment = new Environment({
    background: { type: "color", color: [234, 241, 246, 1] },
    starsEnabled: false,
    atmosphereEnabled: false,
    lighting: { type: "virtual" },
  });
  scene.camera = new Camera({
    position: new Point({ longitude: 8.471283, latitude: 46.75124, z: 2287 }),
    heading: 320,
    tilt: 69,
    fov: defaultFov,
  });
  const imagery = new TileLayer({
    url: "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer",
  });
  const terrain = new ElevationLayer({
    url: "https://elevation3d.arcgis.com/arcgis/rest/services/WorldElevation3D/Terrain3D/ImageServer",
  });
  scene.map = new ArcGISMap({
    basemap: new Basemap({ baseLayers: [imagery] }),
    ground: { layers: [terrain] },
    layers: [layer],
  });

  const view = scene.view;
  const abort = new AbortController();
  const onFatal = (error: unknown) => {
    abort.abort();
    fail("The 3D renderer stopped.", error);
  };
  view.addHandles(watch(() => view.fatalError, (error) => { if (error) onFatal(error); }, { initial: true }));
  try {
    await view.when();
  } catch (error) {
    throw new Error("Could not start the 3D scene. Check that WebGL2 hardware acceleration is enabled.", { cause: error });
  }
  abort.signal.throwIfAborted();
  view.addHandles(watch(() => view.size, ([width, height]) => {
    if (width <= 0 || height <= 0) return;
    // The camera uses a diagonal FOV; keep the exploded roof in frame on wide views.
    const halfVertical = minimumVerticalFov * Math.PI / 360;
    const diagonal = Math.atan(Math.tan(halfVertical) * Math.hypot(1, width / height)) * 360 / Math.PI;
    scene.cameraFov = Math.min(170, Math.max(defaultFov, diagonal));
  }, { initial: true }));

  try {
    await Promise.all([imagery.load({ signal: abort.signal }), terrain.load({ signal: abort.signal })]);
  } catch (error) {
    throw new Error("Could not load Esri imagery or terrain.", { cause: error });
  }

  const floors = await Promise.all(parts.map(async ([name, url]) => {
    try {
      const mesh = await createFromGLTF(anchor, url, { vertexSpace: "local", signal: abort.signal });
      if (mesh.vertexSpace?.type !== "local") throw new Error("Expected a mesh with a local origin.");
      const transform = mesh.transform ?? new MeshTransform();
      if (!mesh.transform) mesh.transform = transform;
      const [x, y, z] = transform.translation;
      // Separate symbols keep the mesh textures intact during transform updates.
      const symbol = new MeshSymbol3D({ symbolLayers: [new FillSymbol3DLayer({ castShadows: false })] });
      return { transform, rest: [x, y, z] as const, graphic: new Graphic({ geometry: mesh, symbol, attributes: { name } }) };
    } catch (error) {
      throw new Error(`Could not load the ${name} model.`, { cause: error });
    }
  }));
  abort.signal.throwIfAborted();
  layer.addMany(floors.map(({ graphic }) => graphic));
  await view.whenLayerView(layer);
  await whenOnce(() => !view.updating, { signal: abort.signal });

  let canExplode = true;
  let destination: 0 | 1 | null = null;
  const motion = createExplodeMotion((progress, target) => {
    for (const [floor, { transform, rest }] of floors.entries()) {
      const translation = explodedTranslation(rest, floor, progress);
      if (transform.translation[2] !== translation[2]) transform.translation = translation;
    }
    destination = target;
    canExplode = target === 0 || (target === null && progress < 1);
    toggle.textContent = canExplode ? "Explode" : "Assemble";
    slider.value = String(Math.round(progress * 100));
    percentage.value = `${slider.value}%`;
    document.body.dataset.motion = target === null ? "still" : "moving";
  });
  abort.signal.addEventListener("abort", motion.cancel, { once: true });
  toggle.addEventListener("click", () => motion.animate(canExplode ? 1 : 0, reducedMotion.matches));
  slider.addEventListener("input", () => motion.seek(slider.valueAsNumber / 100));
  reset.addEventListener("click", () => motion.seek(0));
  reducedMotion.addEventListener("change", () => {
    if (reducedMotion.matches && destination !== null && !abort.signal.aborted) motion.seek(destination);
  });

  motion.seek(0);
  controls.disabled = false;
  status.textContent = "Drag to explore, or use the slider to inspect a pose.";
  document.body.dataset.state = "ready";
}

void setup().catch((error: unknown) => {
  if (document.body.dataset.state !== "error") {
    fail(error instanceof Error ? error.message : "The 3D scene could not load.", error);
  }
});
