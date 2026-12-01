export const MIN_THICKNESS = 0.1;

export function thicknessColor(value: number): [number, number, number, number] {
  const fraction = Math.min(1, Math.max(0, (value - MIN_THICKNESS) / (3.2 - MIN_THICKNESS)));
  return [57 - 50 * fraction, 176 - 142 * fraction, 231 - 82 * fraction, 255];
}

export function frameAt(frames: readonly { elapsedSeconds: number }[], elapsedSeconds: number): number {
  return Math.max(0, frames.findLastIndex((frame) => frame.elapsedSeconds <= elapsedSeconds));
}

export function cellIndexAt(
  grid: { width: number; height: number; affine: readonly number[] },
  x: number,
  y: number,
): number | undefined {
  const [dx, , xmin, , dy, ymax] = grid.affine;
  const col = Math.floor((x - xmin) / dx);
  const row = Math.floor((y - ymax) / dy);
  return col >= 0 && col < grid.width && row >= 0 && row < grid.height ? row * grid.width + col : undefined;
}

export function thicknessAt(frame: { cells: readonly (readonly number[])[] }, index: number): number {
  return frame.cells.find(([cell]) => cell === index)?.[1] ?? 0;
}
