import { deepEqual, equal, notEqual } from "node:assert/strict";
import { test } from "node:test";
import Camera from "@arcgis/core/Camera.js";
import { coordinateCameras, followCamera } from "../src/camera-sync.ts";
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
    source.camera.fov = 40;
    await Promise.resolve();
    deepEqual(target.camera.toJSON(), source.camera.toJSON());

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

test("July graphics failure gives January the camera and hands its current pose back on recovery", async () => {
  const july = { camera: new Camera({ position: { longitude: 10, latitude: 0, z: 9_000_000 } }), fatalError: null };
  const january = { camera: new Camera(), fatalError: null };
  const modes: boolean[] = [];
  const cameras = coordinateCameras(fallback => modes.push(fallback));
  try {
    cameras.update(undefined, january, false);
    deepEqual(modes, []); // An opening view is not a failed view.
    cameras.update(july, january, false);
    deepEqual(january.camera.toJSON(), july.camera.toJSON());

    cameras.update(july, january, true);
    january.camera.position.longitude = 92;
    january.camera.fov = 40;
    july.camera.position.longitude = -39;
    await Promise.resolve();
    equal(january.camera.position.longitude, 92);
    deepEqual(modes, [true]);

    cameras.update(july, january, false);
    deepEqual(july.camera.toJSON(), january.camera.toJSON());
    notEqual(july.camera, january.camera);
    july.camera.heading = 75;
    await Promise.resolve();
    equal(january.camera.heading, 75);
    deepEqual(modes, [true, false]);
  } finally {
    cameras.stop();
  }
});

test("endpoint caption state shows one month and fallback preserves the preferred divider", () => {
  const dataset: Record<string, string> = {};
  const stage = { dataset, style: { setProperty() {} }, toggleAttribute() {} };
  const handle = Object.assign(new EventTarget(), { hidden: false });
  const labels = new Map<string, string>();
  const slider = Object.assign(new EventTarget(), {
    valueAsNumber: 50,
    setAttribute: (name: string, value: string) => labels.set(name, value),
  });
  const fallback = bindSwipe(stage as unknown as HTMLElement, handle as unknown as HTMLElement,
    slider as unknown as HTMLInputElement);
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
  fallback(true);
  equal(dataset.visibleMonth, "january");
  equal(handle.hidden, true);
  fallback(false);
  equal(dataset.visibleMonth, "july");
  equal(slider.valueAsNumber, 0);
  equal(handle.hidden, false);
  move(25);
  equal(dataset.visibleMonth, undefined);
});
