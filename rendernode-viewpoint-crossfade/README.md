# GPU Viewpoint Transitions · Utrecht

Jump between Utrecht overview, Domplein, and Park Lepelenburg in a single
interactive ArcGIS SceneView. The camera cuts rather than flies. Crossfade is
the default; the selector offers all 17 Map Transition Lab choices, including
Cut. Selecting an effect alone never plays it.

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
services. Try a bookmark with Crossfade, switch to another preset, then return
to the first bookmark. Pan or zoom once the status reports that the jump is
finished. Turn on reduced motion and choose another bookmark for a direct cut.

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
