/**
 * Geometry for "hover intent": deciding whether a pointer that has left a button is still on its way to a pop-up next to it.
 *
 * The idea (the one mega menus use): from the last point where the pointer was inside the button, draw a triangle to the
 * two corners of the pop-up that face it. While the pointer stays inside that triangle it is heading for the pop-up, so the
 * pop-up must not close, even if the path is diagonal and crosses empty space.
 */

export interface Point {
  x: number
  y: number
}

export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

/** Is the point inside the box, which is first grown by `pad` px on every side? */
export const pointInBox = (p: Point, b: Box, pad = 0): boolean =>
  p.x >= b.left - pad && p.x <= b.right + pad && p.y >= b.top - pad && p.y <= b.bottom + pad

/** The smallest box that holds both boxes (it also covers the strip between them). */
export const unionBox = (a: Box, b: Box): Box => ({
  left: Math.min(a.left, b.left),
  top: Math.min(a.top, b.top),
  right: Math.max(a.right, b.right),
  bottom: Math.max(a.bottom, b.bottom),
})

/** Which side of the line a-b the point p is on (the sign of a 2D cross product). */
const side = (p: Point, a: Point, b: Point): number => (p.x - b.x) * (a.y - b.y) - (a.x - b.x) * (p.y - b.y)

/** Is p inside the triangle a, b, c (edges included)? It is, if it is on the same side of all three edges. */
export function pointInTriangle(p: Point, a: Point, b: Point, c: Point): boolean {
  const d1 = side(p, a, b)
  const d2 = side(p, b, c)
  const d3 = side(p, c, a)
  const hasNegative = d1 < 0 || d2 < 0 || d3 < 0
  const hasPositive = d1 > 0 || d2 > 0 || d3 > 0
  return !(hasNegative && hasPositive)
}

/** The two corners of `target` that face `from`: the edge the pointer is heading for. */
export function facingEdge(from: Point, target: Box): [Point, Point] {
  if (from.x < target.left) return [{ x: target.left, y: target.top }, { x: target.left, y: target.bottom }]
  if (from.x > target.right) return [{ x: target.right, y: target.top }, { x: target.right, y: target.bottom }]
  if (from.y < target.top) return [{ x: target.left, y: target.top }, { x: target.right, y: target.top }]
  return [{ x: target.left, y: target.bottom }, { x: target.right, y: target.bottom }]
}

/**
 * Is `p` inside the safe triangle from `apex` to the edge of `target` that faces it?
 * The base is widened by `spread` px at both ends, so a slightly wobbly hand still counts.
 */
export function inSafeTriangle(p: Point, apex: Point, target: Box, spread = 12): boolean {
  const [a, b] = facingEdge(apex, target)
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy) || 1
  const ux = (dx / len) * spread
  const uy = (dy / len) * spread
  return pointInTriangle(p, apex, { x: a.x - ux, y: a.y - uy }, { x: b.x + ux, y: b.y + uy })
}
