import type { Dimension, Place } from "./bookmarks.ts";

export interface DemoConfig {
  readonly title: string;
  readonly eyebrow: string;
  readonly description: string;
  readonly mode: "jump" | "handoff" | "lab";
  readonly dimension: Dimension;
  readonly initial: Place;
}
