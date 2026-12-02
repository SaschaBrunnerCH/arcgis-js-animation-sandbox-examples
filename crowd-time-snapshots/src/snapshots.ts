import { epoch, times, tracks } from "./tracks.ts";

export const dates = times.map((seconds) => new Date(epoch + seconds * 1000));

export const observations = tracks.flatMap(({ id, group, samples }, agent) => samples.map(({ x, y, heading }, step) => ({
  x,
  y,
  attributes: {
    objectId: agent * times.length + step + 1,
    person: id,
    personNumber: agent + 1,
    group,
    heading,
    observed: dates[step].getTime(),
  },
})));
