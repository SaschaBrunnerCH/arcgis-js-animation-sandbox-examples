# Wildfire Smoke Plume

Flames rise at four fictional ignition points and along a broken fire line
in the Sierra Nevada foothills. The line's smoke columns rise, overlap, and
merge into a wall that drifts downwind. This is a **synthetic
illustration**, not an active fire, smoke forecast, or alert.

## Run

With Node.js 24.11 or newer and pnpm 12.23.0:

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm test
pnpm dev
```

The scene opens with a still preview of the flames and smoke. Select **Play**
to animate it, **Pause** to hold the current frame, and **Reset** to return to
the preview. **Wind direction** sets the compass bearing the smoke drifts toward.
**Wind strength** scales its sideways speed from 0% to 200% of the default.
At 0%, smoke still rises and spreads. Both controls steer the trails and wall
even while paused. The fire line plays with the four ignition points.
Choose **Rising**, **Low flames**, or **Gusts** with **Flame mode**. Use
**Flame motion** in any mode to go from steady flames at 0% to stronger
billowing at 200%, without changing the smoke.
The scene starts in daylight. Toggle **Night mode** without moving the camera
or changing the playback clock.
Reset keeps the controls' settings. The preview stays still while your browser
prefers reduced motion.
The scene uses Esri's public [World Imagery](https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer)
and [World Elevation](https://elevation3d.arcgis.com/arcgis/rest/services/WorldElevation3D/Terrain3D/ImageServer).
They require internet access but no key or sign-in. Credits are shown in the
scene, with links to both services below the controls. The emitter has no
real-time inputs.

## Try it

Edit the four coordinates and the three fire-line segments in `src/preset.ts`.
Each segment is sampled separately, leaving gaps between stretches of flame.
Change the birth interval, lifetime, or diameter to restyle the particles.
Compare [Volcanic Ash Plume](../volcanic-ash-plume/) for a rising column,
ejecta bursts, and an animated lava trail.

`src/emitter.ts` samples particle age against an animation clock and writes
only live particles into a bounded buffer. `src/plume-node.ts` anchors the
particles to individual terrain-sampled sources. The renderer sorts flame and
smoke particles together from far to near in camera space.
Flame silhouettes and hot pockets evolve as turbulence moves upward from
fixed anchors. The smoke wall builds quickly, then billows more slowly.
Dense foreground smoke obscures smoke behind it, while thin wisps still
transmit some light. It uses the public, experimental
[RenderNode API](https://developers.arcgis.com/javascript/latest/references/core/views/3d/webgl/RenderNode/).
Sprites depth-test against the scene, so hills in front hide the smoke behind
them. The sprites are not volumetric smoke.

The app starts from [Esri's ArcGIS Vite starter](https://developers.arcgis.com/javascript/latest/ai-assisted-development/create-a-new-app/).
The source and numerical parameters are authored for this example. There is
no weather, incident, observed perimeter, or exposure data. The fire line is
fixed; it does not simulate spread.
