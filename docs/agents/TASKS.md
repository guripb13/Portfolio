# Task tracker

Status: todo, doing, done, blocked. Update only your own rows. When more than 10 rows are done, move the oldest into `docs/agents/TASKS_ARCHIVE.md`.

| ID | Status | Task | Owner | Files | Evidence |
|---|---|---|---|---|---|
| T-001 | done | Tint option in the Options list: themed slider, default 20 (desktop, tablet) and 90 (phone), saved | lead | `src/tint.css`, `src/lib/tintSettings.ts`, `src/components/TintSettings.tsx`, `Navbar.tsx`, `HeaderControls.tsx`, `main.tsx` | 06137d0, fc69173, 4b9c732, cf34c27. Type-check and build pass at fba5676. Panel interaction not yet tested in a browser (T-010) |
| T-002 | done | Phone top bar: title centred on the screen, Share balanced against Theme and Options | lead | `src/mobile-top.css`, `ShareButton.tsx` | 802cf0a, b8b9a9f, f56c9fa. Chromium renders at 320-430 px, both themes, copied and failed states |
| T-003 | done | Theme button corner joins the open Options list | lead | `src/header-pair.css` | df49354 (CSS only, not measured in a browser) |
| T-004 | done | Viewer bottom bar centred under the picture; dots and bar like the certificate scrubber | lead | `src/viewer-nav.css`, `main.tsx` | fba5676. Offset 0 at 11 sizes, geometry measured against the scrubber, dark and light |
| T-005 | done | Agent instruction system consolidated into `docs/agents/` | lead | `docs/agents/*`, `handsoff.md`, `NEXT_TASK.md` | docs commit after fba5676; report in `OPTIMIZATION_REPORT.md` |
| T-014 | done | Tint bar redrawn like the Morph switch (groove, blue fill, glass knob). Slow drag (<= 90 %/s) applies and shows every percent live; fast drag holds the site until the knob rests 140 ms or is released | lead | `src/components/TintSettings.tsx`, `src/tint-drag.css` | 02fcdf0. `tsc` exit 0, `vite build` ok, Chromium on the dev server with a controlled clock: slow 30/30 live updates; fast burst waits then applies once; release applies the final point; Home/End/arrows work. Light theme screenshot checked; dark theme and phone not yet looked at (T-010) |
| T-015 | done | Hover glare starts from the side the cursor enters again (fba5676 had removed `initGlassGlare()` from `main.tsx`) | lead | `src/main.tsx` | d2f4332. `tsc` exit 0, build ok; Chromium: `--sw-a`/`--sx0`/`--sy0` change for entry from left, top and right on header buttons. Cards and touch not checked |
| T-016 | done | Loader orbit balls: site blue head, longer tail fading smoothly to transparent | lead | `src/components/Loader.tsx` | d87b44d. `tsc` exit 0, build ok, pushed file identical to the tested copy. Chromium screenshot at 42% (light theme) before and after. Dark theme, phone and exit spin not looked at |
| T-010 | todo | Browser-test the Tint panel (open, drag, reset, persistence, both themes, phone and desktop) | | `TintSettings.tsx`, `src/tint-drag.css`, `src/tint.css` | |
| T-011 | todo | Fix the stale comment in `src/tint.css` that calls tint 20 the default; delete its now-unused `.tn-slider*`, `.tn-slider-wrap`, `.tn-notch`, `.tn-scale` rules | | `src/tint.css` | |
| T-012 | todo | Needs the user: triage 3 unmerged remote branches. `fix/cursor-panel-glass-scroll` (2 ahead, 46 behind; includes 'stop the Options-tray rows flashing fully transparent', which may overlap the row rule in `tint.css`). `fix/glass-card-ambient-glow-reactivity` (2 ahead, 175 behind). `fix/loader-orbit-trails` (0 ahead, already in main; safe to delete once approved) | | | |
| T-013 | todo | Needs the user: untrack `node_modules/` and `dist/` and add a `.gitignore` (less search noise, smaller checkouts; CI already installs and builds) | | | |
