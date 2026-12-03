import { DEPTH_SCALE, DRY, NO_DATA, isWet, type Fixture } from "./playback.ts";

type Triangle = { a: number; b: number; c: number; wa: number; wb: number; wc: number };

export function buildGrid({ width, height, domain, terrain }: Fixture) {
  const count = width * height;
  const corners = (width + 1) * (height + 1);
  const positions = new Float64Array((count + corners) * 3);
  const cells = new Uint16Array(count * 5);
  const contributors = new Int32Array(corners * 4).fill(-1);
  const splitCorners = new Map<number, { vertex: number; source: number }>();
  const splitPositions: number[] = [];
  const indices: number[] = [];
  const baseElevation = terrain.reduce((lowest, z) => Number.isFinite(z) ? Math.min(lowest, z) : lowest, Infinity);
  const sourceIndex = (x: number, y: number) => y * width + x;
  const cornerIndex = (x: number, y: number) => count + y * (width + 1) + x;
  const place = (i: number, x: number, y: number, elevation: number) => {
    positions.set([x - width / 2, height / 2 - y, elevation], i * 3);
  };

  for (let y = 0; y <= height; y++) {
    for (let x = 0; x <= width; x++) {
      const vertex = cornerIndex(x, y);
      const offset = (vertex - count) * 4;
      let n = 0;
      let sum = 0;
      for (let row = y - 1; row <= y; row++) {
        for (let col = x - 1; col <= x; col++) {
          if (col < 0 || col >= width || row < 0 || row >= height) continue;
          const i = sourceIndex(col, row);
          if (!domain[i]) continue;
          contributors[offset + n++] = i;
          sum += terrain[i];
        }
      }
      const first = contributors[offset];
      const second = contributors[offset + 1];
      // Two valid diagonal cells with neither edge neighbor must not share a vertex.
      if (n === 2 && first % width !== second % width && Math.floor(first / width) !== Math.floor(second / width)) {
        splitCorners.set(vertex, { vertex: count + corners + splitCorners.size, source: second });
        splitPositions.push(x - width / 2, height / 2 - y, terrain[second] - baseElevation);
        contributors[offset + 1] = -1;
        n = 1;
        sum = terrain[first];
      }
      place(vertex, x, y, n ? sum / n - baseElevation : 0);
    }
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = sourceIndex(x, y);
      if (!domain[i]) continue;
      place(i, x + 0.5, y + 0.5, terrain[i] - baseElevation);
      const ring = [cornerIndex(x, y), cornerIndex(x + 1, y), cornerIndex(x + 1, y + 1), cornerIndex(x, y + 1)]
        .map((vertex) => {
          const split = splitCorners.get(vertex);
          return split?.source === i ? split.vertex : vertex;
        });
      cells.set([i, ...ring], i * 5);
      for (let edge = 0; edge < 4; edge++) indices.push(i, ring[(edge + 1) % 4], ring[edge]);
    }
  }

  // The mesh covers exactly the union of valid pixel footprints, including holes.
  function triangle(cell: number, x: number, y: number): Triangle | undefined {
    if (!domain[cell]) return;
    const distances = [y, 1 - x, 1 - y, x];
    const edge = distances.indexOf(Math.min(...distances));
    const v = distances[edge];
    const u = [x, y, 1 - x, 1 - y][edge];
    return {
      a: cells[cell * 5], b: cells[cell * 5 + 1 + edge], c: cells[cell * 5 + 1 + (edge + 1) % 4],
      wa: 2 * v, wb: Math.max(0, 1 - u - v), wc: Math.max(0, u - v),
    };
  }

  function vertexDepth(centers: Float32Array, target: Float32Array) {
    target.set(centers);
    for (let corner = 0; corner < corners; corner++) {
      let n = 0;
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        const i = contributors[corner * 4 + k];
        if (i < 0) break;
        sum += centers[i];
        n++;
      }
      target[count + corner] = n ? sum / n : 0;
    }
    for (const { vertex, source } of splitCorners.values()) target[vertex] = centers[source];
  }

  const meshPositions = new Float64Array(positions.length + splitPositions.length);
  meshPositions.set(positions);
  meshPositions.set(splitPositions, positions.length);
  return { positions: meshPositions, indices: Uint16Array.from(indices), triangle, vertexDepth };
}

export type Grid = ReturnType<typeof buildGrid>;

export function paintDepth(canvas: HTMLCanvasElement, fixture: Fixture, grid: Grid) {
  const pixelsPerCell = 5;
  canvas.width = fixture.width * pixelsPerCell;
  canvas.height = fixture.height * pixelsPerCell;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("The browser could not create the 2D depth canvas.");
  const image = context.createImageData(canvas.width, canvas.height);
  const pixels = image.data;
  const triangles: (Triangle | undefined)[] = [];
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const col = (x + 0.5) / pixelsPerCell;
      const row = (y + 0.5) / pixelsPerCell;
      const cell = Math.floor(row) * fixture.width + Math.floor(col);
      const t = grid.triangle(cell, col % 1, row % 1);
      const i = triangles.length * 4;
      triangles.push(t);
      pixels.set(t ? DRY : NO_DATA, i);
      pixels[i + 3] = 255;
    }
  }

  return (depths: Float32Array) => {
    for (let p = 0; p < triangles.length; p++) {
      const t = triangles[p];
      if (!t) continue;
      const value = depths[t.a] * t.wa + depths[t.b] * t.wb + depths[t.c] * t.wc;
      const i = p * 4;
      if (!isWet(value)) {
        pixels.set(DRY, i);
        continue;
      }
      let hi = 1;
      while (hi < DEPTH_SCALE.length - 1 && value > DEPTH_SCALE[hi].meters) hi++;
      const from = DEPTH_SCALE[hi - 1];
      const to = DEPTH_SCALE[hi];
      const mix = Math.min(1, (value - from.meters) / (to.meters - from.meters));
      for (let k = 0; k < 3; k++) pixels[i + k] = from.rgb[k] + (to.rgb[k] - from.rgb[k]) * mix;
    }
    context.putImageData(image, 0, 0);
  };
}
