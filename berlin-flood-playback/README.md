# Compare exact and smooth flood playback

Replay the same hypothetical UrbanFloodCast **Berlin I** design storm as a
2D depth canvas and an ArcGIS local 3D water surface. The simulation applies
150 mm of rain in its first hour and continues for an hour afterward. This is
not an observed storm, a flood forecast or an assessment of impacts.

## Run and compare

Use Node.js 24.11 or newer and pnpm 12.23.0. In this directory:

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm check
pnpm test
pnpm build
```

ArcGIS Maps SDK 5.2.9 uses its default versioned CDN assets; the local scene
uses WebGL2 and has no basemap, elevation service or API key. RenderNode is
experimental and may change between SDK versions. Open the demo over HTTPS
or localhost so Web Crypto can verify each crop's SHA-256 before playback.

The demo opens paused in **Smooth** at `00:00:00`. **Play** advances the
shared elapsed model clock at four model minutes per real second, in whole
model seconds. Exact holds the preceding saved field; **Smooth** linearly
blends the two adjacent saved depths. Seek with the slider (including arrow
keys and Home/End), which pauses playback. Change modes without moving the
clock; for example, compare the modes
at `00:07:30` and then at the saved `00:10:00` stop. **Reset** pauses and restores
Smooth at `00:00:00`. Playback holds at `02:00:00`; **Replay** starts the current
mode from zero. Reduced motion disables continuous playback, not seeking or
comparing modes.

The tilted 3D view adds illustrative buildings for scale. They are not actual
Berlin footprints, do not affect the model depths, and are not drawn in 2D.

## How both views agree

- **`2d-3d`**: The canvas samples the same triangles used for the scene. The
  3D water surface is matching terrain elevation plus depth, with no vertical
  exaggeration. The terrain is shifted to a local zero at the crop's minimum
  elevation, not placed on a real map. Columns grow to the right and source
  rows downward in the 2D view; this is not a compass orientation.
- **`rendernode`**: The terrain and water share indexed geometry over the
  valid pixel footprints. Each cell has its original center value and corner
  values averaged from finite neighbors that share edges around the corner.
  Cells that only touch diagonally across NoData do not share a corner value.
  Updating the mesh's depth attribute supplies new heights and colors; the
  scene's WebGL depth buffer occludes water behind terrain.
- **`replay-simulation`**: Twenty-five saved fields cover two elapsed hours,
  one every five minutes. Both modes use the unblended field at each saved
  time. Smooth interpolates depth before finding the shoreline and does not
  supply new simulation results or resolve flow around barriers.
- **`scalar-grid`**: All panels use one fixed 0.01–1.6 m depth scale. Cells
  beyond the domain never get triangles or depth colors. The rendered shoreline
  is the interpolated depth contour above 0.01 m; shallower in-domain values
  display as dry. The source values, including shallow positives, are retained.

## Source and reproducible crop

Qingsong Xu, Leon Frederik De Vos, Yilei Shi, Nils Rüther, Axel Bronstert and
Xiao Xiang Zhu, *Urban Flood Modeling and Forecasting with Deep Neural
Operator* (UrbanFloodCast v3), [DOI 10.5281/zenodo.15700880](https://doi.org/10.5281/zenodo.15700880),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

`src/berlin-depth.json` repacks the matching `DEM.tif` and all 25 numbered
`H.tif` fields for `BerlinI / Block_150mm_1h`. The 104 × 80 crop uses rows
`[312,392)` × columns `[344,448)` at 1 m resolution. The TIFFs provide no
geographic CRS or vertical datum. Each plane is base64-encoded row-major
little-endian float32 with source NaNs intact. A separate byte mask identifies
the 4,653 finite cells. For each plane the JSON records the ZIP member name,
the original TIFF SHA-256, and the cropped byte SHA-256.

From this example's directory in a full source checkout, use Python 3.12:

```sh
python3.12 -m venv .local/python
.local/python/bin/python -m pip install remotezip==0.12.3 rasterio==1.5.2 numpy==2.5.5
.local/python/bin/python tools/prepare_depth.py .local/berlin-depth.json
cmp src/berlin-depth.json .local/berlin-depth.json
```

The script range-reads the ZIP64 directory and selected members, not the
full 7.34 GB archive. It checks matching raster metadata, finite masks, and
nonnegative depths. It is not needed to run or build the example.
