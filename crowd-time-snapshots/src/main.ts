import "@arcgis/map-components/components/arcgis-time-bar";
import "@arcgis/map-components/components/arcgis-time-bar-slider";
import Graphic from "@arcgis/core/Graphic.js";
import { watch } from "@arcgis/core/core/reactiveUtils.js";
import FeatureLayer from "@arcgis/core/layers/FeatureLayer.js";
import TimeExtent from "@arcgis/core/time/TimeExtent.js";
import { enablePeople, peopleInput } from "./people.ts";
import { personSymbol } from "./person.ts";
import { openPlaza, point, scene } from "./plaza.ts";
import { dates, observations } from "./snapshots.ts";
import { defaultPeople, times } from "./tracks.ts";

const bar = document.querySelector("arcgis-time-bar")!;
const status = document.querySelector("#status")!;
let failed = false;

function report(error: unknown) {
  console.error(error);
  if (failed) return;
  failed = true;
  bar.disabled = true;
  peopleInput.disabled = true;
  status.textContent = "The 3D snapshots could not render. Reload this page to try again.";
  if (bar.state === "playing") void bar.stop().catch(console.error);
}

const roster = (count: number) => `personNumber <= ${count}`;

async function setup() {
  const { view, map } = await openPlaza();
  // excerpt:start
  const crowd = new FeatureLayer({
    title: "Recorded crowd snapshots",
    definitionExpression: roster(defaultPeople),
    source: observations.map(({ x, y, attributes }) => new Graphic({ geometry: point(x, y), attributes })),
    fields: [
      { name: "objectId", type: "oid" },
      { name: "person", type: "string" },
      { name: "personNumber", type: "integer" },
      { name: "group", type: "integer" },
      { name: "heading", type: "double" },
      { name: "observed", type: "date" },
    ],
    objectIdField: "objectId",
    outFields: ["person"],
    geometryType: "point",
    spatialReference: view.spatialReference,
    elevationInfo: { mode: "on-the-ground" },
    timeInfo: { startField: "observed" },
    renderer: {
      type: "unique-value",
      field: "group",
      uniqueValueInfos: [0, 1, 2].map((value) => ({ value, symbol: personSymbol(value) })),
      visualVariables: [{ type: "rotation", field: "heading", axis: "heading", rotationType: "geographic" }],
    },
  });
  const first = new TimeExtent({ start: dates[0], end: dates[0] });
  scene.timeExtent = first;
  map.add(crowd);
  await view.whenLayerView(crowd);
  await bar.componentOnReady();
  bar.loadPersistedSettingsDisabled = true;
  bar.mode = "instant";
  bar.fullTimeExtent = new TimeExtent({ start: dates[0], end: dates[dates.length - 1] });
  bar.stops = { dates };
  bar.timeExtent = first;
  bar.referenceElement = scene;
  // excerpt:end

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  function onMotion() {
    if (failed) return;
    bar.showPlay = !reduced.matches;
    if (reduced.matches) void bar.stop().catch(report);
  }
  function onTimeChange() {
    if (failed) return;
    const instant = bar.timeExtent?.start?.getTime();
    const index = dates.findIndex((date) => date.getTime() === instant);
    if (index >= 0) status.textContent = `Snapshot ${index + 1} of ${dates.length} — recorded at +${times[index]} s.`;
  }
  onMotion();
  bar.playRate = 1000;
  bar.disabled = false;
  enablePeople((count) => { crowd.definitionExpression = roster(count); });
  onTimeChange();
  reduced.addEventListener("change", onMotion);
  bar.addEventListener("arcgisPropertyChange", onTimeChange);
  view.addHandles([
    watch(() => view.fatalError, (error) => { if (error) report(error); }),
    { remove: () => reduced.removeEventListener("change", onMotion) },
  ]);
  if (view.fatalError) report(view.fatalError);
}

setup().catch(report);
