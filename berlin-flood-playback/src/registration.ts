// Independently fitted to Berlin's DGM1 terrain, not supplied by UrbanFloodCast.
export const registration = {
  wkid: 25833,
  firstCenterEasting: 391693,
  firstCenterNorthing: 5819446,
  cellSizeMeters: 6,
} as const;

export function sourceCoordinate(column: number, row: number): [number, number] {
  const { firstCenterEasting, firstCenterNorthing, cellSizeMeters } = registration;
  return [firstCenterEasting + column * cellSizeMeters, firstCenterNorthing - row * cellSizeMeters];
}

export function cropCoordinate(
  grid: { rowStart: number; columnStart: number }, column: number, row: number,
): [number, number] {
  // Crop coordinates use pixel edges; integer source coordinates denote centers.
  return sourceCoordinate(grid.columnStart + column - 0.5, grid.rowStart + row - 0.5);
}
