# GPU Viewpoint Transitions · Utrecht

Compare Domplein and Park Lepelenburg in a single interactive ArcGIS SceneView.
Start at Domplein, choose **Effect** and **Duration**, then press **Play**.
The button names the next jump and reverses direction after arrival.
After panning or zooming, Play resumes the comparison from your current view.

The camera cuts rather than flies. Crossfade (0.80 s) is the default; the
picker offers all 17 Map Transition Lab choices, including Cut. The duration
range is 0.25–2 s and measures effect playback, not scene loading. Neither
changing the effect or duration nor previewing an effect moves the camera.

Matching presets reuse representative sample-map preview art from
[`map-transition-lab`](../map-transition-lab) in `src/effect-thumbnails.json`.
Pixelsort, Datamosh and JPEG Glitch have descriptions instead of the Lab's
previews because they use different implementations here. The grouped picker
supports pointer and keyboard selection. Browsers without popover support
use a grouped native select.

**Experimental API:** SceneView RenderNode is not stable and may change between
SDK releases. This example uses ArcGIS Maps SDK for JavaScript **5.2.9** and
**WebGL2**. The four glitch presets can flicker. JPEG Glitch (GPU lookalike)
imitates block and color artifacts rather than encoding or corrupting JPEG bytes.
Reduced motion skips effects, including if enabled mid-transition.

## Run locally

With Node.js 24.11 or newer and pnpm 12.23.0, run from this directory:

```sh
pnpm install --frozen-lockfile
pnpm dev --host 127.0.0.1
pnpm check
pnpm test
pnpm build
```

Open the loopback URL Vite prints. The browser needs access to the ArcGIS
services. Try Play with Crossfade, switch to another preset, then Play again
to return to Domplein. Pan or zoom, then use Play to resume
the comparison. Turn on reduced motion and Play again for a direct cut.

The layout uses the collection's [light theme](../shared/example-theme.css).
Keep the local `src/example-theme.css` copy byte-identical so the example also
runs on its own and in the catalog editor. The footer shows the full live
Esri and contributor attribution instead of repeating it over the scene.

## How it works

The RenderNode retains the outgoing `final-color` framebuffer, then the
controller uses `goTo` without animation and waits for the destination to settle.
During playback, it samples the outgoing and live color textures into a separate
managed output; depth/stencil and any emissive attachment come from the live
input. When the effect ends it returns unmodified live color. Controls and
attribution are outside the effect. No screenshot is taken and no pixels pass
through the CPU for playback.

Most presets reuse public shader bodies and parameters from
[VFX-JS](https://github.com/fand/vfx-js) (MIT, core 1.7.0 / transitions 0.1.3);
no VFX DOM renderer is started. Pixelsort orders short horizontal runs by
luminance on the GPU. Datamosh feeds the previous result through alternating
working buffers with block-dependent motion and destination refresh. JPEG Glitch
simulates chroma subsampling, coarse quantization, and damaged blocks with a
shader. These are screen effects, not motion estimates from the Utrecht scene.

A timeout, interruption, or GPU effect failure releases the hold and reports
what happened. The transition does not load tiles any faster. For a comparison
without experimental APIs, see the repository's screenshot-based
[`viewpoint-jump-scene`](../viewpoint-jump-scene).

## Data and references

- [Utrecht integrated mesh](https://www.arcgis.com/home/item.html?id=8659b0469b684ff7bdef26ab7740b7d1):
  Kavel10 and Esri Nederland. The demo streams these sample 3D tiles; none are
  bundled. Esri and contributors provide imagery and terrain; see live credits.
- Bookmarks match the screenshot companion. Positions use WGS84 except the
  authored Park Lepelenburg camera in Web Mercator; elevations are meters and
  heading and tilt are degrees. There are no observation times or interpolated
  geographic positions.
- Esri: [RenderNode reference](https://developers.arcgis.com/javascript/latest/references/core/views/3d/webgl/RenderNode/)
  and [Custom RenderNode – Cross-fade slide transition](https://developers.arcgis.com/javascript/latest/sample-code/custom-render-node-xfade/).
