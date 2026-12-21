// Pure geometry for the dashed line that joins the path nodes.

export interface Point {
  x: number;
  y: number;
}

// One smooth S-curve per pair of neighbours: leave the first node straight
// down, arrive at the next node straight down, so the line looks like a
// winding trail rather than a zig-zag of straight segments.
export function segmentPath(a: Point, b: Point): string {
  const midY = (a.y + b.y) / 2;
  const r = (n: number) => Math.round(n * 10) / 10;
  return `M ${r(a.x)} ${r(a.y)} C ${r(a.x)} ${r(midY)}, ${r(b.x)} ${r(midY)}, ${r(b.x)} ${r(b.y)}`;
}

export function samePoints(a: readonly Point[], b: readonly Point[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i].x - b[i].x) > 0.5 || Math.abs(a[i].y - b[i].y) > 0.5) return false;
  }
  return true;
}
