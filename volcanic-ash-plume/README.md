# Volcanic Ash Plume

An authored vent on Mount Etna's summit rim sends billowing ash and tumbling
rock fragments skyward in short pulses. Lava drapes over the slope and splits into
two downhill channels.
This is a **synthetic illustration**, not a real eruption, ash forecast, or alert.

## Run

With Node.js 24.11 or newer and pnpm 12.23.0:

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm test
pnpm dev
```

Select **Play** to emit, **Pause** to hold, and **Reset** to clear the
particles. Playback is unavailable while your browser prefers reduced motion.
The vent shows a small molten patch before playback and after Reset.
The scene starts in daylight. Toggle **Night mode** without changing
the eruption clock or camera.
**Eruption height** raises or lowers the ash, flare, and molten fragments.
**Explosion power** widens the burst and throws fragments farther outward.
Both sliders work while paused and leave the lava flow unchanged.
Night uses a fixed nighttime sun position, emissive lava channels, and warm
shading on ash close to the vent. The molten vent glows in either mode.
The scene uses Esri's public [World Imagery](https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer)
and [World Elevation](https://elevation3d.arcgis.com/arcgis/rest/services/WorldElevation3D/Terrain3D/ImageServer).
They require internet access but no key or sign-in. Imagery and terrain credits
are shown in the scene. The emitter has no real-time inputs.

## Try it

Change the birth interval and lifetime in `src/preset.ts` to see how many
particles coexist. The ash pulse, flare, and ejecta share a burst timing.
Fragments of different sizes launch with yellow-white cores and a soft orange
glow. They darken and develop a crust as they arc back down. The two lava routes
follow authored waypoints along descending slopes, not a flow model.
Compare [Wildfire Smoke Plume](../wildfire-smoke-plume/) for several emitters
with stronger sideways drift.

`src/emitter.ts` samples particle age against an animation clock and writes
only live particles into a bounded buffer. `src/plume-node.ts` anchors the
particles in world space and draws them far to near so foreground ash can
obscure molten fragments. `src/lava.ts` reveals
polygon strips on a ground-draped `GraphicsLayer`, so the ribbon follows the
terrain surface as its detail changes. The particle renderer uses the public,
experimental
[RenderNode API](https://developers.arcgis.com/javascript/latest/references/core/views/3d/webgl/RenderNode/).
Sprites depth-test against the scene, so terrain ahead of them hides them.
Neither the ash nor the lava is a volumetric simulation.

The app starts from [Esri's ArcGIS Vite starter](https://developers.arcgis.com/javascript/latest/ai-assisted-development/create-a-new-app/).
The emitter and its numerical inputs are authored for this example and do not
represent plume physics or observed ash.
