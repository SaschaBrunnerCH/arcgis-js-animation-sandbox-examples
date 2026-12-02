import { deepEqual, equal, notEqual } from "node:assert/strict";
import { test } from "node:test";
import Camera from "@arcgis/core/Camera.js";
import { coordinateCameras, followCamera } from "../src/camera-sync.ts";
import type { ComparisonMode } from "../src/camera-sync.ts";
import { bindSwipe, swipePosition } from "../src/swipe.ts";

test("the passive camera follows the full pose across the antimeridian, without feedback", async () => {
  const source = {
    camera: new Camera({ position: { longitude: 179, latitude: 43, z: 9_000_000 } }),
    fatalError: null,
  };
  const target = { camera: new Camera(), fatalError: null };
  const watch = followCamera(source, target);
  try {
    notEqual(target.camera, source.camera);
    equal(target.camera.position.longitude, 179);
    source.camera.position.longitude = -179;
    source.camera.position.latitude = 42;
    source.camera.position.z = 750_000;
    source.camera.heading = 45;
    source.camera.tilt = 30;
    await Promise.resolve();
    deepEqual(target.camera.toJSON(), source.camera.toJSON());

    source.camera.fov = 40;
    await Promise.resolve();
    equal(target.camera.fov, 40);

    target.camera.heading = 0;
    await Promise.resolve();
    equal(source.camera.heading, 45);
  } finally {
    watch.remove();
  }
});

test("swiping keeps the grab offset and reaches each whole-globe view", () => {
  // The pointer grabs 15 pixels to the right of a centered seam in a 400px viewport.
  equal(swipePosition(50, 255, 255, 40, 400), 50);
  equal(swipePosition(50, 255, 295, 40, 400), 60);
  equal(swipePosition(50, 255, 215, 40, 400), 40);
  equal(swipePosition(50, 255, 440, 40, 400), 100);
  equal(swipePosition(50, 225, 40, 40, 400), 0);
  // The endpoint handle is inset, but pulling away still starts from the endpoint.
  equal(swipePosition(0, 68, 108, 40, 400), 10);
  equal(swipePosition(100, 412, 372, 40, 400), 90);
  equal(swipePosition(50, 255, 295, 40, 0), 50);
});

test("the surviving scene takes over, while double failure hides the comparison until recovery", async () => {
  const july = { camera: new Camera({ position: { longitude: 10, latitude: 0, z: 9_000_000 } }), fatalError: null };
  const january = { camera: new Camera(), fatalError: null };
  const modes: ComparisonMode[] = [];
  const cameras = coordinateCameras(mode => modes.push(mode));
  try {
    cameras.update({ failed: false }, { view: january, failed: false });
    deepEqual(modes, []); // An opening view is not a failed view.
    const julyHealth = { view: july, failed: false };
    const januaryHealth = { view: january, failed: false };
    const update = () => cameras.update(julyHealth, januaryHealth);
    update();
    deepEqual(january.camera.toJSON(), july.camera.toJSON());

    januaryHealth.failed = true;
    update();
    equal(modes.at(-1), "july");
    julyHealth.failed = true;
    update();
    equal(modes.at(-1), "unavailable");
    januaryHealth.failed = false;
    update();
    january.camera.position.longitude = 92;
    january.camera.fov = 40;
    july.camera.position.longitude = -39;
    await Promise.resolve();
    equal(january.camera.position.longitude, 92);
    equal(modes.at(-1), "january");

    julyHealth.failed = false;
    update();
    deepEqual(july.camera.toJSON(), january.camera.toJSON());
    notEqual(july.camera, january.camera);
    july.camera.heading = 75;
    await Promise.resolve();
    equal(january.camera.heading, 75);
    deepEqual(modes, ["july", "unavailable", "january", "compare"]);
  } finally {
    cameras.stop();
  }
});

function swipeFixture() {
  const dataset: Record<string, string> = {};
  const style = new Map<string, string>();
  const stage = {
    dataset,
    style: { setProperty: (name: string, value: string) => style.set(name, value) },
    getBoundingClientRect: () => ({ left: 40, width: 400 }),
  };
  const handle = Object.assign(new EventTarget(), {
    hidden: false,
    captured: 0,
    setPointerCapture(id: number) { this.captured = id; },
  });
  const labels = new Map<string, string>();
  const slider = Object.assign(new EventTarget(), {
    valueAsNumber: 50,
    setAttribute: (name: string, value: string) => labels.set(name, value),
    focus() {},
  });
  const setMode = bindSwipe(stage as unknown as HTMLElement, handle as unknown as HTMLElement,
    slider as unknown as HTMLInputElement);
  return { dataset, style, handle, labels, slider, setMode };
}

test("a captured drag moves the visible divider, but a different pointer does not", () => {
  const { handle, style, slider } = swipeFixture();
  const pointer = (type: string, clientX: number, pointerId = 7) => {
    handle.dispatchEvent(Object.assign(new Event(type), { clientX, pointerId, isPrimary: true, button: 0 }));
  };
  pointer("pointerdown", 255);
  equal(handle.captured, 7);
  pointer("pointermove", 295, 8);
  equal(style.get("--split"), "50%");
  pointer("pointermove", 295);
  equal(slider.valueAsNumber, 60);
  equal(style.get("--split"), "60%");
  pointer("lostpointercapture", 295);
  pointer("pointermove", 335);
  equal(style.get("--split"), "60%");
});

test("endpoint caption state shows one month and fallback preserves the preferred divider", () => {
  const { dataset, handle, labels, slider, setMode } = swipeFixture();
  const move = (value: number) => {
    slider.valueAsNumber = value;
    slider.dispatchEvent(new Event("input"));
  };
  equal(dataset.visibleMonth, undefined);
  move(100);
  equal(dataset.visibleMonth, "january");
  move(0);
  equal(dataset.visibleMonth, "july");
  equal(labels.get("aria-valuetext"), "July only");
  setMode("january");
  equal(dataset.visibleMonth, "january");
  equal(handle.hidden, true);
  setMode("compare");
  equal(dataset.visibleMonth, "july");
  equal(slider.valueAsNumber, 0);
  equal(handle.hidden, false);
  move(25);
  equal(dataset.visibleMonth, undefined);
  setMode("july");
  equal(dataset.visibleMonth, "july");
  setMode("unavailable");
  equal(dataset.visibleMonth, undefined);
  equal(handle.hidden, true);
  setMode("compare");
  equal(slider.valueAsNumber, 25);
  equal(handle.hidden, false);
});
