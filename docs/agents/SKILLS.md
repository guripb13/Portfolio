# Skill loading index

All skills stay installed. Pick at most 3 per task and read only their `SKILL.md`. Never read a skill's `data/` or `references/` folders unless its SKILL.md tells you to run a script. Names and descriptions are already in context; do not reread them.
Project rules beat skill text: no PRs, branches or worktrees, no force-push.

| Situation | Load | SKILL.md words | Note |
|---|---|---|---|
| Find where something is defined or used | surgical-symbol-reader, or fast-context-guard | 398 / 495 | They overlap: take one. Search with `rg -g '!node_modules' -g '!dist'` (both are tracked in this repo). |
| Small edit or bug fix | ponytail-minimal-coder | 366 | Shortest diff. |
| Ambiguous or risky change | karpathy-guidelines | 219 | State assumptions in the plan. Ask only when a wrong guess would be costly. |
| Bug, crash, failing build or test | root-cause-debugger | 359 | |
| New or redesigned UI | frontend-design (public), ui-ux-pro-max | 2,198 | ui-ux-pro-max has 74 files and about 306,861 words in total. Run its search script; never read its data. |
| Glass effects | glassmorphism-advanced | 374 | The repo's own tokens (`--tg-*`, `--lg-*-tint`, `--ng-*`) come first. |
| Git sync, conflicts, commit wording | git-github-autopilot | 367 | Use sections 1-4. Section 5 (PR and CI) is disabled. |
| Two or more agents on this repo | concurrent-agent-lock | 615 | Use sections 1, 3, 4, 6. Section 2 stores locks in the local `.git`, so it cannot protect Cloud sessions from each other: use the ownership table in `handsoff.md`. Section 5 (worktrees, branches, PRs) is disabled. |
| Input, auth, secrets, uploads, risky code before publishing | security-audit-shield | 771 | |
| Money, rounding, algorithms | superpower-math-planner | 367 | Rare in this repo. |
| Backend, API, database, Docker, CI, MCP server | api-endpoint-tester, database-query-optimizer, docker-devops-pipeline, fullstack-cloud-ship, mcp-server-architect | 378 / 395 / 791 / 410 / 443 | The repo is a static front end: only when the task adds them. Anything touching CI or deploy needs the user's approval first. |
| Clone a website | clone-website | 4,039 (41,103 across 29 files) | Only on an explicit request. Its parallel agents and worktrees contradict the one-lead-agent and no-branch rules. |
| Word, PowerPoint, Excel or PDF output | docx, pptx, xlsx, pdf (public) | | Only when that file type is requested. |

Always loaded in every request: the descriptions of the 17 plugin skills, measured at 1,076 words (7,689 characters). Trimming them is optional and needs the skill owner.
