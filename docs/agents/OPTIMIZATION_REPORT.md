# Optimization report: agent instruction system

Date: 2026-12-20. Base commit: fba5676. Not for normal work: nobody needs to read this file to do a task.

## 1 What was analysed, and what was not available

Available and analysed:
- The two prompts pasted in the first message of this project (A: Senior Staff Engineer rules, B: Principal Engineer execution rules) and the slash list of 13 skills (C).
- The requirement list in the optimization request itself.
- All 17 plugin skills in `/mnt/skills/plugins` (sizes, overlaps, conflicts), and the repository: 220 commits, 4 branches, `README.md`, `CURSOR_MEMBRANE.md`, `.github/workflows/deploy.yml`.

Not available (searched, not found): `handsoff.md`, `NEXT_TASK.md`, a task tracker, agent coordination records, `AGENTS.md`, `CLAUDE.md`, master or continuation prompts, AntiGravity notes. None exist on any branch or anywhere in the history of the repository. If they exist in the project settings or on another machine, they were not compared. Paste them and the comparison in section 5 can be extended.

## 2 Duplicates, contradictions and conflicts found

| Finding | Where | Resolution |
|---|---|---|
| Repository and branch stated twice | A, B | Stated once, in the header of INSTRUCTIONS |
| 'Inspect or fetch before editing' stated twice | A1, B2 | One rule (Work) |
| 'Match style, naming, architecture' stated twice | A4, B3 | One rule (Work) |
| Conventional commit messages stated twice | A3, B2 | One rule (Publishing) |
| CONTRADICTION: branch and PR by default vs publish directly to `main` | A3 vs B2 | Direct to `main`, non-force, as requested; safety kept by tests, diffstat check, ask-first list |
| CONTRADICTION: plan before writing vs act immediately | A2 vs B1 | A plan of at most 5 lines, only for multi-file or new-feature work; no permission needed |
| CONTRADICTION: confirm before destructive actions vs never ask | A5 vs B1 | Ask only for the short destructive list (CI/CD, deletes, large overwrites, major upgrades, tracked build output) |
| `api-endpoint-tester` listed twice | C | Listed once in SKILLS.md |
| Four skills overlap on 'read less, change less' | fast-context-guard, surgical-symbol-reader, ponytail-minimal-coder, karpathy-guidelines | SKILLS.md: take one reading skill, one editing skill |
| Skill steps that contradict the project rules | git-github-autopilot section 5 (PR), concurrent-agent-lock sections 2 and 5, clone-website (parallel agents in worktrees) | Rules win; those sections are marked disabled in SKILLS.md |
| Lock files in `concurrent-agent-lock` section 2 live in the local `.git` folder | skill | Cannot coordinate separate Cloud sessions; ownership table in `handsoff.md` is the shared lock |

## 3 Measurements

Method: characters counted with `wc -c`, estimated tokens = characters / 4, the same for old and new. This is an estimate: the real tokenizer can differ by roughly 20 percent either way, so no exact reduction is claimed. Re-measure with your tokenizer on the same files if you need exact numbers.

| Item | Characters | Words | Est. tokens |
|---|---|---|---|
| Old prompt A | 1,640 | 232 | 410 |
| Old prompt B | 1,600 | 225 | 400 |
| Old A + B together (visible old permanent text) | 3,240 | 457 | 810 |
| New permanent instructions (`INSTRUCTIONS.md`) | 3,673 | 565 | 918 |
| Master execution prompt | 1,034 | | 258 |
| Continuation prompt | 816 | | 204 |
| Session-start trio: `handsoff.md` + `NEXT_TASK.md` + `TASKS.md` | 5,104 | | 1,276 |
| `PLAYBOOK.md` whole | 5,387 | 842 | 1,346 |
| `PLAYBOOK.md` one section | | | 80 to 202 |
| `SKILLS.md` | 2,593 | 436 | 648 |
| `README.md` (index) | 2,174 | 312 | 543 |
| All 8 new working documents together | 20,982 | | 5,245 |

Honest reading of these numbers:
- The visible old permanent text was already small (about 810 est. tokens). The new permanent text is about 108 est. tokens (13 percent) larger, because it now carries continuity, multi-agent, testing and review, security, performance and handoff rules that A and B did not contain. It stays inside the 800 to 1,200 target.
- A reduction against the instruction documents you described but I could not see cannot be stated. It is not measured, so it is not claimed.
- The saving comes from what is no longer read. Typical task, by estimate: permanent 918 + session-start trio 1,276 + one or two playbook sections about 350 + up to 3 skills about 1,000, which is about 3,500 est. tokens. Reading everything would be 5,245 plus skills. When the remote SHA equals `last_verified_sha`, no document beyond the trio is re-read, and handoff-only commits never trigger a re-read.

Where the measurable overhead actually is:
1. The descriptions of the 17 plugin skills are in context on every request: 1,076 words, 7,689 characters (about 1,900 est. tokens). All skills were kept, so this is unchanged. Shortening the descriptions would save tokens but needs the skill owner.
2. Whole-skill loads: `ui-ux-pro-max` is 74 files and about 306,861 words, `clone-website` is 29 files and 41,103 words. SKILLS.md forbids reading their data and restricts them to explicit needs.
3. `node_modules/` (4,394 files) and `dist/` (18 files) are tracked in git with no `.gitignore`: every unfiltered search returns noise. README.md of the index says to exclude them. Untracking them needs your approval (TASKS T-013).
4. Re-discovering the repository each session (CSS layering, glass tokens, build gate, deploy trigger). The index now holds these facts in about 10 lines.

