---
name: pr-workflow
description: Ilai's rules for a pull request's whole life. Load when work turns up a change worth its own PR, before opening, pushing to, reporting on or merging a PR, when handling its review threads, and when a PR event arrives.
---

# pr-workflow

Read `.local/local.md` when it exists: this machine's org-specific merge gates, bots and pre-PR steps.

A PR is **done** when it is merged, or when a fresh fetch shows green checks, no conflict, every bot review finished, zero unresolved bot threads, and its proof published (Open, step 3).

## Open

**Open on your own judgment.** When the work turns up a change that belongs in a PR (a follow-up you would otherwise offer, a fix in a sibling repo, a missing config or doc), open it and report the URL. It qualifies when it follows from the current task, you have evidence it is needed, and it stands as its own reviewable PR. Offer it in one line instead when it rests on a product or design choice that is Ilai's. Opening is the whole grant: merging, applying and deploying keep their own approval.

1. Run the repo's own pre-PR review (each touched repo's, from that repo's worktree) and apply its in-diff findings.
2. Open it ready for review. This includes a stacked PR whose checks fail until its base lands: put the merge or apply order in an `> [!IMPORTANT]` note. A repo's own draft rule wins for unstacked PRs.
3. **Prove it before a person is asked.** Follow the repo's `/prove-it` to its verifier's verdict (inline when it is explicit-only), with effort matched to the risk: a small change that is easy to undo takes command proof. **One verifier per PR, on `sonnet`**, security PRs included (their code review is what runs on `opus`): after a fix or new proof, send the same verifier what changed with SendMessage and have it judge again only the claims that touches. This replaces a repo skill's "dispatch a fresh verifier"; start a new one only when the first can't be reached. Publish it in the body with one line, `Proof: PROVEN at <sha>, reviewed for <angles>`, or `Proof: PARTIAL at <sha>, …` with each gap under `## Unproven`, the check that will close it and how to undo the change. The Summary opens with why the PR exists and who wanted it, for a reader who doesn't know the area. After later commits, say why the evidence still holds or capture it again, then update the sha.
4. Find the **area owner**: the person who is a code owner of the changed paths and also wrote most of the recent commits to that code (`git log`), or to the system it configures when the PR is in a config repo.
   - **Clear owner** (both signals name the same person): request their review on GitHub and DM them the link on Slack, without asking Ilai. Add a second reviewer only when another owned area needs its own approval.
   - **Signals split:** open the PR anyway and give Ilai your top candidate with the evidence; he picks.

   Load `/writing-like-ilai` before the DM. Put in it why the PR exists, what was proven and what wasn't, any merge condition ("don't merge before X") and the one question only the owner can answer.
5. Tell Ilai who you asked, with one line of reasoning each.

Skip 4 and 5 when the PR is a draft, already approved and mergeable, already has reviewers, or touches no code-owned path (a bot approval is enough there, see Merge). If the bots then finish without approving, do 4 and 5 after all.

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

A bot's approval is enough when no changed path has a code owner: don't request, wait for or report a missing human review. A path has no owner when no `CODEOWNERS` line matches it, or its last matching line names nobody. One owned path is enough to need that owner's approval, and there a bot's approval may not unblock the merge, even when GitHub shows the PR as approved.

Bots that only comment leave the PR unapproved. Once they have all finished and none approved, find a reviewer as in Open, step 4.

Before a merge or `gh pr merge --auto`, sweep unresolved threads, required and failing checks, conflicts, and code owners. `REVIEW_REQUIRED` beside an `APPROVED` review means a code-owner team is missing: match each changed path to its owning team (last matching line in `CODEOWNERS` wins), compare the team's members with the approvers, and name the team as the blocker. Say a PR will merge only after a clean sweep.
