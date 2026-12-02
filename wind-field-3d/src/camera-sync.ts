import { watch } from "@arcgis/core/core/reactiveUtils.js";
import type SceneView from "@arcgis/core/views/SceneView.js";

type CameraView = Pick<SceneView, "camera" | "fatalError">;

export function followCamera(source: CameraView, target: CameraView) {
  // Watch the whole pose, not navigation events or the camera object's identity.
  return watch(() => {
    const { camera } = source;
    return [
      camera?.position.x, camera?.position.y, camera?.position.z, camera?.heading, camera?.tilt,
      camera?.fov, source.fatalError, target.fatalError,
    ];
  }, () => {
    if (source.camera && !source.fatalError && !target.fatalError) target.camera = source.camera.clone();
  }, { initial: true });
}
