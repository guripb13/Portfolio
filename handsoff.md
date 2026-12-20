# handsoff.md: shared state between sessions (AntiGravity and Cloud)

Current state only. History lives in git and `docs/agents/TASKS.md`. Update at the end of a session and before long or risky work.

last_verified_sha: 02fcdf02366d820151a0cbef19eb32df5860af44
last_verified_on: 2026-12-20
verified_with: `npx tsc --noEmit` (exit 0); `npx vite build` (ok); Chromium on the Vite dev server (light theme, 1280x720): Tint drag bar tested with a controlled clock (slow, fast then hold, fast then release, Home/End/arrows), screenshot looked at
Rule: handoff-only commits (`handsoff.md`, `NEXT_TASK.md`, `docs/agents/`) do not move `last_verified_sha`.

## Done since the instruction system was introduced
- T-014 (02fcdf0): Tint slider is now a Morph-style drag bar (`src/components/TintSettings.tsx`, new `src/tint-drag.css`). Drag slower than 90 %/s applies and shows every percent live; faster holds the site (percent label dims) until the knob rests 140 ms or is released. Earlier work is in `docs/agents/TASKS.md` (T-001 to T-005).
- Commits between fba5676 and c688156 (Morph switch restyle, About morph, tilt corner fix) were made by another session and are not in the tracker. They were included in the type-check and build above.

## In progress
- None.

## Owners (exclusive file ownership; empty means a single lead agent and no claims needed)
| agent | owns | task | since |
|---|---|---|---|

## Decisions
- Verified work goes straight to `main`. No Cloud branches or PRs. Never force-push. (user, 2026-12-20)
- Tint default: 20 on desktop and tablet, 90 on phones (under 768px). A saved choice wins. (user) NOTE: `src/lib/tintSettings.ts` and the panel currently use 80 on desktop and tablet. Ask the user which is intended before changing either.
- Tint drag: SLOW_PER_S = 90 and SETTLE_MS = 140 in `TintSettings.tsx` are starting values; tune after the user tries them.
- One lead agent by default; reviewers only as in PLAYBOOK 4.
- Where a skill's steps conflict with these rules (PRs, branches, worktrees), the rules win.

## Blockers and questions for the user
- The earlier project instructions, master and continuation prompts, trackers and AntiGravity notes were not in the repository and not visible to the session that wrote this file. `docs/agents/OPTIMIZATION_REPORT.md` lists exactly what was compared. Paste them for a second comparison.
- Three unmerged remote branches need a keep or delete decision (T-012).
- Tint default: 20 (this file) or 80 (code)? See Decisions.

## Next
See `NEXT_TASK.md`.
