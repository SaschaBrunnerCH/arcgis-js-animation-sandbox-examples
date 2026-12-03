# Ridgecrest: after the M6.4

A Mojave atlas and a synchronized 3D depth cutaway replay six USGS earthquake
occurrences from July 4, 2019. Switch from **Compare** to **2D Epicenters**
or **3D Depth** without changing the replay time or selected event. Play or
scrub; future events appear only as timeline ticks, with the next tick taller.
Rewinding removes later markers and clears an ineligible
selection. Select a recorded event to highlight it in both views; reset returns
to the M6.4. During playback, two amber rings expand and fade from each new
epicenter and depth marker. They are cues for event time, not seismic waves,
shaking intensity, or the area where the quake was felt.

The [frozen six-event FDSN extract](https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&starttime=2019-07-04&endtime=2019-07-08&latitude=35.77&longitude=-117.60&maxradiuskm=65&minmagnitude=4&orderby=time-asc&limit=6)
credits USGS and the Southern California Seismic Network. WGS84 coordinates are
unchanged. USGS reports the source-dependent
[catalog depth](https://earthquake.usgs.gov/data/comcat/data-eventterms.php#depth)
in kilometres, positive down. The M6.4 is at 10.5 km; all points in the cutaway
are placed at `-depth_km × 1000` metres relative to a schematic plane, not local
terrain or a vertical datum. Both views use Esri World Hillshade. In 3D it
covers the opaque, flat 0 km plane; the cutaway camera starts below it so
shallow earthquakes remain visible. For a different region, update the cutaway
bounds and camera in `src/main.ts` along with the event extract.
This historical subset is not a forecast, warning, or complete catalog.

Requires WebGL2 and network access to the versioned SDK CDN and relief service.
If the cutaway cannot render, the 2D atlas and timeline remain usable. Reduced
motion disables playback and the ripples; seeking stays available.

Run `pnpm install --frozen-lockfile`, `pnpm check`, `pnpm test`, `pnpm build`,
and `pnpm preview` with Node 24.11+ and pnpm 12.23.0.
