# handsoff.md: shared state between sessions (AntiGravity and Cloud)

Current state only. History lives in git and `docs/agents/TASKS.md`. Update at the end of a session and before long or risky work.

last_verified_sha: fba56767418b4d5a46732487d673a1bafb7e5b54
last_verified_on: 2026-12-20
verified_with: `npx tsc --noEmit` (exit 0); `npx vite build` (ok, 3.8 s); Chromium renders of the phone top bar and the project viewer at several widths in both themes
Rule: handoff-only commits (`handsoff.md`, `NEXT_TASK.md`, `docs/agents/`) do not move `last_verified_sha`.

## Done since the instruction system was introduced
- None yet. Earlier work is listed in `docs/agents/TASKS.md` (T-001 to T-004).

## In progress
- None.

## Owners (exclusive file ownership; empty means a single lead agent and no claims needed)
| agent | owns | task | since |
|---|---|---|---|

## Decisions
- Verified work goes straight to `main`. No Cloud branches or PRs. Never force-push. (user, 2026-12-20)
- Tint default: 20 on desktop and tablet, 90 on phones (under 768px). A saved choice wins. (user)
- One lead agent by default; reviewers only as in PLAYBOOK 4.
- Where a skill's steps conflict with these rules (PRs, branches, worktrees), the rules win.

## Blockers and questions for the user
- The earlier project instructions, master and continuation prompts, trackers and AntiGravity notes were not in the repository and not visible to the session that wrote this file. `docs/agents/OPTIMIZATION_REPORT.md` lists exactly what was compared. Paste them for a second comparison.
- Three unmerged remote branches need a keep or delete decision (T-012).

## Next
See `NEXT_TASK.md`.
