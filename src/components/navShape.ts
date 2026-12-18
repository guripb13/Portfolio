export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

export const NAV_REACH = 90
export const BORDER = 1.5

// Liquid "mercury" motion of the Back to top button (tune here)
export const NECK_GAP = 7       // px of clear space between pill and button at which the liquid neck pinches off
export const NECK_FAT = 0.5     // how fat the neck is while pill and button still overlap
export const NECK_SOFT = 1.25   // how the neck thins while it stretches: higher = thick for longer, then thins faster at the end
export const CAP_PULL = 2       // px the pill's left end is drawn toward the button while the neck holds
export const CAP_K = 380        // stiffness of that pill end springing back when the neck lets go (damping ratio about 0.32)
export const CAP_C = 12.5
export const JELLY = 0.013      // how much the button stretches along its path per unit of speed
export const JELLY_K = 520      // squash and stretch spring (damping ratio about 0.34): a short, soft wobble after it stops
export const JELLY_C = 15.5

interface NavShapeOpts {
  w: number
  h: number
  bx: number        // button centre x
  outerR: number    // pill cap radius
  outerBr: number   // button radius while the neck exists (a circle)
  rx?: number       // button radii once it is free (squash and stretch). Default: outerBr
  ry?: number
  pull?: number     // px the pill's left end is drawn toward the button
  neckGap?: number  // clear space at which the neck pinches off. Default: NECK_GAP
  inset?: number
}

const f = (n: number) => Number(n.toFixed(2))

/**
 * Builds the SVG path string for the nav pill and the Back to top button that pours out of it like a drop of mercury.
 * Coordinates are local to the `.nav-shape` container (which has left: -NAV_REACH).
 * While the two are close, one outline joins them with a smooth liquid neck (the classic metaball bridge). The neck
 * is fat while they overlap, thins as they part and pinches to nothing at NECK_GAP, then it is pill + button.
 * The neck only depends on where the two shapes are, so the same code gives the pour out AND the pull back in.
 */
export function navShapePath(opts: NavShapeOpts): string {
  const { w, h, bx, outerR, outerBr, inset = 0 } = opts
  const x0 = NAV_REACH
  const cy = h / 2
  const cx = x0 + h / 2 - (opts.pull ?? 0) // cap centre

  const top = inset
  const bottom = Math.max(top, h - inset)
  const R = Math.max(0, outerR - inset)
  const Br = Math.max(0, outerBr - inset)
  const navRight = Math.max(cx, x0 + w - outerR)

  // Standard nav capsule path (clockwise)
  const pillP = `M ${f(cx)} ${f(top)} L ${f(navRight)} ${f(top)} A ${f(R)} ${f(R)} 0 0 1 ${f(navRight)} ${f(bottom)} L ${f(cx)} ${f(bottom)} A ${f(R)} ${f(R)} 0 0 1 ${f(cx)} ${f(top)} Z`

  // State 1: Button still inside the left cap
  const d = cx - bx
  if (d <= outerR - outerBr || R <= 0 || Br <= 0) {
    return pillP
  }

  // Freestanding button: a circle, or an ellipse while it squashes and stretches (clockwise)
  const erx = Math.max(0, (opts.rx ?? outerBr) - inset)
  const ery = Math.max(0, (opts.ry ?? outerBr) - inset)
  const freeP =
    `${pillP} M ${f(bx - erx)} ${f(cy)} A ${f(erx)} ${f(ery)} 0 1 1 ${f(bx + erx)} ${f(cy)} ` +
    `A ${f(erx)} ${f(ery)} 0 1 1 ${f(bx - erx)} ${f(cy)} Z`

  // State 2: neck has pinched off (or is too thin to see): pill + button
  const gap = d - outerR - outerBr
  const s = gap > 0 ? gap / (opts.neckGap ?? NECK_GAP) : 0
  const v = s >= 1 ? 0 : NECK_FAT * Math.pow(1 - s, NECK_SOFT) // 0 = no neck
  if (v < 0.01) return freeP

  // State 3: one outline, pill + liquid neck + button.
  // Both circles lie on the same horizontal line; the neck leaves the cap at angle t1 and the button at angle t2.
  const PI = Math.PI
  // The angles come from the OUTER radii, so the inset outline (the border ring) follows the outer one at an even width
  const overlap = d < outerR + outerBr
  const u1 = overlap ? Math.acos(clamp((outerR * outerR + d * d - outerBr * outerBr) / (2 * outerR * d), -1, 1)) : 0
  const u2 = overlap ? Math.acos(clamp((outerBr * outerBr + d * d - outerR * outerR) / (2 * outerBr * d), -1, 1)) : 0
  const spread = Math.acos(clamp((outerR - outerBr) / d, -1, 1))
  const t1 = u1 + (spread - u1) * v
  const t2 = u2 + (PI - u2 - spread) * v

  const a1 = PI + t1 // cap, upper
  const a2 = PI - t1 // cap, lower
  const a3 = 2 * PI - t2 // button, upper
  const a4 = t2 // button, lower
  const p1x = cx + Math.cos(a1) * R, p1y = cy + Math.sin(a1) * R
  const p2x = cx + Math.cos(a2) * R, p2y = cy + Math.sin(a2) * R
  const p3x = bx + Math.cos(a3) * Br, p3y = cy + Math.sin(a3) * Br
  const p4x = bx + Math.cos(a4) * Br, p4y = cy + Math.sin(a4) * Br

  // Bezier handles: leave each circle along its tangent, shorter handles = thinner neck
  const d2 = Math.min(v * 2.4, Math.hypot(p1x - p3x, p1y - p3y) / (R + Br)) * Math.min(1, (d * 2) / (outerR + outerBr))
  const r1 = R * d2
  const r2 = Br * d2
  const HP = PI / 2
  const h1x = p1x + Math.cos(a1 - HP) * r1, h1y = p1y + Math.sin(a1 - HP) * r1
  const h2x = p2x + Math.cos(a2 + HP) * r1, h2y = p2y + Math.sin(a2 + HP) * r1
  const h3x = p3x + Math.cos(a3 + HP) * r2, h3y = p3y + Math.sin(a3 + HP) * r2
  const h4x = p4x + Math.cos(a4 - HP) * r2, h4y = p4y + Math.sin(a4 - HP) * r2

  const far = t2 < HP ? 1 : 0 // the far side of the button is more than half its circle
  const path =
    `M ${f(cx)} ${f(top)} ` +
    `L ${f(navRight)} ${f(top)} ` +
    `A ${f(R)} ${f(R)} 0 0 1 ${f(navRight)} ${f(bottom)} ` +
    `L ${f(cx)} ${f(bottom)} ` +
    `A ${f(R)} ${f(R)} 0 0 1 ${f(p2x)} ${f(p2y)} ` +
    `C ${f(h2x)} ${f(h2y)} ${f(h4x)} ${f(h4y)} ${f(p4x)} ${f(p4y)} ` +
    `A ${f(Br)} ${f(Br)} 0 ${far} 1 ${f(p3x)} ${f(p3y)} ` +
    `C ${f(h3x)} ${f(h3y)} ${f(h1x)} ${f(h1y)} ${f(p1x)} ${f(p1y)} ` +
    `A ${f(R)} ${f(R)} 0 0 1 ${f(cx)} ${f(top)} ` +
    `Z`
  return path.includes('NaN') ? freeP : path
}
