# NEXT_TASK: T-010 Finish browser-testing the Tint panel

Goal: confirm the Tint row and its panel work on real input paths, and fix the defects found.
Why: T-017 made the slider a preview (Theme | Options only) that the whole site takes when the panel closes. It was driven with a mouse in desktop dark, desktop light and a 390px phone viewport, and the edge cases (untouched close, keyboard, Reset) pass. Touch input, the fast-drag gate under the new preview, and the clear/solid ends are not looked at yet.
Files: `src/components/TintSettings.tsx`, `src/tint-drag.css`, `src/tint.css`, `src/lib/tintSettings.ts`. `Navbar.tsx` and `HeaderControls.tsx` only if the row or the closing behaviour is wrong.

Remaining acceptance:
- Touch drag on a phone (real touch events) does not scroll the page, previews on Theme | Options, and the whole site takes the value when the panel closes.
- Fast drag (fake `performance.now` clock, see PLAYBOOK section 3): the percent dims, the preview waits for the knob to rest or be released, then applies once. Check it still behaves with the scoped preview.
- At 0, 20, 90 and 100, dark and light: after closing, buttons, nav pill and boxes follow the bar. Text stays readable at 0. Look at the Cursor and Morph panels with the Tint preview active (they are in the preview scope but were not opened during the test).
- Closing by scroll-away, resize and the Options list folding all commit the value (Escape and outside click are tested).
- No new console errors. The dev server logged two failed loads (`ERR_NAME_NOT_RESOLVED` and a 404); not checked whether they were there before T-017.

Test: `docs/agents/PLAYBOOK.md` section 3 (browser recipe). Report the screenshots you looked at and the measurements.
Then: T-011 (stale comment in `src/tint.css`; also delete the unused `.tn-slider*`, `.tn-slider-wrap`, `.tn-notch` and `.tn-scale` rules there), then ask the user about T-012, T-013, the Tint default (20 or 80, see `handsoff.md`) and whether page-scroll lag is still a problem after T-017.
