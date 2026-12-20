# NEXT_TASK: T-010 Browser-test the Tint panel

Goal: confirm the Tint row and its panel work in a real browser, and fix the defects found.
Why: the panel passes the type-check and the build. The new drag bar (T-014) was driven in light theme on desktop only. Dark theme, phone and touch are not looked at yet.
Files: `src/components/TintSettings.tsx`, `src/tint-drag.css`, `src/tint.css`, `src/lib/tintSettings.ts`. `Navbar.tsx` and `HeaderControls.tsx` only if the row or the closing behaviour is wrong.

Acceptance:
- Options, then Tint, opens the panel beside the row (desktop) or under the list (phone). Escape, a click outside, scrolling and resizing close it. The Options list stays open while the knob is dragged.
- Drag bar: slow drag updates the site and the percent live; fast drag leaves the site alone, dims the percent, and applies once when the knob rests or is released. Touch drag works on a phone without the page scrolling.
- At 0, 20, 90 and 100, in dark and light, the buttons, nav pill and boxes follow the bar. Text stays readable at 0. Reset returns to the device default. The value survives a reload.
- No console errors; `tsc` and the build pass.

Test: `docs/agents/PLAYBOOK.md` section 3 (browser recipe). In headless Chromium real pointer events arrive 150-400 ms apart on this page, so to test speed override `performance.now` with a fake clock that the test advances per event. Report the screenshots you looked at and the measurements.
Then: T-011 (stale comment in `src/tint.css`; also delete the unused `.tn-slider*`, `.tn-slider-wrap`, `.tn-notch` and `.tn-scale` rules there), then ask the user about T-012, T-013 and the Tint default (20 or 80, see `handsoff.md`).
