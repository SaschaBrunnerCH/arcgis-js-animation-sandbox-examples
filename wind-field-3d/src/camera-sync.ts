import { watch } from "@arcgis/core/core/reactiveUtils.js";
import type SceneView from "@arcgis/core/views/SceneView.js";

type CameraView = Pick<SceneView, "camera" | "fatalError">;
type SceneHealth = { view?: CameraView; failed: boolean };
export type ComparisonMode = "compare" | "january" | "july" | "unavailable";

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

export function coordinateCameras(setMode: (mode: ComparisonMode) => void) {
  let mode: ComparisonMode = "compare";
  let owner: "january" | "july" = "july";
  let following: ReturnType<typeof followCamera> | undefined;
  const stop = () => {
    following?.remove();
    following = undefined;
  };
  return {
    update(july: SceneHealth, january: SceneHealth) {
      const julyFailed = july.failed || Boolean(july.view?.fatalError);
      const januaryFailed = january.failed || Boolean(january.view?.fatalError);
      const next: ComparisonMode = julyFailed ? !januaryFailed && january.view ? "january" : "unavailable"
        : januaryFailed ? july.view ? "july" : "unavailable" : "compare";

      if (next !== "compare") stop();
      if (next === "january") owner = "january";
      if ((next === "compare" || next === "july") && july.view && owner === "january") {
        if (january.view?.camera) july.view.camera = january.view.camera.clone();
        owner = "july";
      }
      if (next === "compare" && july.view && january.view) {
        following ??= followCamera(july.view, january.view);
      }
      if (mode === next) return;
      mode = next;
      setMode(next);
    },
    stop,
  };
}
