# Prompts

Paste one of these as the first message. Replace the text in angle brackets.

## Master execution prompt

```
Task: <what to do, and any constraint>.
Rules: the project instructions (copy: docs/agents/INSTRUCTIONS.md).
1. Sync: get the remote main SHA. Read handsoff.md, NEXT_TASK.md, docs/agents/TASKS.md. If the SHA differs from last_verified_sha, read the commits since then and only the docs they or this task touch (PLAYBOOK 1).
2. Skills: choose at most 3 from docs/agents/SKILLS.md and read only those.
3. Agents: you are the lead and work alone unless PLAYBOOK 4 or 2 says otherwise. If parallel agents are used, publish the ownership table in handsoff.md first.
4. Build the smallest correct change. Test it (PLAYBOOK 3). Review your own diff; get an independent review only if PLAYBOOK 4 requires one.
5. Publish to main without force (PLAYBOOK 6). Check the diffstat and the remote SHA.
6. Hand off (PLAYBOOK 7): handsoff.md, TASKS.md, affected analysis docs, NEXT_TASK.md, with the commit SHA and the test evidence.
Report: files changed, what and why, tests run and results, commit SHA, follow-ups (env vars, installs), next step.
```

## Continuation prompt (interrupted Cloud or AntiGravity session)

```
Resume an interrupted session. Do not start over and do not trust anything that was not committed.
1. Get the remote main SHA (S). Read handsoff.md: last_verified_sha (V), In progress, Owners.
2. S equals V: no re-sync. Otherwise read the commits V..S and only the docs they touch.
3. For every In progress item, read the listed files on main: already published, partly published, or untouched. Never redo published work.
4. Dead sessions leave nothing but main. If handsoff.md is missing or unclear, rebuild the state from the last 20 commits and NEXT_TASK.md, and record your assumptions in handsoff.md.
5. Re-claim the files, finish the smallest remaining step, test (PLAYBOOK 3), publish (PLAYBOOK 6), hand off (PLAYBOOK 7).
Report what was already done, what you finished, the commit SHA and the test evidence.
```
