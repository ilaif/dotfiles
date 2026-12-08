---
name: ilai-review
description: Review a PR, stack or packet the way Ilai does — requirement first, solution and data model, review artifact, GitHub review, author DM, then mandatory evidence-backed learning.
disable-model-invocation: true
argument-hint: <PR number or URL>
---

# ilai-review

Review a PR the way Ilai does: understand what was **asked**, then how the PR **answers** it, then hunt for gaps through Ilai's **lenses**. Ilai reads a Claude artifact, comments on it, and the result becomes a GitHub review and a DM, all in his voice.

Every finding is **real**: a concrete scenario on this code's actual use, verified against source at the PR head. A failure you can only imagine stays out of the review entirely.

**Branches:** a stack (Ilai says "the stack", or the PR body lists layers) follows [references/stack.md](references/stack.md) for steps 1–8. A packet (several PRs reviewed together, or an author's overview page listing them) follows [references/packet.md](references/packet.md) alongside the steps below.

**Voice:** everything that goes out under Ilai's name (the artifact's prose, inline comments, the review body, the DM) is written with `/writing-like-ilai`. Load it before step 5.

## Steps

### 0. Check the model

Read the model you run on from your system prompt. If it is an Opus or an Astra model, continue. Otherwise, before any other tool call, ask Ilai (AskUserQuestion): name the current model and offer "continue on <model>" or "stop, I'll switch with `/model`". Stop on anything but an explicit continue.

Done when: the model is Opus or Astra, or Ilai approved continuing on the named model.

### 1. Snapshot the PR

```bash
gh pr view <N> --json title,body,headRefName,headRefOid,files,additions,deletions,reviewDecision,mergeStateStatus,reviewRequests
```

Then list **unresolved** review threads only (GraphQL `reviewThreads`, `isResolved == false`) with author and first line. Bot threads (Codex, CodeRabbit, Baz) count as prior findings: a matching finding of yours becomes "+1 to the thread", not a duplicate. Note whether CodeRabbit reviewed the head SHA or an older commit.

Done when: you know the head SHA, the linked tickets, the changed areas, and every open thread.

### 2. Check out the head

A sibling worktree of the main clone:

```bash
git fetch -q origin pull/<N>/head:pr-<N> && git worktree add -q ../<repo>-pr<N> pr-<N>
```

When `pull/<N>/head` isn't found, fetch the branch: `git fetch -q origin <headRefName>:pr-<N>`.

Done when: the worktree's HEAD equals `headRefOid`.

### 3. The requirement

Fetch every linked ticket (Linear `get_issue`) and its design reference before writing anything: the ticket records decisions (where config lives, push vs pull, flags) that Ilai already made. From the PR body and its tickets, write the **asks** as a short table: ask id, meaning, what in the PR delivers it. Name the gating (flag, tenant list), the deploy order, and the PR's own Known gaps.

Read your own earlier reviews on the ticket's other PRs (above all the merged base of a stack): `gh api --paginate repos/<o>/<r>/pulls/<M>/reviews` and `/comments`, filtered to `ilaif`. Each must-fix you raised there and the author fixed is a recorded decision: check it still holds at this PR's head (`git log -S '<removed symbol>'` finds the commit that undid it). This once caught an earlier must-fix fix removed by a cherry-picked commit with no rationale.

Done when: every ask maps to a piece of the change or is marked missing, the ticket's recorded decisions are listed, and every earlier must-fix of yours on the ticket still holds or is a finding. Check each question against that list before it goes anywhere: one that reopens a recorded decision goes to Ilai, flagged as such.

### 4. The solution

Read the core yourself: migrations and schema, the write path, the read/list path, and any shared code that runs for every tenant.

Map the **data model** before judging anything: every table the feature reads or writes, grouped by layer (domain, per-channel state, routing/config, delivery), with its writer. Name where the new code **hooks into** the existing flow (which workflow, service or capability calls it) and whether it rides an existing framework or a side path. When the feature selects "new" rows, read how those rows are written (upsert on a fixed id? which timestamp moves on update?) before trusting the selection.

