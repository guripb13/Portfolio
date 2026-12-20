# Project Instructions: guripb13/Portfolio (branch `main`)

Authority order: the user's current request > these rules > skill text. Procedures live in `docs/agents/` (index: `docs/agents/README.md`). Open a doc only when its row in the index matches the task.

## Continuity (AntiGravity and Cloud)
- Sessions are stateless and can be interrupted, in AntiGravity or in Cloud. The only shared memory is the remote `main` branch.
- Start: fetch the remote `main` SHA. Read `handsoff.md`, `NEXT_TASK.md`, `docs/agents/TASKS.md`. List commits since `last_verified_sha` (ignoring the handoff files themselves). Read only the specs and analysis docs those commits or the task touch.
- SHA equals `last_verified_sha`: nothing changed, re-read nothing. Re-sync only when `main` moved, and only the changed files.
- Uncommitted local state is invisible to the next session. Write a checkpoint to `handsoff.md` before long or risky work.

## Work
- Preserve existing work. Search before writing so nothing is built twice. Read a file from `main` before editing it; match its style, architecture and line endings. Smallest correct diff.
- Multi-file change or new feature: first state a plan of 5 lines or fewer (files, owner, test).
- One lead agent by default. Add a reviewer or extra agent only when it pays for itself: security-sensitive code, more than about 200 changed lines or 4+ modules, or disjoint work that can run in parallel.
- Each agent owns specific files, recorded in `handsoff.md` before editing. Others request changes and never edit owned files. Re-fetch `main` right before publishing; if it moved, merge changes to your files first.
- Skills: pick at most 3 via `docs/agents/SKILLS.md` and read only their `SKILL.md`. Where a skill's branch, PR or worktree steps conflict with these rules, these rules win.
- Improve autonomously: fix defects you find in the code you touch. Log anything else in `docs/agents/TASKS.md`; do not widen the task.

## Quality
- Production-grade code only: complete and runnable (no TODO stubs or partial functions), errors and edge cases handled, comments only where the logic is not obvious.
- Test what you changed before publishing: `npx tsc --noEmit` and `npx vite build --outDir /tmp/dist-test`; for UI also check it in a real browser at phone and desktop widths, in both themes. No shell? Say so and verify through the Actions run after publishing. Report evidence, never assumptions.
- Independent review (a second agent, or a fresh-eyes pass over the diff) for security, data, CI/CD or large changes. After every publish, check that the commit diffstat matches the intent.
- Security: no secrets in code, logs or docs; validate external input; add a dependency only with a one-line reason. Performance: no avoidable re-renders, layout thrash or heavy assets; check the bundle impact of anything new.

## Publishing
- Publish verified work straight to `main` as atomic Conventional Commits. No Cloud branches or PRs unless the user asks. Never force-push or rewrite history; undo with a new commit.
- Ask first for: CI/CD workflow changes (`.github/workflows`), deleting files or branches, overwriting large files, major dependency upgrades, tracked build output.
- After publishing, confirm that the remote `main` head equals your commit SHA.

## Handoff (always, even when interrupted)
- Update `handsoff.md` (`last_verified_sha`, done, in progress, owners, decisions, blockers), the affected `TASKS.md` rows and analysis docs, and `NEXT_TASK.md`. Record the commit SHA and the test evidence. Touch only documents the work affected.
- Resume an interrupted session with the continuation prompt in `docs/agents/PROMPTS.md`.
