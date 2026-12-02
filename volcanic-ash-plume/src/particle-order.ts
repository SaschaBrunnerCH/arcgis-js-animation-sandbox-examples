import { stride, type ParticleStream } from "./emitter.ts";

export interface ParticleSource extends ParticleStream {
  origin: Float64Array;
}

export const sortedStride = stride + 1;

export function createParticleOrder(sources: readonly ParticleSource[]) {
  const capacity = sources.reduce((sum, source) => sum + source.vertices.length / stride, 0);
  const unsorted = new Float32Array(capacity * sortedStride);
  const vertices = new Float32Array(unsorted.length);
  const order = new Uint32Array(capacity);
  const localView = new Float64Array(12);
  const farToNear = (a: number, b: number) => unsorted[a + 2] - unsorted[b + 2];

  function collect(seconds: number, view: ArrayLike<number>) {
    let active = 0;
    for (let sourceIndex = 0; sourceIndex < sources.length; sourceIndex++) {
      const { origin, vertices: source, sample } = sources[sourceIndex];
      const count = sample(seconds);
      if (!count) continue;

      // Combine Earth-sized translations before narrowing to camera-space floats.
      for (let col = 0; col < 4; col++) {
        const i = col * 4;
        for (let row = 0; row < 3; row++) {
          localView[col * 3 + row] = view[row] * origin[i] + view[4 + row] * origin[i + 1]
            + view[8 + row] * origin[i + 2] + view[12 + row] * origin[i + 3];
        }
      }

      for (let i = 0; i < count * stride; i += stride) {
        const offset = active * sortedStride;
        order[active++] = offset;
        for (let row = 0; row < 3; row++) {
          unsorted[offset + row] = localView[row] * source[i] + localView[row + 3] * source[i + 1]
            + localView[row + 6] * source[i + 2] + localView[row + 9];
        }
        for (let j = 3; j < stride; j++) unsorted[offset + j] = source[i + j];
        unsorted[offset + stride] = sourceIndex;
      }
    }

    // The camera looks down -Z. Composite all materials in one far-to-near draw.
    order.subarray(0, active).sort(farToNear);
    for (let i = 0; i < active; i++) {
      for (let j = 0; j < sortedStride; j++) vertices[i * sortedStride + j] = unsorted[order[i] + j];
    }
    return active;
  }

  return { vertices, collect };
}
