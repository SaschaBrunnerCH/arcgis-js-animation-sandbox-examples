# Guided 3D Camera Path

Fly toward the Eiger, then orbit partway around its north face on an
ArcGIS `SceneView` globe. The north-up diagram shows the seven authored
waypoints and where the camera is along the route.

## Run

Use Node.js 24.11 or newer, pnpm 12.23.0, and a WebGL2-capable browser:

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm test
pnpm build
pnpm dev
```

If Corepack cannot launch pnpm 12, use `npx --yes pnpm@12.23.0` instead.
This project starts from Esri's [ArcGIS Vite starter](https://developers.arcgis.com/javascript/latest/ai-assisted-development/create-a-new-app/)
and uses the released ArcGIS Maps SDK for JavaScript 5.2.9.

Select **Play** to begin the 16-second flight, **Pause** to hold, or **Reset**
to return to the opening view. Drag the **Camera time** slider or use its
arrow keys to move forward or backward along the path. Scrubbing or navigating
manually pauses the flight; **Play** resumes from the saved time.

## How it works

- `src/path.ts` joins the camera positions with a centripetal Catmull–Rom
  spline. It samples the curve into a cumulative 3D distance table. Equal
  time steps advance equal distances along that table, even when the
  waypoints are unevenly spaced.
- `src/main.ts` uses an independent `requestAnimationFrame` clock to sample
  the route in LV95 metres, then projects the camera position to WGS84 for
  the globe. Each frame uses the geodetic bearing and distance to a fixed
  target to aim the camera and assigns `SceneView.camera` directly. No model
  or layer time is changed.
- To reuse the technique, author positions and a subject in a projected
  coordinate system with compatible horizontal and vertical units. Check
  terrain clearance and framing at intermediate positions, not just at the
  waypoints. This example does not calculate obstacle avoidance.

The waypoints are authored for this example. The globe uses Esri's public
[World Imagery](https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer)
and [World Elevation](https://elevation3d.arcgis.com/arcgis/rest/services/WorldElevation3D/Terrain3D/ImageServer).
Both require internet access, but no sign-in or API key.
