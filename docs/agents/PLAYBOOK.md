# Playbook

Read the section you need, not the whole file.

## 1 Sync (session start)
```
git ls-remote origin refs/heads/main      # S = remote main SHA; V = last_verified_sha in handsoff.md
S == V   -> stop: nothing to sync
S != V   -> git fetch origin; git log --oneline V..S
            git diff --stat V..S -- . ':!handsoff.md' ':!NEXT_TASK.md' ':!docs/agents'
```
Read only the changed docs and the diff of files you will touch. Connector only, no shell: `list_commits` on `main`, compare with V, then `get_commit` with stats for each new commit.
V not in the history of `main`: full sync of `handsoff.md`, `TASKS.md` and the last 20 commits, record the cause, never repair by force-push. Handoff-only commits (`handsoff.md`, `NEXT_TASK.md`, `docs/agents/`) never need rereading beyond their own file.

## 2 Ownership and conflicts
Single lead agent: no claims needed. Parallel agents: the lead publishes the owner table in `handsoff.md` (one small commit) before work starts. Columns: agent, files or folders owned, task, since.
Hot files, owner only: `package.json`, `package-lock.json`, `src/main.tsx` (CSS import order), `src/index.css`, `.github/workflows/*`. Others put their request in their handoff note.
Stale claim (older than 24 h, or the session is known to be dead): the lead reassigns it and notes it in `handsoff.md`.

## 3 Tests
- Always: `npx tsc --noEmit`.
- Any source change: `npx vite build --outDir /tmp/dist-test --emptyOutDir`. The deploy runs `tsc --noEmit && vite build`, so a type error blocks it.
- UI change: render in Chromium at 390x844 (touch), 768x1024 and 1280x720, dark and light. Measure with `getBoundingClientRect` and look at a screenshot; also read the console errors.
- Cloud container recipe: Chromium in `/opt/pw-browsers`, python `playwright`. Start `npx vite --host 127.0.0.1 --port 5173 --strictPort` and the test in the SAME shell call (background processes die when a call returns). Phone: `is_mobile=True, has_touch=True`. The page is ready when `[data-vt="bar"] button.hdr-btn` exists.
- Docs only: no build; check that the paths and links exist.
Record commands and results in `handsoff.md`.

## 4 Review
Independent review when the change touches security, auth, secrets or user input; CI/CD; dependencies; more than about 200 lines or 4+ modules; or a defect that is hard to notice (visual, timing).
Brief to the reviewer: the diff, the goal, and `find defects, regressions, security and performance problems; do not rewrite`. The reviewer never edits; findings go to the lead. One round, unless a blocker is found.
Otherwise the lead reads its own diff once: `git diff --stat`, then the hunks.

## 5 Security and performance checklist (for what you touch)
- Secrets: none in code, docs, commit messages or logs. Run `run_secret_scanning` when committing config-like files.
- External input (URL, clipboard, form, query string): validated or escaped; no `innerHTML` with untrusted text.
- Dependencies: one-line reason; prefer platform APIs; compare the bundle size.
- Performance: batch layout reads and writes; clean up listeners and effects; size and lazy-load images; animate `transform` and `opacity`; respect `prefers-reduced-motion` and `html.lite-mode`.
- Accessibility: keyboard use, labels, visible focus, contrast in both themes.

## 6 Publish
1. Re-fetch the `main` SHA. Moved since you read your files? Re-read those files from `main` and re-apply your change.
2. One change = one commit (`push_files`), Conventional Commit `type(scope): summary`, body says why.
3. The push tool replaces whole files: keep the original line endings (`src/components/ShareButton.tsx` is CRLF) and copy untouched text exactly.
4. `get_commit` with stats: the files and the +/- counts must match the intent. Stray text or a whole-file diff: fix with a new commit at once (commit 18a03ff was such a repair).
5. Remote `main` head must equal your SHA. Every push to `main` runs the workflow `Deploy to GitHub Pages`; when a source file changed, check that it passes.
Wrong commit: push a revert or a fix. Never force-push, reset or delete history.

## 7 Handoff
- `handsoff.md`: `last_verified_sha` = the last commit whose code you verified (not your handoff commit); update Done, In progress, Owners, Decisions, Blockers, test evidence.
- `TASKS.md`: your rows only. Analysis doc `docs/analysis/<topic>.md`: only when a design decision needs recording; link it from the task row.
- `NEXT_TASK.md`: one task with goal, files, acceptance, how to test.
- Commit as `docs(handoff): ...`; no build needed.
- Limit near or session ending: write the checkpoint first (what is published, what is half done, the exact next step), then continue.

## 8 Autonomous improvement
In the code you touch, fix bugs, dead code you created, missing error handling, accessibility and performance defects. Do not refactor untouched areas. Anything else becomes a one-line `TASKS.md` row with the file path. If a fix changes behaviour the user did not ask for, say so in the report.

## 9 Recovery
- `main` moved before publishing: section 6 step 1.
- Corrupted or stray text in a pushed file: read it from `main`, fix with a new commit, note it in `handsoff.md`.
- Two agents edited one file: the owner's version wins; the other re-applies on top.
- Build fails after publishing: fix forward at once or revert; the deploy stays blocked until `main` builds.
