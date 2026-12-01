import { MIN_THICKNESS, thicknessColor } from "./replay.ts";

type Grid = { width: number; height: number; affine: readonly number[] };

const GROUND_CLEARANCE = 2;

export function buildSurface(grid: Grid, cells: readonly (readonly number[])[], elevationAt: (x: number, y: number) => number) {
  const [dx, , xmin, , dy, ymax] = grid.affine;
  const stride = grid.width + 1;
  const corners = new Map<number, { index: number; sum: number; count: number }>();
  const faces: number[] = [];
  const boundary: number[] = [];
  const active = new Map(cells.filter(([, value]) => value >= MIN_THICKNESS).map(([index, value]) => [index, value]));

  function occupied(row: number, col: number) {
    return row >= 0 && row < grid.height && col >= 0 && col < grid.width && active.has(row * grid.width + col);
  }

  function corner(row: number, col: number, cellRow: number, cellCol: number, thickness: number) {
    const otherCol = col * 2 - 1 - cellCol;
    // Keep diagonally touching cells from sharing a non-manifold wall edge.
    const split = cellRow === row && occupied(row - 1, otherCol) &&
      !occupied(row - 1, cellCol) && !occupied(row, otherCol);
    const key = 2 * (row * stride + col) + Number(split);
    const vertex = corners.get(key);
    if (vertex) {
      vertex.sum += thickness;
      vertex.count++;
      return vertex.index;
    }

    const index = corners.size;
    corners.set(key, { index, sum: thickness, count: 1 });
    return index;
  }

  for (const [index, thickness] of active) {
    const row = Math.floor(index / grid.width);
    const col = index % grid.width;
    const nw = corner(row, col, row, col, thickness);
    const ne = corner(row, col + 1, row, col, thickness);
    const sw = corner(row + 1, col, row, col, thickness);
    const se = corner(row + 1, col + 1, row, col, thickness);
    faces.push(nw, sw, ne, ne, sw, se);
    if (!occupied(row, col - 1)) boundary.push(nw, sw);
    if (!occupied(row + 1, col)) boundary.push(sw, se);
    if (!occupied(row, col + 1)) boundary.push(se, ne);
    if (!occupied(row - 1, col)) boundary.push(ne, nw);
  }

  const position = new Float64Array(corners.size * 3);
  const thickness = new Float64Array(corners.size);
  const color = new Uint8Array(corners.size * 4);
  for (const [key, { index, sum, count }] of corners) {
    const cornerIndex = Math.floor(key / 2);
    const x = xmin + (cornerIndex % stride) * dx;
    const y = ymax + Math.floor(cornerIndex / stride) * dy;
    const z = elevationAt(x, y);
    if (!Number.isFinite(z)) throw new Error(`Missing LV95 ground elevation at ${x}, ${y}.`);
    const value = sum / count;
    position.set([x, y, z + GROUND_CLEARANCE], index * 3);
    thickness[index] = value;
    color.set(thicknessColor(value), index * 4);
  }
  return { position, thickness, color, faces: Uint32Array.from(faces), boundary };
}

export function meshBuffers(surface: ReturnType<typeof buildSurface>, scale: number, solid: boolean) {
  const { position: base, thickness, color: topColor, faces: topFaces, boundary } = surface;
  const position = new Float64Array(base.length * (solid ? 2 : 1));
  position.set(base);
  for (let i = 0; i < thickness.length; i++) position[i * 3 + 2] += thickness[i] * scale;
  if (!solid) return { position, color: topColor, faces: topFaces };

  position.set(base, base.length);
  const color = new Uint8Array(topColor.length * 2);
  color.set(topColor);
  for (let i = 0; i < topColor.length; i++) {
    color[topColor.length + i] = i % 4 === 3 ? topColor[i] : topColor[i] * 0.6;
  }

  const offset = thickness.length;
  const faces = new Uint32Array(topFaces.length * 2 + boundary.length * 3);
  faces.set(topFaces);
  let next = topFaces.length;
  for (let i = 0; i < topFaces.length; i += 3) {
    faces.set([topFaces[i] + offset, topFaces[i + 2] + offset, topFaces[i + 1] + offset], next);
    next += 3;
  }
  for (let i = 0; i < boundary.length; i += 2) {
    const [a, b] = [boundary[i], boundary[i + 1]];
    faces.set([b, a, a + offset, b, a + offset, b + offset], next);
    next += 6;
  }
  return { position, color, faces };
}
