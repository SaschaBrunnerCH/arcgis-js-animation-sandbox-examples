import ObjectSymbol3DLayer from "@arcgis/core/symbols/ObjectSymbol3DLayer.js";
import PointSymbol3D from "@arcgis/core/symbols/PointSymbol3D.js";
import teal from "./teal.gltf?url";
import ochre from "./ochre.gltf?url";
import violet from "./violet.gltf?url";

const models = [teal, ochre, violet];

export function personLayer(group: number) {
  return new ObjectSymbol3DLayer({
    resource: { href: new URL(models[group], document.baseURI).href },
    height: 1.72,
    anchor: "bottom",
  });
}

export function personSymbol(group: number) {
  return new PointSymbol3D({ symbolLayers: [personLayer(group)] });
}
