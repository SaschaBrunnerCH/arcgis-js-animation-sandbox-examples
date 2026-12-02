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

export function coordinateCameras(setJanuaryOnly: (fallback: boolean) => void) {
  let fallback = false;
  let following: ReturnType<typeof followCamera> | undefined;
  const stop = () => {
    following?.remove();
    following = undefined;
  };
  return {
    update(july: CameraView | undefined, january: CameraView | undefined, julyFailed: boolean) {
      if (julyFailed || !july) {
        stop();
        if (julyFailed && january && !january.fatalError && !fallback) {
          fallback = true;
          setJanuaryOnly(true);
        }
        return;
      }
      if (!january) return;
      if (fallback) {
        if (january.camera) july.camera = january.camera.clone();
        fallback = false;
        setJanuaryOnly(false);
      }
      following ??= followCamera(july, january);
    },
    stop,
  };
}
