# Agent documentation index

Read this file only to choose documents. Only the first row is needed every session.

| Need | Read |
|---|---|
| Every session start | `handsoff.md`, `NEXT_TASK.md`, `docs/agents/TASKS.md` |
| Resume an interrupted session | `docs/agents/PROMPTS.md` (Continuation) |
| Start a task from a ready prompt | `docs/agents/PROMPTS.md` (Master) |
| Choose skills | `docs/agents/SKILLS.md` |
| How to sync, claim files, test, review, publish, hand off | `docs/agents/PLAYBOOK.md`: only the numbered section you need |
| The permanent rules (already in the project settings) | `docs/agents/INSTRUCTIONS.md` |
| Why this system looks as it does, what was preserved | `docs/agents/OPTIMIZATION_REPORT.md`: not for normal work |
| Site features, folder layout | `README.md`: only when new to the repo |
| Custom cursor | `CURSOR_MEMBRANE.md` |
| Glass look, colours, tint | header comments of `src/transparent-glass.css`, `src/nav-glass.css`, `src/tint.css` |
| Phone top bar | header comments of `src/mobile-top.css` |
| Project viewer bottom bar | header comments of `src/viewer-nav.css` |
| Deploy | `.github/workflows/deploy.yml` |
| Design analysis | `docs/analysis/<topic>.md` (none yet; created only when needed) |

## Repo facts that save exploration (verified at fba5676)
- Vite, React 19, TypeScript (strict, `noUnusedLocals`), Tailwind 4, GSAP, Lenis, three.
- Every push to `main` deploys to GitHub Pages after `npm install` and `npm run build` (`tsc --noEmit && vite build`). A type error blocks the deploy.
- `node_modules/` (4,394 files) and `dist/` (18 files) are tracked and there is no `.gitignore`. Exclude them from searches. Never edit them.
- CSS import order in `src/main.tsx` decides ties, later wins: index, liquid-glass, mobile-top, header-pair, transparent-glass, nav-glass, touch-targets, tint, viewer-nav.
- The glass look is token driven (`--tg-*`, `--lg-*-tint`, `--ng-*`). `src/tint.css` remaps those tokens from one value (`src/lib/tintSettings.ts`).
- Phone means under 768px (`max-width: 767px`). Touch means `(pointer: coarse)`.
- `src/components/ShareButton.tsx` uses CRLF line endings; the other files checked use LF.
