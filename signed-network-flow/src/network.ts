export const NODES = {
  austria: { code: "AT", coordinate: [14.1, 47.15] },
  belgium: { code: "BE", coordinate: [4.5, 50.85] },
  ch: { code: "CH", coordinate: [8.14, 46.83] },
  czech_republic: { code: "CZ", coordinate: [15.15, 49.75] },
  denmark: { code: "DK", coordinate: [9.4, 56.15] },
  es: { code: "ES", coordinate: [-3.45, 41.1] },
  finland: { code: "FI", coordinate: [25.1, 62.1] },
  france: { code: "FR", coordinate: [2.4, 46.8] },
  germany: { code: "DE", coordinate: [10.0, 51.2] },
  italy: { code: "IT", coordinate: [11.9, 44.1] },
  lithuania: { code: "LT", coordinate: [23.9, 55.35] },
  luxembourg: { code: "LU", coordinate: [6.15, 49.65] },
  netherlands: { code: "NL", coordinate: [5.4, 52.3] },
  norway: { code: "NO", coordinate: [8.5, 61.5] },
  poland: { code: "PL", coordinate: [19.25, 52.1] },
  portugal: { code: "PT", coordinate: [-8.0, 39.9] },
  slovakia: { code: "SK", coordinate: [19.45, 48.75] },
  sweden: { code: "SE", coordinate: [15.3, 60.2] },
  ukraine: { code: "UA", coordinate: [26.7, 49.3] },
  united_kingdom: { code: "GB", coordinate: [-1.6, 53.0] },
} as const;

type NodeId = keyof typeof NODES;

export const REPORTERS = [
  { country: "ch", node: "ch", series: "switzerland" },
  { country: "de", node: "germany", series: "germany" },
  { country: "fr", node: "france", series: "france" },
  { country: "es", node: "es", series: "spain" },
  { country: "pl", node: "poland", series: "poland" },
  { country: "no", node: "norway", series: "norway" },
] as const;

export type Reporter = (typeof REPORTERS)[number]["country"];
const pairs = [
  ["ch", "france"], ["ch", "germany"], ["ch", "austria"], ["ch", "italy"],
  ["germany", "austria"], ["germany", "belgium"], ["germany", "czech_republic"],
  ["germany", "denmark"], ["germany", "france"], ["germany", "luxembourg"],
  ["germany", "netherlands"], ["germany", "norway"], ["germany", "poland"], ["germany", "sweden"],
  ["france", "belgium"], ["france", "italy"], ["france", "es"], ["france", "united_kingdom"],
  ["es", "portugal"],
  ["poland", "czech_republic"], ["poland", "lithuania"], ["poland", "slovakia"],
  ["poland", "sweden"], ["poland", "ukraine"],
  ["norway", "denmark"], ["norway", "finland"], ["norway", "netherlands"],
  ["norway", "sweden"], ["norway", "united_kingdom"],
] as const satisfies readonly (readonly [NodeId, NodeId])[];

export const EDGES = pairs.map(([from, to]) => ({ id: `${from}:${to}`, from, to }));
export type Edge = (typeof EDGES)[number];
export const borderName = ({ from, to }: Edge) => `${NODES[from].code}–${NODES[to].code}`;
export const seriesId = (node: NodeId) => REPORTERS.find(reporter => reporter.node === node)?.series ?? node;
