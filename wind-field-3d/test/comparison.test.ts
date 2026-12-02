import { deepEqual, equal, notEqual } from "node:assert/strict";
import { test } from "node:test";
import Camera from "@arcgis/core/Camera.js";
import { followCamera } from "../src/camera-sync.ts";
import { swipePosition } from "../src/swipe.ts";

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
