# Custom cursor membrane

The custom cursor has a small center dot and a soft outer membrane. On selected
interactive surfaces, only the membrane contracts smoothly to the dot; the dot
stays visible and fixed to the pointer. Leaving the surface expands the
membrane back to its normal radius.

## Hover targets

- Theme toggle, cursor toggle, and primary navigation bar.
- About section: “A bit about me,” portrait, CSC experience statistic,
  certification count, “What I work with,” languages, and current-focus card.
- Certificate cards in the draggable carousel.
- Experience cards, including their text.

The “See my learning” button inside the current-focus card is an exception: the
membrane remains visible over it.

## How it works

Add `data-cursor-hide` to an element to make the membrane contract while it is
hovered. Experience cards also use `data-experience-card`, which is recognized
by the cursor behavior. Add `data-cursor-preserve` to a nested element when it
must keep the normal cursor interaction despite being inside a collapsing
surface.

The cursor animates the SVG membrane path around its local center, rather than
scaling the translated cursor container. This keeps the membrane centered on
the pointer while it contracts and expands. The center dot is not part of this
animation. The transition takes 0.42 seconds and becomes instantaneous when
reduced motion is requested. The custom cursor is only shown on supported
desktop pointers.

## Cursor settings (outer circle modes)

The **Cursor** button in the hero opens a settings panel above it with two
controls:

1. **Custom cursor** on / off switch.
2. **Outer circle** mode (only available while the cursor is on):

| Mode | Membrane hides over the areas above | Liquid physics |
| --- | --- | --- |
| **Optimized** (default) | yes | yes |
| **Max** | never, the circle stays visible on every section | yes |
| **Efficiency** | yes | no, the ring follows the pointer with a plain smooth follow |

The choice is stored in `localStorage` (`portfolio.cursor-mode`) by
`src/lib/cursorSettings.ts`. `CustomCursor` reads the mode live, so switching
it never remounts the cursor: the target under the pointer is re-evaluated at
once, so the circle expands or contracts right away.

Efficiency reuses the engine's reduced-motion path (`snap`), at a calmer follow
rate (`EFFICIENCY_FOLLOW` in `CustomCursor.tsx`). Reduced motion always wins and
keeps its own instant follow.

The panel itself lives in `src/components/CursorSettings.tsx`. It is drawn into
`<body>`, carries `data-cursor-hide` like the button, and is themed for both the
dark and the light theme.
