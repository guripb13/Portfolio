# NEXT_TASK: T-010 Browser-test the Tint panel

Goal: confirm the Tint row and its panel work in a real browser, and fix the defects found.
Why: the feature is published and passes the type-check and the build, but the panel itself has never been opened in a browser.
Files: `src/components/TintSettings.tsx`, `src/tint.css`, `src/lib/tintSettings.ts`. `Navbar.tsx` and `HeaderControls.tsx` only if the row or the closing behaviour is wrong.

Acceptance:
- Options, then Tint, opens the panel beside the row (desktop) or under the list (phone). Escape, a click outside, scrolling and resizing close it. The Options list stays open while the slider is dragged.
- At 0, 20, 90 and 100, in dark and light, the buttons, nav pill and boxes follow the slider. Text stays readable at 0. Reset returns to the device default (20 desktop, 90 phone). The value survives a reload.
- No console errors; `tsc` and the build pass.

Test: `docs/agents/PLAYBOOK.md` section 3 (browser recipe). Report the screenshots you looked at and the measurements.
Then: T-011 (stale comment in `src/tint.css`), then ask the user about T-012 and T-013.