## 4 What moved where

- Permanent rules (about 918 est. tokens): `docs/agents/INSTRUCTIONS.md`.
- Procedures (sync, ownership, tests, review, security and performance checklist, publish, handoff, autonomous improvement, recovery): `docs/agents/PLAYBOOK.md`, read by numbered section.
- Prompts: `docs/agents/PROMPTS.md`. Skills: `docs/agents/SKILLS.md`. Index: `docs/agents/README.md`.
- State: `handsoff.md`, `NEXT_TASK.md`, `docs/agents/TASKS.md`.

## 5 Requirements preserved

Requested in the optimization brief:

| Requirement | Where |
|---|---|
| Latest GitHub commit verification | INSTRUCTIONS Continuity and Publishing; PLAYBOOK 1 and 6.5 |
| AntiGravity and Cloud continuity | INSTRUCTIONS Continuity; continuation prompt; PLAYBOOK 7 checkpoint |
| Read and update `handsoff.md` | INSTRUCTIONS Continuity and Handoff; PLAYBOOK 1 and 7 |
| Task tracking and analysis | `TASKS.md`; `docs/analysis/` convention; PLAYBOOK 7 |
| Direct publishing to `main` | INSTRUCTIONS Publishing; PLAYBOOK 6 |
| Multi-agent coordination | INSTRUCTIONS Work; PLAYBOOK 2; SKILLS (concurrent-agent-lock) |
| Conflict prevention | exclusive ownership, re-fetch before publish, hot-file owners: INSTRUCTIONS Work; PLAYBOOK 2, 6.1, 9 |
| Testing and independent review | INSTRUCTIONS Quality; PLAYBOOK 3 and 4 |
| Security and performance | INSTRUCTIONS Quality; PLAYBOOK 5 |
| Autonomous engineering improvement | INSTRUCTIONS Work; PLAYBOOK 8 |
| Final handoff and `NEXT_TASK.md` | INSTRUCTIONS Handoff; PLAYBOOK 7; `NEXT_TASK.md` |
| Incremental sync by last verified SHA | INSTRUCTIONS Continuity; PLAYBOOK 1 (handoff-only commits excluded) |
| Relevant skills only, all skills kept | INSTRUCTIONS Work; SKILLS |
| No rereading everything after minor changes | INSTRUCTIONS Continuity (SHA equal means no re-read) |
| One lead agent by default, reviewers only when justified | INSTRUCTIONS Work; PLAYBOOK 4 |
| No Cloud branches, no force-push, controlled publishing | INSTRUCTIONS Publishing; PLAYBOOK 6 and 9 |
| Update only affected Markdown | INSTRUCTIONS Handoff; PLAYBOOK 7 |
| Record commit SHA and test evidence; verify the remote commit | INSTRUCTIONS Publishing and Handoff; PLAYBOOK 6.5 and 7 |

From the old prompts A and B, rule by rule:

| Old rule | Where now |
|---|---|
| A1 Inspect before editing, never guess structure | Work: read the file from `main` before editing |
| A2 Plan before multi-file changes | Work: plan of at most 5 lines |
| A3 No pushes of breaking changes to `main`; branch and PR by default | Deliberately replaced by direct publishing (user requirement). The safety intent stays: tests, diffstat check, ask-first list, no force-push |
| A3 Atomic Conventional Commits | Publishing; PLAYBOOK 6.2 |
| A4 Match style and architecture | Work |
| A4 Error handling, edge cases, comments only where non-obvious | Quality: production-grade line |
| A4 Never hardcode secrets | Quality; PLAYBOOK 5 |
| A5 Confirm destructive actions | Publishing: ask-first list |
| B1 Act immediately, no permission to inspect | Work and Master prompt: no permission needed to inspect |
| B2 Fetch the latest file content first | Work; PLAYBOOK 6.1 |
| B2 One commit for a multi-file change with `push_files` | PLAYBOOK 6.2 |
| B3 Complete runnable code, no TODO placeholders | Quality: production-grade line |
| B3 Match formatting, imports, naming | Work |
| B3 Handle edge cases without breaking existing behaviour | Quality; PLAYBOOK 3 |
| B4 Concise report: files, what and why, follow-ups | Master prompt report line |
| Repository `guripb13/Portfolio`, base branch `main` | INSTRUCTIONS header |
| 13 named skills (C) | all in SKILLS.md |

Changed on purpose: A3's branch and PR default (replaced, see above); A2 versus B1 and A5 versus B1 (reconciled as in section 2).

## 6 Other findings

- Commit 18a03ff, from an earlier session, removed stray tool text appended to the end of a CSS file. PLAYBOOK 6.4 makes the diffstat check mandatory for that reason.
- Remote branches that are not in `main`: `fix/cursor-panel-glass-scroll` (2 ahead, 46 behind), `fix/glass-card-ambient-glow-reactivity` (2 ahead, 175 behind); `fix/loader-orbit-trails` is already merged. They are Cloud-style development branches and need your decision (T-012). Nothing was deleted or changed.
- `src/tint.css` has one stale comment about the default value (T-011).

## 7 Needed from the user

1. Paste the original Project Instructions, master and continuation prompts, trackers and AntiGravity notes, if they exist, for a second comparison.
2. Decide T-012 (branches) and T-013 (untrack `node_modules/` and `dist/`).
3. If you want exact token numbers, count these files with your own tokenizer.
