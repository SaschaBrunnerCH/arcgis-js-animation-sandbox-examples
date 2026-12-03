# Live buses across Boston

Follow MBTA routes 1, 15, 23, 28, and 66 across Boston, Brookline, and Cambridge.
Muted dashed lines show the MBTA's published route geometry underneath the
live markers and recent trails. They are loaded once, separately from the
vehicle feed, and do not constrain the animation.
**Smooth** defaults to 60 seconds behind the incoming feed so it can animate
between two reports at their original pace. While it collects those reports,
the map shows the latest positions and labels the strip's start as the target
map time. A countdown starts once a usable pair of reports is ready. When
that pair brackets the target time, the map switches to delayed playback.
Choose **30 s** to trade latency for a greater chance of running out of
reports, or choose **Live** to briefly ease to each newer report as it
arrives. The map clock shows Boston time. Switching displays samples the
selected time immediately and leaves the camera alone.

The buffer strip shows the selected 30- or 60-second window from **Map
time** to **Now**. Marks are queued reports placed by their observation
times, not their arrival times. The counts show how many reports and
distinct buses are queued, and which buses are waiting for a usable next
report or were omitted from a successful poll. Open **Gap details** to
see the per-bus details when there are gaps. The incoming feed status
separately reports a working, empty, stale or failed feed.

Blue squares indicate that the latest report at the displayed time puts the
bus at a transit stop, not exactly when it stopped or left.
Trails show up to one minute of connected reports
at the displayed time and do not bridge report gaps. Straight lines are
illustrative, not the route taken or a prediction.
There is no replay file, recording, simulated data, or trip planning.

## Run locally

Use Node.js 24.11 or newer and pnpm 12.23.0. In this directory:

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm dev
```

Open the loopback URL printed by Vite. Run `pnpm check`, `pnpm test`, and
`pnpm build` to validate the example. The map needs WebGL2 and an internet
connection for the unsigned Esri Streets basemap, SDK assets, and transit feed.
Pan and use Zoom and Home while the observations update; changes to buses do
not move the camera. With reduced motion enabled, Smooth steps to the latest
observation at or before map time, and Live applies new reports without easing.

## Source and limitations

Vehicle data is provided by
[MassDOT](https://www.mass.gov/orgs/massachusetts-department-of-transportation)
under its [data license](https://cdn.mbta.com/sites/default/files/2023-08/mbta-massdot-develop-license-agreement.pdf).
The official [MBTA V3 Vehicles](https://www.mbta.com/developers/v3-api)
endpoint is the provider's JSON:API representation of its realtime data.
For the five selected routes the browser requests vehicle IDs, WGS84 latitude/longitude,
`updated_at`, and `current_status` directly, and loads their published geometry from
the MBTA Shapes endpoint. Neither request uses credentials or a proxy. There is no
affiliation or endorsement. Basemap credits are shown in the map.

The visible app polls about every 15 seconds with one request at a time;
it stops polling and updating markers while hidden, resamples on return and
backs off on HTTP 429. Reports more than 90 seconds old are not current.
A vehicle with a null coordinate or update time has no usable observation;
a malformed collection is treated as a feed error. An empty feed is not
an outage, and neither indicates whether bus service is running.

Smooth playback can still show already received segments during an empty,
stale or failed response. It never bridges an omission or a gap longer than
45 seconds. With no usable next report, a marker stays at its last report,
marked **Last known**, for up to 30 seconds on the map clock. The buffer
retains at most three minutes and 16 observations per ID in a bounded working
set in the tab's memory. Nothing is written to storage.

Live first sightings appear in place. A changed position eases to the exact
new report in 850 ms, then stays there. A failed or stale feed leaves retained
positions marked **Last known**; an empty response clears the Live map.
Older or repeated reports cannot bring back a recently removed marker.
