import { deepEqual, throws } from "node:assert/strict";
import { test } from "node:test";
import { parseRoutePaths } from "../src/route-shapes.ts";

const shape = (polyline: string) => ({ type: "shape", attributes: { polyline } });

test("MBTA route polylines decode to separate longitude-latitude paths", () => {
  deepEqual(parseRoutePaths({ data: [shape("_p~iF~ps|U_ulLnnqC_mqNvxq`@"), shape("??_pR~oR")] }), [
    [[-120.2, 38.5], [-120.95, 40.7], [-126.453, 43.252]],
    [[0, 0], [-.1, .1]],
  ]);
});

test("route shape failures do not produce a success-shaped empty line", () => {
  throws(() => parseRoutePaths({ data: [] }), /Shapes JSON:API/);
  throws(() => parseRoutePaths({ data: [shape("??_pR~o")] }), /Invalid encoded/);
  throws(() => parseRoutePaths({ data: [shape("??")] }), /at least two points/);
});
