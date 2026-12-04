# Compare exact and smooth flood playback

Replay the same hypothetical UrbanFloodCast **Berlin I** design storm as a
2D depth diagnostic and a tilted ArcGIS 3D scene of the Berlin neighborhood. The simulation applies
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

ArcGIS Maps SDK 5.2.9 uses its default versioned CDN assets. The demo needs
WebGL2 and network access to Esri's public
[OpenStreetMap 3D Buildings & Trees WebScene](https://www.arcgis.com/home/item.html?id=037cceb0e24440179dbd00846d2a8c4f),
including its OpenStreetMap vector basemap, terrain, and 3D buildings and trees.
No API key or sign-in is used. If the scene or terrain fails to start,
the controls stay disabled and the demo shows an error. RenderNode is
experimental and may change between SDK versions. Open over HTTPS or localhost
so Web Crypto can verify each crop's SHA-256 before playback.

The demo opens paused in **Smooth** at `00:00:00`. **Play** advances the
shared elapsed model clock at four model minutes per real second, in whole
model seconds. Exact holds the preceding saved field; **Smooth** linearly
blends the two adjacent saved depths. Seek with the slider (including arrow
keys and Home/End), which pauses playback. Change modes without moving the
clock; for example, compare the modes
at `00:07:30` and then at the saved `00:10:00` stop. **Reset** pauses and restores
Smooth at `00:00:00` and refits the tilted view to the crop. Playback holds at `02:00:00`; **Replay** starts the current
mode from zero. Reduced motion disables continuous playback, not seeking or
comparing modes.

## How both views agree

- **`2d-3d`**: The canvas samples the same triangles used for the scene.
  Columns increase eastward and rows southward in the fitted UTM grid.
  In 3D, the same modeled depths are drawn above the current display ground
  at 1:1 scale. This does not reconstruct absolute modeled water elevations;
  the model DEM and the display ground have different sampling and no confirmed
  common vertical datum. City buildings are scene context, not model obstacles.
- **`rendernode`**: Both views use indexed triangles over the
  valid pixel footprints. Each cell has its original center value and corner
  values averaged from finite neighbors that share edges around the corner.
  Cells that only touch diagonally across NoData do not share a corner value.
  Updating the mesh's depth attribute supplies new heights and colors. The
  scene's WebGL depth buffer occludes water behind terrain and buildings.
  The base mesh is resampled as displayed terrain refines. Differences
  between the mesh and the display terrain can still obscure very shallow water.
  Seeking with reduced motion uses the pinned SDK's static redraw mode so it
  does not depend on the scene's animation loop.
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
`[312,392)` × columns `[344,448)` at a fitted 6 m spacing (624 × 480 m).
The TIFFs provide no geographic CRS or vertical datum. Each plane is base64-encoded row-major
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

### Independent horizontal registration

The [study-area figure](https://github.com/HydroPML/UrbanFloodCast/blob/f08846a1d0ed5a82d9241d2229df8ec8997ebfd5/Figures/Figures02.png)
identifies the neighborhood but does not publish an authoritative pixel
transform. The fitted grid puts the first source pixel center at
E 391693, N 5819446 in ETRS89 / UTM zone 33N (EPSG:25833). Each column
steps 6 m east and each row steps 6 m south. Applying a half-cell
offset to convert centers to edges gives crop bounds E 393754–394378,
N 5817097–5817577.

To check the fit, mosaic the six official
[Berlin DGM1](https://gdi.berlin.de/data/dgm1/atom/) tiles with eastings
390, 392 and 394 km and northings 5816 and 5818 km. Use the figure's
coordinate ticks and footprint to initialize the fit. Bilinearly sample
DGM1 at source centers and fit the origin and spacing using every third
source row and column outside the crop, minimizing squared elevation
residuals after removing their median and clipping their magnitudes at 2 m.
Refit the origin at 6 m spacing and round the origin to whole metres.
At the 4,653 held-out crop centers, the rounded fit gives a raw elevation MAE
of 0.124 m and correlation of 0.996. Shifting it by ±6 m along either axis
raises MAE to 0.244–0.293 m. These are terrain match statistics, not survey
accuracy or evidence of publisher-supplied georeferencing.
