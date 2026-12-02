import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { pose, roundedBlock } from "./rig.ts";
import { groupColors } from "./tracks.ts";

const directory = process.argv[2];
if (!directory) throw new Error("Specify a destination directory for the three original standing models.");
const geometry = roundedBlock();
for (let offset = 0; offset < geometry.length; offset += 3) {
  const y = geometry[offset + 1];
  geometry[offset + 1] = geometry[offset + 2];
  geometry[offset + 2] = -y;
}
const buffer = Buffer.from(geometry.buffer);
const linear = (value: number) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;

for (const [group, name] of ["teal", "ochre", "violet"].entries()) {
  const parts = pose(0, 0, 0, groupColors[group]);
  const colors = [...new Set(parts.map(({ color }) => color))];
  const asset = {
    asset: { version: "2.0", generator: "Crowd replay standing pose" },
    scene: 0,
    scenes: [{ nodes: parts.map((_, i) => i) }],
    nodes: parts.map(({ center: [x, y, z], size: [width, depth, height], tilt, color }) => ({
      mesh: colors.indexOf(color),
      translation: [x, z, -y],
      rotation: [Math.sin(tilt / 2), 0, 0, Math.cos(tilt / 2)],
      scale: [width, height, depth],
    })),
    meshes: colors.map((_, material) => ({ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, material }] })),
    materials: colors.map((color) => {
      const rgb = Number.parseInt(color.slice(1), 16);
      return { pbrMetallicRoughness: { baseColorFactor: [16, 8, 0].map((shift) => linear(((rgb >> shift) & 255) / 255)).concat(1),
        metallicFactor: 0, roughnessFactor: .93 } };
    }),
    buffers: [{ byteLength: buffer.length, uri: `data:application/octet-stream;base64,${buffer.toString("base64")}` }],
    bufferViews: [{ buffer: 0, byteLength: buffer.length, byteStride: 24, target: 34962 }],
    accessors: [
      { bufferView: 0, byteOffset: 0, componentType: 5126, count: geometry.length / 6, type: "VEC3",
        min: [-.5, -.5, -.5], max: [.5, .5, .5] },
      { bufferView: 0, byteOffset: 12, componentType: 5126, count: geometry.length / 6, type: "VEC3" },
    ],
  };
  writeFileSync(join(directory, `${name}.gltf`), `${JSON.stringify(asset)}\n`);
}