Delegate the other half (usually the client) to one `sonnet` subagent with a narrow brief: the diff command, the contract files, the focus files, "real correctness bugs only, at most 8, file:line + scenario + fix", and the repo's team rules. **Verify** each of its findings against source and against the PR's own test evidence (a live proof in the Testing Notes beats a subagent's belief): keep it, downgrade it (say which path reaches it), or drop it.

When a suspected bug comes from reading code (two paths that treat the same input differently), write a throwaway probe test in the worktree that builds the input and prints both outputs; delete it after. A probe that can't reach the path drops the finding. Before a style or formatting nit, check the formatter config covers that path (vendored code may be excluded on purpose). Replay: a session-tag divergence between an allowed and a guarded path produced empty output in a probe and was dropped; long lines in a vendored lib were excluded from the formatter on purpose.

Done when: every changed area has been read by you or by the verified subagent, and every lens below has been applied to it.

### 5. The review artifact

Publish a Claude artifact (the Artifact tool). A subagent may write the HTML from a full brief; read the file before you publish it. Layout:

- **Labelled a review**: the artifact title and the page's `<h1>` both read `Review: <PR or ticket> <topic>` (`Review: TICKET-123 ingest stack`); the verdict sits on its own line under the `<h1>`. Readers take a page headed by the change or the verdict for the author's plan. Replay: a stack review page's `<h1>` was its verdict, and Ilai asked for "Review" in the title.
- A 5-row **TL;DR** first (the change, verdict, must-fix, question, next), each row ending in a link to the section or finding card it summarizes.
- Two parts, each opened by a full-width divider. A short table of contents pinned on the left on wide screens highlights the section in view; part cards at the top replace it on narrow ones.

1. **What the PRs do**: the reviewed scope as built, with no verdicts. The change in plain words; a PR table (what each does, deploy step); **see it working** (the author's screenshots, captioned step by step, plus a proof table of their test runs: scenario → observed result); how it works (diagrams); **data model: where it hooks in** (table per layer + one card per hook point).
2. **The review**: verdict (blocking, questions, ready, status) → ticket fit (asks vs delivery, design changes against the ticket) → interface changes → **findings** (cards, severity-labelled, each linking its `file:line`) → checked-and-fine → **proposed model** (for a must-fix that changes the design: today vs proposed cards, a diagram of the proposed flow, the proposed tables and column mapping) → reviewer questions → **action items**.

**Action items**: every finding, follow-up, nit and to-do is a checkbox row, with the same checkbox on its finding card. A box checks only once its resolution text (a commit, PR or answer) is filled, and agents mark items the same way through `db_write`. The checks live in the artifact's database, so every reader on every machine sees one state. A banner in the hero counts must-fixes done and turns green, "Good to go", when all are checked. A mini copy of that bar ends the table of contents, so progress stays in view while the reader scrolls. Build it from [references/action-items.md](references/action-items.md): the declaration, the publish order and the code.

Every ticket and PR is a link, every code mention a GitHub permalink at the head SHA.

**Screenshots:** take the 2–3 that illustrate a section. From the PR description, GitHub attachment URLs need auth, so take the signed ones and download within minutes:

```bash
gh api repos/<owner>/<repo>/pulls/<N> -H "Accept: application/vnd.github.full+json" --jq .body_html \
  | grep -oE 'https://private-user-images\.githubusercontent\.com/[^"]+' | sed 's/&amp;/\&/g'
```

Convert each to JPEG (`sips -Z 1100`) and inline it as a data URI. When the PR has none, take them from the author's overview artifact: `Artifact` list with `scope: "files"`, read each image, then copy it server side with `files: {path: {artifact, path}}`.

A new artifact publishes private: ask Ilai to share it, and to give the author Contributor access so they can check items, before the DM links it.

Done when: the page is published and declares `db`, its title and `<h1>` start with `Review:`, its section openers read as one story, every finding has a source link and a checkbox, and `db_list` on `checks` answers.

### 6. Reviewer comments

The artifact is watched from publish. When Ilai comments:

- Read all threads (`ArtifactComments` read). Threads not sent to Claude take no reply: answer each as a **Q-card** in "Reviewer questions", add its action as a new `ITEMS` row in "Action items", then republish.
- A GitHub link `…/changes#diff-<hash>R<line>` names the file by `sha256(path)`: match it against the hashes of `git diff --name-only` to find the file.
- Research each question in the code first (tables, call sites, real numbers from the PR's test notes) and answer with that evidence.

Done when: every open thread has a Q-card and, where it implies work, a to-do line.

### 7. The GitHub review

Map every finding, question and to-do to a **diff line** at the head SHA (RIGHT side). Items with no line go into the summary body, which also links the artifact. A review comment can't join an existing thread: a "+1 to <name>" goes in the body or in your own inline comment that names them. When the artifact has a proposed-model section, reply on the must-fix thread with its `#proposed` link.

Right before posting, re-read `headRefOid`: when it moved, fetch it, read `git log <reviewed>..<new>` for anything that changes a finding, remap each line, and set `commit_id` to the new head. Check each line falls inside a diff hunk (`git diff -U3 origin/main...HEAD -- <file>`, `@@ +start,count`); an unchanged line (an old comment, say) gets 422 "Line could not be resolved" and goes in the body. Replay: a PR moved 3 commits during the review and a nit sat on an unchanged comment line; two posts failed with 422.

Each inline comment is one point, a question or a position, keeping the scenario and the `file:line`; the artifact's card prose stays in the artifact.

The body opens with the blocker: a must-fix "blocks merge", or, when the PR's whole effect sits behind a flag that defaults to off, it is "must-fix before the flag turns on" (Ilai approves flag-gated work with open must-fixes). The review's `event`:

| Ilai said | Event |
|---|---|
| nothing about approval | `COMMENT` (never `REQUEST_CHANGES`) |
| approve, after comments are already posted | a second `APPROVE` review whose one-line body points at those comments |
| approve with comments, before anything is posted | one `APPROVE` review carrying the inline comments |

Submit in one API call, always with `event` set (a pending review finished in the GitHub UI loses its API-set body, and a submitted empty-body review can't be edited):

```bash
gh api -X POST repos/<owner>/<repo>/pulls/<N>/reviews --input review.json   # commit_id, body, event, comments[{path,line,side,body}]
```

Done when: the review is submitted with its body, and its inline count (`gh api --paginate …/pulls/<N>/reviews/<id>/comments`) matches what you mapped.

### 8. DM the author

Find the author's Slack id (`slack_search_users` by name), read the last ~15 DMs to mirror tone, then send one short burst:

- the review link + "review is in!", and whether it is approved
- the blocker in one line (or "no blockers"), then the questions in one line
- the artifact link (to `#proposed` when there is one)

Done when: the DM is sent and its link is reported.

### 9. Learn and improve (mandatory)

Run this before the final hand-back of every review, including one stopped early, and again after addressing later feedback.

1. Compare the initial findings and approach with Ilai's corrections, artifact comments, the final review and observed tool failures. Name missed checks, false positives, evidence that changed a conclusion, and workflow friction. Silence is no feedback, not agreement.
2. Turn each reusable lesson into a rule: **trigger → check/action → completion criterion**, with its supporting comment, source link or observed failure. PR-specific facts stay in the review; promote preferences only when Ilai states them, correctness lessons only when verified against source.
3. Read the installed `SKILL.md` and any reference you will change. Update the owning step or lens in place; a branch-only rule goes in that branch's reference. Merge overlapping rules and replace contradicted ones. This step authorizes local edits to this skill and its references; committing, pushing or editing other skills needs separate authorization.
4. Replay each rule against the case that taught it: name what the old text missed and how the new text catches it. Check the edit keeps source verification, real-findings-only severity and the review/DM flow.
5. Report the changed path and a one-line lesson, or **"Learning check: no evidence-backed update."**, or the blocker that stopped the update.

Done when: every supported lesson is saved once in its owning guidance and replay-checked, or the no-update outcome is reported. The review is finished only after this check.

## Lenses

Apply every lens to every changed area.

Read `.local/local.md` too when it exists: this machine's org-specific lenses and replays (repo paths, vendored-lib lists, real cases). It stays out of the public dotfiles.

- **Requirement fit**: does each ask hold for every input class the code takes? A mode or branch that drops rows the ask says must be visible is a must-fix.
- **Snapshot tables**: stored data never joins or relates to tables the scan pipeline rewrites each run. Records key on natural ids (ARN, account id) or lineage roots, never a version id or snapshot id; snapshot data is read live only. Name every snapshot table the feature touches and how.
- **Replicas**: any in-process cache or state assumes one pod. With several, what does cost and consistency look like across pods (a page's calls split, different staleness windows)?
- **Scale**: what grows the work (items, paths, rows, new data sources)? Prefer joins, filters and pagination in SQL; work rebuilt in memory per request is a GA follow-up. A cap that truncates silently makes counts wrong: ask for a visible "partial results". A new loop over a whole collection inside a per-item or per-principal loop gets a number before any verdict: a throwaway synthetic test at 3 sizes, run on main and on the head (copy the head file in, restore with `git checkout --`), plus the PR's `perf:` commits checked against the head (`git log origin/main..HEAD`), since a later commit can undo a hoist. Superlinear growth on a path a globally-on flag runs (shadow jobs count) is a must-fix. Replay: a PR moved a covering scan back into the principal loop after a perf commit hoisted it, 60 ms → 16.8 s at 3,200 patterns; tests and CI were green.
- **Real input for perf fixes**: a PR that fixes an incident's timeout or slowness with evidence from synthetic data only: fetch the incident's stored input (the request or manifest the failed run left in S3; its location is in the activity's error context in Datadog) and one real data file, then time each optimization on it, splitting I/O from CPU (remote read vs download + local run). An optimization that does nothing on the real input becomes a "drop it" question, whatever its synthetic speedup. Done when each optimization in the PR has a number on the real input. Replay: a PR added 490 lines of row-group-selective parquet rewrite (synthetic −43%); the customer's real file had 0 of 442 row groups clean, and DuckDB over S3 took 613 s vs 14 s download + 2 s local, so staging alone was the fix.
- **Flags**: rollout goes through one feature flag checked on both server and client, not a hard-coded tenant list. Two gates (code list + backoffice targeting) is a question: name the failure when they disagree.
- **Settings placement**: routing choices (what to send, where) live where they can be edited later (a rule or settings page), not on a one-time install form.
- **UI at scale**: a list that can grow (cards, chips, samples) needs a table, filter or limit; a sample says it is a sample and links to the full set.
- **Delivery model**: domain tables hold domain objects only; each outbound channel (Slack, SIEM, email) keeps its own state, and every send leaves a delivery row (reuse the existing delivery table before adding one). A path whose only record of a send is a workflow id or a log is a must-fix.
- **Select by state, not time**: "what still needs sending" is a ledger query ("matches, no sent row at this revision"), not "created since run start". A time window silently drops updated rows (repeat events, late-arriving children).
- **Coupling**: a new channel reads the domain through a domain read, not through another channel's repo.
- **Purpose**: every new table, column and event type has a stated job, and shipped code has a caller. Ask "what is X for?" where the PR doesn't say; built-but-unregistered code waits for the PR that exposes it.
- **Shared paths**: code that runs for every tenant keeps its behaviour; check the refactor is a pure move.
- **Layering**: for every new export in a shared lib (`libs/pg` above all), grep its consumers. Shared rules and row mapping used by two apps belong there; policy with one consumer (time horizons, resume rules, "re-enable starts now" in SQL `CASE`) belongs in that app's `domain/` with queries in its `adapters/pg`. A precedent file doing the same is drift, not a justification.
- **Exhaustive mappings**: a `Partial<Record<DomainEnum, …>>` or a lookup with a `?? DEFAULT` fallback over a domain enum: count the unmapped values against the enum's source and name them. Ask for a full `Record` (ideally the kind declared next to the enum) so a new value fails tsc.
- **Robust, in the right boundary**: for each new piece of domain logic (how a domain value is read, what an object targets or means), ask two things, and raise a must-fix when it fails either:
  1. **Robust to the next requirement**: will it still hold when the next feature, resource type or input form arrives? A shortcut sized to today's one case is the smell: a one-off regex, a special-case branch, a hard-coded list. When the next case would need another copy, or the shortcut silently gives a wrong answer (a skipped input, a count that drops to 0), ask for a domain object that every scope of its kind can use (all Azure, all AWS).
  2. **Right boundary**: it lives in the module that owns the concept, not in whichever consumer needed it first. Grep for an existing owner (a shared lib's domain object, a per-type hook) and ask the PR to extend that one.
  An older shortcut on main doing the same (the precedent) is drift: make it a follow-up, never a reason to accept. Replay: a PR parsed cloud resource ids with a regex written for its one feature, inside an API service, while a shared cloud lib and a domain lib already owned those concepts. Clean tests and a live proof hid it, and the first pass missed it.
- **Vendored provenance**: before asking "is this landing upstream?" or citing upstream-diff noise for a change to a vendored lib, check that lib against the repo's list of upstream-owned libs (usually a CI check that flags upstream-owned changes). Only a listed lib has an upstream; any other is ours and gets no upstream question. Replay: two reviews asked about upstream for a vendored lib that had none; both had to be edited and Ilai retracted in the author's DM ("it's ours, my bad").
- **Liveness**: a schedule or sweep that logs nothing on an idle run can't be told apart from one that never runs. Ask for one log line per run with its counts and a monitor on its absence.

## Severity

- **Must-fix**: wrong data, lost writes, an ask not met, a tenant leak.
- **Question**: a design choice Ilai wants the author to justify or change.
- **Follow-up**: right for now, needs a ticket before GA.
- **Nit**: small, real, cheap.
