# handsoff.md: shared state between sessions (AntiGravity and Cloud)

Current state only. History lives in git and `docs/agents/TASKS.md`. Update at the end of a session and before long or risky work.

last_verified_sha: a56b078a5e504896d38eeb320e2b9c89e593124d
last_verified_on: 2026-12-21
verified_with: `npx tsc --noEmit` (exit 0); `npx vite build` (ok); Chromium (Playwright) on the Vite dev server, desktop dark, desktop light and 390px phone dark: with the Tint panel open the slider changes `--tint-*` on `.hcx-root` only and `<html>` keeps its value, nothing is saved; on close `<html>` takes the value, localStorage is written, the preview variables are removed, and the value survives a reload. Also: open and close untouched saves nothing; arrow keys preview, an outside click commits; Reset is a preview and closing forgets the saved choice. Pushed `src/` files diffed against the tested copy: identical.
Rule: handoff-only commits (`handsoff.md`, `NEXT_TASK.md`, `docs/agents/`) do not move `last_verified_sha`.

## Done since the instruction system was introduced
- T-017 (39c37a1, aa76a69, a56b078): Tint is now preview-then-apply. While the panel is open the slider only tints the Theme | Options button, the Options list and the settings panels (`PREVIEW_SCOPE` in `src/lib/tintSettings.ts`, mirrored by the selector list in `src/tint.css` section 3 and 6). Closing the panel (click outside, Escape, scroll away, list folds, unmount) saves the value and writes it on `<html>`, so the whole site follows. Why: writing the variables on `<html>` on every drag step restyled the whole page and lagged. Preview writes are batched to one per animation frame. Details in `docs/agents/TASKS.md`.
- T-016 (d87b44d): loader orbit balls are the site's blue (`GRADS` in `src/components/Loader.tsx`), tail 78 units long (`TAIL_TIME` 1.2, `TAIL_MAX_LEN` 78) and fading from the head to fully transparent at the tip (`FADE_FROM` 0.04). Seen at 42% in light theme only; dark theme, phone and the exit spin not looked at.
- T-015 (d2f4332): the hover glare had stopped following the cursor because fba5676 dropped `initGlassGlare()` (and its import) from `src/main.tsx`. Restored. Lesson: when a commit edits the import block of `main.tsx`, diff it afterwards and check nothing else was removed.
- T-014 (02fcdf0): Tint slider is now a Morph-style drag bar (`src/components/TintSettings.tsx`, `src/tint-drag.css`). Drag slower than 90 %/s applies and shows every percent live; faster holds the site (percent label dims) until the knob rests 140 ms or is released. Since T-017 "applies" means the preview.
- Earlier work is in `docs/agents/TASKS.md` (T-001 to T-005).
- 8a334d2 (loader circles start faint at 0% and solidify to 100%) was made by another session and is not in the tracker.

## In progress
- None.

## Owners (exclusive file ownership; empty means a single lead agent and no claims needed)
| agent | owns | task | since |
|---|---|---|---|

## Decisions
- Verified work goes straight to `main`. No Cloud branches or PRs. Never force-push. (user, 2026-12-20)
- Tint is previewed on the Theme | Options area only while its panel is open; the whole website takes it when the panel closes. Goal: smoother, no lag while dragging. (user, 2026-12-21)
- Tint default: 20 on desktop and tablet, 90 on phones (under 768px). A saved choice wins. (user) NOTE: `src/lib/tintSettings.ts` and the panel currently use 80 on desktop and tablet. Ask the user which is intended before changing either.
- Tint drag: SLOW_PER_S = 90 and SETTLE_MS = 140 in `TintSettings.tsx` are starting values; tune after the user tries them. With the scoped preview the speed gate may no longer be needed; the user decides.
- Hover glare must start from the side the cursor enters (user). It needs `initGlassGlare()` in `main.tsx`; do not remove it.
- Loader orbit balls: blue head, tail fades to transparent (user). Colours are mixed toward `--color-neon-soft` near 100% and on exit by `paintBlobColors`.
- One lead agent by default; reviewers only as in PLAYBOOK 4.
- Where a skill's steps conflict with these rules (PRs, branches, worktrees), the rules win.
- Editing a large file through the GitHub tools means resending the whole file: after the push, `git fetch` the clone and `diff` it against the tested local copy.
- `dist/` is tracked but the Pages workflow rebuilds it on every push to `main`; do not commit local build output.

## Blockers and questions for the user
- The earlier project instructions, master and continuation prompts, trackers and AntiGravity notes were not in the repository and not visible to the session that wrote this file. `docs/agents/OPTIMIZATION_REPORT.md` lists exactly what was compared. Paste them for a second comparison.
- Three unmerged remote branches need a keep or delete decision (T-012).
- Tint default: 20 (this file) or 80 (code)? See Decisions.
- Was the lag the user meant the Tint slider drag, or page scrolling in general? T-017 fixes the slider drag. Page-scroll lag was not measured or changed.

## Next
See `NEXT_TASK.md`.
