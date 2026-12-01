type Position = { x: number; y: number };
type Observation = Position & { time: number };

export function parseObservations(rows: readonly (Position & { time: string })[]): Observation[] {
  if (rows.length < 2) throw new Error("Provide at least two observations.");
  const result = rows.map(({ x, y, time }) => ({ x, y, time: Date.parse(time) }));
  for (const [index, row] of result.entries()) {
    if (![row.time, row.x, row.y].every(Number.isFinite) || (index > 0 && row.time <= result[index - 1].time)) {
      throw new Error(`Observation ${index + 1} needs finite coordinates and a strictly increasing timestamp.`);
    }
  }
  return result;
}

// excerpt:start
export function interpolate(track: readonly Observation[], time: number): Position {
  let low = 0;
  let high = track.length - 1;
  if (time <= track[low].time) return { x: track[low].x, y: track[low].y };
  if (time >= track[high].time) return { x: track[high].x, y: track[high].y };

  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (track[middle].time <= time) low = middle;
    else high = middle;
  }

  const from = track[low];
  const to = track[high];
  const fraction = (time - from.time) / (to.time - from.time);
  return { x: from.x + fraction * (to.x - from.x), y: from.y + fraction * (to.y - from.y) };
}
// excerpt:end

export function playbackTime(first: number, last: number, elapsedMs: number, rate: number): number {
  return first + (Math.max(0, elapsedMs) * rate) % (last - first);
}
