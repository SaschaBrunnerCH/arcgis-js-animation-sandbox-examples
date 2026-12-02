import Graphic from "@arcgis/core/Graphic.js";
import GraphicsLayer from "@arcgis/core/layers/GraphicsLayer.js";
import { personSymbol } from "./person.ts";
import { openPlaza, point } from "./plaza.ts";
import { enableReplay, showReplayError } from "./replay.ts";
import { defaultPeople, sampleTrack, tracks } from "./tracks.ts";

async function setup() {
  const { view, map } = await openPlaza();
  const people = tracks.map((track) => {
    const start = sampleTrack(track, 0);
    const symbol = personSymbol(track.group, start.heading);
    const graphic = new Graphic({ geometry: point(start.x, start.y), symbol, attributes: { id: track.id } });
    return { track, graphic, heading: start.heading };
  });
  const graphics = people.map(({ graphic }) => graphic);
  let visible = defaultPeople;
  const crowd = new GraphicsLayer({
    title: "Interpolated crowd",
    elevationInfo: { mode: "on-the-ground" },
    graphics: graphics.slice(0, visible),
  });
  map.add(crowd);
  await view.whenLayerView(crowd);
  enableReplay(view, (seconds, count) => {
    if (count < visible) crowd.removeMany(graphics.slice(count, visible));
    for (let index = 0; index < count; index++) {
      const person = people[index];
      const { track, graphic } = person;
      const { x, y, heading } = sampleTrack(track, seconds);
      if (heading !== person.heading) {
        graphic.symbol = personSymbol(track.group, heading);
        person.heading = heading;
      }
      graphic.geometry = point(x, y);
    }
    if (count > visible) crowd.addMany(graphics.slice(visible, count));
    visible = count;
  });
}

setup().catch(showReplayError);
