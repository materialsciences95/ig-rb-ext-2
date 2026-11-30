@AGENTS.md

## Merge to main

Standing order from the owner (4.24.1): when the work you were asked for is finished,
tested and pushed to your branch, **merge it into `main` yourself, every time**, without
being asked again; they can still say "merge to main" for a branch of someone else's.
That is the permission to push `main`, for that merge only. Merge the branch you were
given, or the branches they name, one at a time, the way the `Merge … into main` commits
in `git log --merges` did:

```bash
B=claude/your-branch                              # the branch to merge
git fetch origin main "$B"
git checkout main && git merge --ff-only origin/main
git merge --no-ff --no-commit "origin/$B"         # resolve conflicts, then the steps below
```

1. **Conflicts**: keep both sides' behavior. `CHANGELOG.md` keeps every entry; two
   branches numbered from the same version keep their numbers, the repeated heading
   naming its branch (`## 4.18.0 — date (claude/…)`).
2. **Version**: when `main` had commits the branch lacks, the merge is a version of its
   own: `npm version minor --no-git-tag-version` past the highest of both sides, with a
   CHANGELOG entry naming the branches merged and every fix the merge needed (files,
   tests). When `main` was already in the branch, the branch's version stands.
3. **Tests**: on the merged tree, `npm test` and `npm run test:changed` (mid-merge it picks
   the browser suites for everything the merge brings onto `main`, conflict fixes included).
   The whole browser suite only when the owner asks (AGENTS.md, "Picking tests"). When
   `main` was already in the branch and the branch ran these on the same tree, its result
   stands: don't run them again.
4. **Commit and push**:
   ```bash
   git commit    # "Merge $B into main: <version>, <what it brings>", then what the merge fixed and the test counts
   git push origin main
   git checkout "$B" && git merge --ff-only main && git push origin "$B"   # the branch goes on from main
   ```

No pull request unless the owner asks for one; nothing is rebased or force-pushed.
