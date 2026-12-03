# Electricity across European borders

Play five 15-minute physical-flow snapshots for part of Europe. Choose CH–FR
in **Border focus**, then compare 07:45 UTC (FR → CH, −0.429 GW) with 08:00 UTC
(CH → FR, +0.052 GW). Only direction and magnitude change; endpoints and the
canonical stroke stay fixed. Choose Europe overview to restore the full map.
The times are UTC and intervals are held, not interpolated.

The six [Energy-Charts API v2 CBPF](https://api.energy-charts.info/) responses
from **Energy-Charts.info, Fraunhofer ISE** carry
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Queried December 2,
2026: `/v2/cbpf?country={ch,de,fr,es,pl,no}&start=2025-01-02T07:30Z&end=2025-01-02T08:30Z`
(one request per country). The fixture retains all five data rows per country,
including ISO offsets, source signs and GW values. The union of their 29
interfaces is not a Europe-wide inventory; the `sum` series is not an interface.

When both ends report, choose the first finite value in CH → DE → FR → ES → PL
→ NO priority, not the sum or average. A reported zero wins over lower-priority
data; absent or null entries do not. Source-positive means import into the
reporting country. In the app, positive means flow from the first country in the
border label to the second; negative means the reverse. Width is scaled by
absolute GW; missing is dashed and reported zero is gray and solid. Country
anchors are indicative. Native CIM motion indicates direction, not travel speed.
If the map cannot reframe the selection, the selected readings remain available.

Run `pnpm install --frozen-lockfile`, `pnpm check`, `pnpm test`, `pnpm build`,
and `pnpm preview` with Node 24.11+ and pnpm 12.23.0. WebGL2 and network access
to the basemap and versioned SDK CDN are required for the map.
