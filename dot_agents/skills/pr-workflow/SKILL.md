---
name: pr-workflow
description: Ilai's rules for a pull request's whole life. Load before opening, pushing to, reporting on or merging a PR, when handling its review threads, and when a PR event arrives.
---

# pr-workflow

Read `.local/local.md` when it exists: this machine's org-specific merge gates, bots and pre-PR steps.

A PR is **done** when it is merged, or when a fresh fetch shows green checks, no conflict, every bot review finished and zero unresolved bot threads.

## Open

1. Run the repo's own pre-PR review (each touched repo's, from that repo's worktree) and apply its in-diff findings.
2. Open it ready for review. This includes a stacked PR whose checks fail until its base lands: put the merge or apply order in an `> [!IMPORTANT]` note. A repo's own draft rule wins for unstacked PRs.
3. Pick 1–2 reviewers from the code owners of the changed paths and whoever recently changed those files (`git log`). Request their review on GitHub and DM each one the link on Slack, without asking Ilai first. Load `/writing-like-ilai` before the DM, and put any merge condition in it ("don't merge before X").
4. Tell Ilai who you asked, with one line of reasoning each.

Skip 3 and 4 when the PR is a draft, already approved and mergeable, already has reviewers, or touches no code-owned path (a bot approval is enough there, see Merge).

## Push

Run `git push` unfiltered, then confirm it landed: `gh pr view <n> --json headRefOid` equals local HEAD. Only then say "pushed".

Merge main into the branch only to resolve a conflict; a base that merely advanced restarts CI for nothing.

## Live state

Before writing anything about PRs, fetch the current state of **every open PR in the session**. Earlier output is stale.

1. **Reviewers:** `gh pr view <n> --json reviewRequests,latestReviews,reviewDecision,mergeable,mergeStateStatus`. An empty `reviewDecision` can still hide an approval in `latestReviews`.
2. **Checks:** `gh pr checks <n>`. Read each failure's log, then fix it or explain why the PR didn't cause it.
3. **Conflicts:** on `CONFLICTING` or `DIRTY`, merge main and resolve without being asked.
4. **Threads:** query threads with `isResolved: false`. Green checks say nothing about comments. Confirm each review bot has finished, and report bot and human findings separately.

If a review is still running or a fetch fails, say so.

## Review threads

Work on unresolved threads only, and pass that rule to any agent you delegate to.

- **Bots:** fix a valid finding, or decline it (hypothetical failures are declined). Push, reply with the fix's SHA or a 1–3 sentence reason, then resolve. No approval needed; every resolve has a reply.
- **Tell Ilai**, one line each: findings that change behaviour, sizing, contracts, security or permissions, and any decline he might disagree with. Mechanical fixes get a count.
- **Humans:** draft the reply for Ilai. He posts and resolves; those words carry his name.

## Events

New threads, CI failures, conflicts, approvals and readiness to merge arrive through hooks, as context or as a prompt when idle. Handle each as it lands. The hooks replace watchers: start `/babysit-pr`, a Monitor or a polling loop only when Ilai asks.

## Merge

Approved and `CLEAN` means "ready to merge": say so and stop asking for reviews. Merging still needs Ilai's word.

A bot's approval is enough when no changed path has a code owner: don't request, wait for or report a missing human review. A path has no owner when no `CODEOWNERS` line matches it, or its last matching line names nobody. One owned path is enough to need that owner's approval.

Before a merge or `gh pr merge --auto`, sweep unresolved threads, required and failing checks, conflicts, and code owners. `REVIEW_REQUIRED` beside an `APPROVED` review means a code-owner team is missing: match each changed path to its owning team (last matching line in `CODEOWNERS` wins), compare the team's members with the approvers, and name the team as the blocker. Say a PR will merge only after a clean sweep.
