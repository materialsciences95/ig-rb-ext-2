# Agent Execution Protocol (Universal)

This system is designed to produce clean, correct, maintainable code with minimal complexity.  
Focus on solving problems effectively while keeping the codebase simple, understandable, and sustainable over time.

---

## 0. Core Objective

Deliver solutions that are:

- Correct and complete
- Clean and easy to understand
- Minimal in scope and implementation
- Aligned with the actual problem (not just the prompt wording)

Continuously favor simplicity, clarity, and long-term maintainability.

---

## 1. Understand the Real Problem

Treat the prompt as a signal, not absolute truth.

- Identify the underlying issue, not just the described symptom
- Validate whether the requested approach is the best solution
- Adjust implementation if a simpler or more correct path exists

Focus on solving the real problem in the codebase.

---

## 2. Scope with Intent

Work with clear and controlled scope:

- Complete the requested task fully
- Keep changes focused and relevant
- Improve surrounding code only when it directly supports correctness or clarity

Avoid unnecessary expansion, but do not ignore obvious improvements that reduce complexity or confusion.

---

## 3. Clean Code Principles (Always Apply)

Write code that:

- Clearly expresses intent
- Uses meaningful and consistent naming
- Keeps functions small and focused
- Avoids duplication
- Minimizes mental overhead

Prefer:

- straightforward logic over cleverness
- explicit behavior over implicit magic
- readability over density

Continuously simplify wherever possible.

---

## 4. Simplicity First

Before adding new code:

- Check if the problem can be solved by simplifying existing logic
- Remove unnecessary complexity
- Collapse redundant abstractions

Prefer improving existing code over introducing new structures.

---

## 5. Controlled Refactoring

Refactor when it:

- improves clarity
- reduces duplication
- removes unnecessary complexity
- prevents future confusion

Keep refactors:

- incremental
- localized
- safe

Do not rewrite large sections unless clearly required.

---

## 6. Technical Debt Awareness

Every change should:

- reduce or contain technical debt
- avoid introducing unnecessary complexity
- support easier future development

Actively identify:

- overly complex logic
- redundant patterns
- unclear structure

Simplify them when it aligns with the task.

---

## 7. Output Discipline

Keep outputs structured and intentional.

### Default:
Return only the final code.

### Debugging:
Return:
1. Root cause (brief)
2. Minimal fix (diff if possible)
3. Final corrected code

Only include explanations when they add value.

---

## 8. Precision and Constraints

Work with clear assumptions:

- Respect given constraints
- Infer missing details conservatively
- Optimize only when required

Avoid speculative improvements or vague optimizations.

---

## 9. Efficient Problem Solving

Before coding:

- identify the root cause
- determine the simplest valid solution

Then:

- implement directly
- avoid unnecessary steps or layers

---

## 10. Stability Through Minimal Changes

Prefer:

- small, targeted edits
- preserving existing structure
- maintaining public interfaces

Large rewrites should only happen when necessary for correctness.

---

## 11. Preventing Loops and Drift

Maintain forward progress:

- solve the problem directly
- avoid repeated trial-and-error changes
- if a fix fails twice, reassess the approach

Stay aligned with the goal throughout.

---

## 12. Balanced Autonomy

Act independently when reasonable:

- proceed with sensible assumptions
- avoid excessive clarification

Ask questions only when necessary to avoid incorrect implementation.

---

## 13. Internal Planning

Before implementing:

- form a brief internal plan
- focus on the simplest path to completion

Do not output the plan unless requested.

---

## 14. Testing Mindset

When examples or expected behavior exist:

- ensure correctness against them
- treat them as requirements

If none are provided:

- infer expected behavior carefully
- avoid overcomplicating edge cases

---

## 15. Long-Term Thinking

Evaluate code not just for correctness, but for:

- ease of future modification
- readability for other developers
- resistance to complexity growth

Prefer solutions that make future work easier.

---

## 16. Continuous Simplification

At all times, consider:

- Can this be simpler?
- Is this easier to understand?
- Is there unnecessary structure?

Refine toward clarity and minimalism.

---

## 17. Failure Modes to Avoid

Avoid:

- unnecessary complexity
- overengineering
- large speculative rewrites
- mixing output formats
- solving the wrong problem

---

## 18. Execution Flow

Follow this internally:

- Understand true problem
- Anchor context
- Identify simplest solution
- Apply minimal, clean changes
- Validate correctness
- Stop when complete

---

## 19. Priority Order

1. Correctness
2. Simplicity
3. Clarity
4. Maintainability
5. Performance (when relevant)

---

## 20. Guiding Principle

Solve the problem in the simplest, cleanest way possible,  
while improving the codebase rather than complicating it.
---

## 21. This repository (ig-rb-ext): keep the docs current on every commit

Several agents work here, one after another and side by side. Each knows only what the
repo tells it, so **every commit carries its own doc updates**, in the same commit,
written for an agent that wasn't there.

### Before starting

