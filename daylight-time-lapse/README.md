# A day in Brest

Play or scrub the sun above Place de la Liberté on June 21, 2026. Compare
Morning (07:30 UTC), Noon (12:30 UTC, close to local solar noon), and Evening
(17:30 UTC). Pan, orbit, or zoom at any time; playback never moves the
camera and navigation does not change the sun time. Home restores the opening
view, while Reset restores Morning and shadows without moving the camera.
Turn object shadows off without changing the time to isolate the effect.
Reduced-motion mode retains the presets, scrubber and shadow toggle.

The 258 real building footprints and heights are from **IGN BD TOPO® v3**,
[published by IGN](https://www.data.gouv.fr/datasets/bd-topo-r) under the
[Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/).
The [Géoplateforme WFS](https://data.geopf.fr/wfs/ows) 2.0 `GetFeature` request
listed `BDTOPO_V3:batiment`, GeoJSON output, `SRSNAME=CRS:84` and
`BBOX=-4.4884,48.38925,-4.4824,48.3922,CRS:84` on December 2, 2026. The fixture
retains `cleabs`, `hauteur` (metres), and WGS84 polygon rings; it drops other
properties and source Z. Each footprint is extruded at its reported height on
a flat base. Roofs and terrain are not modeled; this is not solar analysis.

We did not adopt the Brest hosted scene service: the public item advertises
use in ArcGIS Pro and Scene Viewer and has separate Esri hosted terms.
No scene tiles are downloaded by the app or redistributed.

Run `pnpm install --frozen-lockfile`, `pnpm check`, `pnpm test`, `pnpm build`,
and `pnpm preview` with Node 24.11+ and pnpm 12.23.0. WebGL2 and the versioned
SDK CDN are required; building data are bundled.