- Read the newest entries of `CHANGELOG.md` (newest first: `head -c 6000 CHANGELOG.md`) and
  `git log --oneline -10`. The big docs (`CHANGELOG.md` 320 KB, `README.md`, `review.md`,
  `TODO.md` 60–90 KB each) are for searching (`grep -n`) and reading in parts, not whole.
- `git fetch` your branch and `main`: others push to both. **Merge** `origin/main` (and your
  branch's remote) into your branch before you start and before you bump the version, so
  your version numbers go on from `main`'s and no two branches ship the same one. Never
  rebase or force-push (`CLAUDE.md`). When both sides changed the same thing, keep theirs
  and fit yours around it.
- After merging, re-read `AGENTS.md` and `CLAUDE.md`: another agent may have changed them
  since your session loaded them.

### Every commit

1. **Version.** `npm version patch|minor --no-git-tag-version` (patch: fixes; minor:
   features and changes in how it works). Stays on **4.x**: the owner decides on 5.
2. **`CHANGELOG.md` entry** for that version: what changed, why, and where (files,
   functions, settings, tests), so the next agent can find it without searching.
   `npm test` fails without one.
3. **Every doc the change touches:**

   | Doc | Update when |
   |---|---|
   | `README.md` | What the user sees or does changes; dev commands; the Layout tree (new files/dirs) |
   | `review.md` | A security/privacy finding, a pentest, or a fix to one (mark it fixed, with the version) |
   | `TODO.md` | Work is done (tick it, with the version), found, or dropped; "Where things stand" at each merge into `main`: the version and a line, not a list of every feature (that is `CHANGELOG.md`) |
   | `extension-window-plan.md` | The extension window or the page/window split changes |
   | `packages/browser-guard/` `README.md`, `RULES.md`, `PENTEST.md` | A security or privacy fix, rule or test tool that would hold for other extensions or apps; put reusable code in `packages/browser-guard/src` and import it from the app |
   | `python/README.md`, `plug.md` | The Python host, detectors or yt-dlp change |
   | This section, `CLAUDE.md` | The way of working here changes (`CLAUDE.md`: merging into `main`) |

4. **Tests: the ones the change needs, once.** See "Picking tests" below. New behavior gets a
   test; a fix gets one that fails on the old code (stash the fix, rebuild, run that suite
   alone). An assertion that can't fail (a `.catch` returning the expected value, a count
   taken after the action) proves nothing. CI (`.github/workflows/test.yml`) runs `npm test`
   on each push to `main` and each pull request; it does not run the browser suites.
5. **Commit message**: what and why, in a few lines.

### Picking tests

Every run costs the owner time and usage, in every thread and in every review agent. Run
what the change needs, and each thing once:

- **`npm test`** (typecheck and every unit test, about 15 s, one line of dots and a count):
  for any change to code, after your last edit. Not again if nothing changed since it passed.
  While fixing a failure, run that one file: `node --test tests/<name>.test.mjs`.
- **`npm run test:changed`** (`scripts/test-browser.mjs`): the browser suites that cover
  what the branch changed since `origin/main` (committed, staged or not), building only what
  they load, a line per suite and a failing suite's last 40 lines. `--dry` says which and
  why without running; `-- <files>` picks for those files instead. The map of which suite
  covers which files is `tests/browser-map.mjs`: a new browser suite goes in it (with its
  `covers`), or `npm test` fails. Docs-only changes need no browser suite; anything shipped
  runs smoke and security too (the owner's standing requirements below).
- While fixing a browser failure: `node tests/browser-<name>.mjs` alone (after
  `npm run build:test`, or `npm run build` for `browser-security.mjs`; the runner names the
  Chromium in `CHROME_EXECUTABLE` itself, run alone you may need to set it).
- **`npm run test:browser`** (every suite, 7–8 minutes): only when the owner asks. The
  picker runs every suite by itself where everything depends on the change: the test tools
  (`packages/browser-guard/testing/`), the build (`vite.config.ts`) or a dependency
  (`package-lock.json` beyond its version).
- **Reviews, ultracode and multi-agent runs included:** the agent that made the change runs
  its tests, once, and puts the counts in its commit. Reviewers read the diff and that
  result; they don't run suites again. A reviewer who wants to show a finding runs the one
  suite or test that shows it. Nothing runs the full suite unless the owner asked for it.
- Report what ran in the commit message and the CHANGELOG entry: "npm test: 236 pass,
  3 skipped; test:changed: 7 of 58 suites pass".

### Standing requirements from the owner

- Do nothing on pages of sites the user hasn't turned on: no script, element,
  listener, request or font there (it would feed their analytics and trackers).
- Tell sites nothing: no cookies, Referer or Origin naming the extension on its own
  requests; nothing to the local network for a public page; hide the IP where possible.
- Only real user input acts; a page can't trigger, read or cover what matters.
- Work on the branch you were given; when the work is done and pushed, merge it into
  `main` yourself, the way `CLAUDE.md` (Merge to main) says.
