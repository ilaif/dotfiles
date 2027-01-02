---
name: ilai-review
description: Review a PR, stack or packet the way Ilai does — requirement first, then whether it is the right solution, then correctness and data model, review artifact, GitHub review, author DM, then mandatory evidence-backed learning.
disable-model-invocation: true
argument-hint: <PR number or URL>
---

# ilai-review

Review a PR the way Ilai does: what was **asked**, whether this is the **right solution** for it, how well the PR **delivers** it, then the gaps, through the **lenses** below. Ilai reads a Claude artifact and comments on it; the result becomes a GitHub review and a DM, all in his voice.

Every finding is **real**: a concrete scenario on this code's actual use, verified against source at the PR head. A failure you can only imagine stays out.

- **Branches:** a stack (Ilai says "the stack", or the PR body lists layers) follows [references/stack.md](references/stack.md) for steps 1–8; a packet (several PRs together, or an author's overview page listing them) adds [references/packet.md](references/packet.md).
- **Voice:** everything under Ilai's name (artifact prose, inline comments, review body, DM) is written with `/writing-like-ilai`, loaded before step 5.
- **Local lenses:** read `.local/local.md` when it exists: this machine's org-specific paths, lists and replays. It stays out of the public dotfiles.

## Steps

### 0. Check the model

On a model other than Opus or Astra, ask Ilai (AskUserQuestion) before any other tool call: "continue on <model>" or "stop, I'll switch with `/model`". Stop on anything but an explicit continue.

### 1. Snapshot

```bash
gh pr view <N> --json title,body,headRefName,headRefOid,files,additions,deletions,reviewDecision,mergeStateStatus,reviewRequests
```

List **unresolved** threads only (GraphQL `reviewThreads`, `isResolved == false`). A bot thread (Codex, CodeRabbit, Baz) is a prior finding: a matching finding of yours is "+1 to the thread". Note which SHA CodeRabbit reviewed, and the CI state.

Done when you know the head SHA, linked tickets, changed areas, open threads and CI.

### 2. Check out the head

```bash
git fetch -q origin pull/<N>/head:pr-<N> && git worktree add -q ../<repo>-pr<N> pr-<N>   # else fetch <headRefName>:pr-<N>
```

When the fetch fails (proxy or auth: "Proxy CONNECT aborted"), read files at the head with `gh pr diff <N>` and `gh api "repos/<o>/<r>/contents/<path>?ref=<headRefOid>" --jq .content | base64 -d` (quote the URL: zsh globs the `?`), and render Helm charts from the chart's release `.tgz` with those files.

Done when the worktree's HEAD equals `headRefOid`, or every file you read came from `headRefOid`.

### 3. The requirement

Fetch every linked ticket (Linear `get_issue`) and its design reference: the ticket records decisions Ilai already made (where config lives, push vs pull, flags). Write the **asks** as a table (id, meaning, what delivers it), and name the gating, deploy order and the PR's own known gaps.

Read your earlier reviews on the ticket's other PRs (`gh api --paginate repos/<o>/<r>/pulls/<M>/reviews` and `/comments`, by `ilaif`; for a re-split stack, also the earlier review artifact's `checks`). Each must-fix the author fixed is a **recorded decision**: check it still holds at this head, on every path that now needs it (`git log -S '<symbol>'` finds a commit that undid it). Replays: a cherry-pick silently removed an earlier fix; a fix made on one execution path was missing on a new one.

Done when every ask maps to the change or is marked missing, and every recorded decision holds or is a finding. A question that reopens a recorded decision goes to Ilai, flagged, not into the review.

### 4. The solution

**The approach first.** Correct code can still be the wrong solution, so judge the approach before the lines:

1. **Problem:** name the root cause or need behind the asks, from the ticket and the evidence, in one sentence. Does the PR solve that, or a symptom of it?
2. **Alternatives:** name the 1–2 strongest other ways, always including the simplest one: change config, extend what exists, delete code, do nothing. Search the codebase for an existing owner or framework before calling something new needed.
3. **Compare** them on what decides here: fewer moving parts, the module that owns the concept, cost at the largest tenant, how it fails, how hard it is to undo, and what the next similar need would have to add.
4. **Verdict**, with its reason: **right solution**, **right for now** (a stopgap; name the lasting fix and its ticket), or **better way** (name it, and what it saves).

A **better way** is a finding only when it is concrete: what to build instead, where it lives in this codebase, and what the current approach costs on real use. Taste stays out. An approach Ilai already chose is a recorded decision (step 3).

Then the lines. Read the core yourself: schema and migrations, write path, read path, shared code that runs for every tenant. Map the **data model** first: every table read or written, by layer (domain, per-channel state, routing, delivery), with its writer, and where the code **hooks in** (which workflow, service or capability calls it; existing framework or side path). Before trusting a "new rows" selection, read how those rows are written.

Delegate the rest to `sonnet` subagents with a narrow brief (diff command, focus files, recorded decisions, "real correctness bugs only, at most 8, file:line + scenario + fix", team rules). **Verify** each finding against source and the PR's own proof: keep, downgrade (name the path that reaches it), or drop.

A suspicion from reading two paths gets a throwaway **probe** test in the worktree, deleted after; a probe that can't reach the path drops the finding. Red CI gets reproduced locally with workspace deps built before it is called a code bug. A style nit first checks the formatter covers that path.

Done when the approach has a verdict against a named alternative, and every changed area was read by you or a verified subagent, with every lens applied.

### 5. The review artifact

Publish a Claude artifact; read any subagent-written HTML before publishing.

- **Labelled a review:** title and `<h1>` read `Review: <PR or ticket> <topic>`; the verdict sits on its own line below. A page headed by the change reads as the author's plan.
- **Links everywhere:** a 5-row **TL;DR** (change, verdict, must-fix, questions, next), each row linking its section; every hero number an `<a>` to the section, card or action row that shows it, with a hover state and `→`; every ticket and PR linked; every code mention a permalink at the head of the layer that introduced it.
- **Two parts**, each opened by a full-width divider, with a left TOC on wide screens that highlights the section in view:
  1. **What the PRs do** (no verdicts): the change in plain words; a PR table (what, size, deploy step, runs after merge?); **see it working** (author screenshots captioned, plus a proof table: scenario → observed); a diagram; **where it hooks in** (table per layer, a card per hook).
  2. **The review:** verdict → approach (problem, alternatives, why this one) → ticket fit (asks and recorded decisions vs delivery) → interface changes → **findings** (severity-labelled cards, each linking `file:line`) → checked and fine → **proposed model** (only for a design-changing must-fix: today vs proposed, a diagram, tables) → reviewer questions → **action items**.
- **Action items:** every finding and to-do is a checkbox row, mirrored on its card; a box checks only once its resolution (commit, PR or answer) is filled. Checks live in the artifact's database, a hero banner counts must-fixes and turns green "Good to go", and a mini bar ends the TOC. Build it from [references/action-items.md](references/action-items.md).
- **Screenshots:** 2–3 that illustrate a section. PR body images need signed URLs, downloaded within minutes:
  ```bash
  gh api repos/<o>/<r>/pulls/<N> -H "Accept: application/vnd.github.full+json" --jq .body_html \
    | grep -oE 'https://private-user-images\.githubusercontent\.com/[^"]+' | sed 's/&amp;/\&/g'
  ```
  Convert to JPEG (`sips -Z 1100`) and inline as data URIs. With none in the PR, copy them server side from the author's overview artifact.

A new artifact is private: ask Ilai to share it with the author as Contributor before the DM.

Done when the page is published and declares `db`, `db_list` on `checks` answers, and every finding has a source link and a checkbox.

### 6. Reviewer comments

When Ilai comments on the artifact: read every thread, research each in the code (call sites, tables, the PR's real numbers), and answer as a **Q-card** under "Reviewer questions" with a new `ITEMS` row where it implies work; threads not sent to Claude get no reply. A GitHub `…/changes#diff-<hash>R<line>` link names its file by `sha256(path)`.

Done when every open thread has a Q-card.

### 7. The GitHub review

Map each item to an **added line** in that PR's diff at its head (RIGHT side; check the `@@ +start,count` hunks); anything else goes in the body, which also links the artifact. You can't reply into another's thread: a "+1 to <name>" goes in your own comment. Re-read `headRefOid` right before posting; when it moved, read the new commits, remap lines and set `commit_id`. Replay: a PR moved 3 commits mid-review and a nit sat on an unchanged line; two posts got 422.

Before posting, list Ilai's reviews (`…/reviews`, `user.login == "ilaif"`). GitHub allows one PENDING review per user, so a new review can't be created while one exists. Show Ilai his pending comments, and fold them into the new review (or submit the pending one) only on his word. Done when no PENDING review of his remains unaccounted for. Replay: a pending comment from an earlier pass blocked a new review.

Each inline comment holds one point and its scenario. The body opens with the blocker: "blocks merge", or, when the whole effect sits behind an off-by-default flag, "must-fix before the flag turns on". Event:

| Situation | Event |
|---|---|
| first pass, Ilai said nothing about approval | `COMMENT` (never `REQUEST_CHANGES`) |
| re-review, PR has no open must-fix | `APPROVE` |
| Ilai says approve, comments already posted | a second `APPROVE` with a one-line body |
| Ilai says approve with comments, nothing posted | one `APPROVE` carrying the comments |

Submit in one call with `event` set (a pending review finished in the UI loses its body):

```bash
gh api -X POST repos/<o>/<r>/pulls/<N>/reviews --input review.json   # commit_id, body, event, comments[{path,line,side,body}]
```

Done when the inline count (`gh api --paginate …/reviews/<id>/comments`) matches what you mapped.

### 8. DM the author

Find their Slack id, read the last ~15 DMs for tone, then send one short burst: the review link and "review is in!" with the approval state, the blocker (or "no blockers"), the questions in one line, the artifact link (`#proposed` when there is one). Ilai's "dm" is the go-ahead; if the page is still private, remind him to share it.

Done when the DM is sent and its link reported.

### Re-review

Re-snapshot every PR and walk the chain for new layers above; fetch each moved head as `pr-<N>-v2`. A resolved thread or a bot's "addressed" reply is a claim: verify every action item at the new head yourself, re-running any probe that proved it, and write it into `checks` (`by: "agent:claude"`, the note names the fixing commit; a declined item says why). Hand the fix commits to one `sonnet` subagent for new bugs, and review a new layer as a first pass. Flag a body that still describes removed behaviour.

Done when every item is checked or open with a reason, each PR has a review at its head (step 7's table), and the DM names what is approved and what still blocks.

### 9. Learn (mandatory)

Before the final hand-back of every review, and after later feedback:

1. Compare your findings and approach with Ilai's corrections, artifact comments and tool failures: missed checks, false positives, friction. Silence is no feedback.
2. Turn each reusable lesson into **trigger → action → completion criterion**, backed by a comment, source link or observed failure. PR facts stay in the review; preferences only when Ilai states them; correctness lessons only when verified.
3. Update the owning step, lens or reference in place, merging overlaps and replacing contradictions; org-specific facts go to `.local/local.md`. This authorizes local edits to this skill only.
4. Replay each new rule against the case that taught it.
5. Report the changed path and a one-line lesson, or **"Learning check: no evidence-backed update."**

## Lenses

Apply every lens to every changed area.

- **Requirement fit:** each ask holds for every input class; a branch that drops rows the ask says must be visible is a must-fix.
- **Snapshot tables:** stored data never joins tables a batch pipeline rewrites each run; records key on natural ids or lineage roots, never a version or snapshot id.
- **Security:** think as the attacker. Name who could misuse this change and what they would reach: who can call it and as which identity, what a stolen key, hostile input or a prompt-injected agent gets, which secret or customer data passes through, and who would notice. Access is the least that works and has an end; a removed check, log or alert needs a stated reason. A finding shows the path from a real caller to the damage. Done when you can write one line: what gets safer, what gets more exposed, or "no change".
- **Tenant isolation:** every key, file, table, ledger and flush that mixes tenants carries the tenant in its identity; one tenant's failure leaves the others' work intact.
- **Replicas:** in-process state assumes one pod; say what cost and consistency look like with several.
- **Scale:** name what grows the work; joins, filters and pagination belong in SQL. A silent truncating cap needs a visible "partial results". A new whole-collection loop inside a per-item loop gets a number before a verdict: a synthetic test at 3 sizes on main and head, plus every `perf:` commit checked against the head. Superlinear growth on a globally-on path is a must-fix. Replay: a scan moved back into a per-item loop after a perf commit hoisted it, milliseconds → many seconds at real size, CI green. SQL too: before approving a new query, run it at 3 sizes and read each operator's output bytes, since an aggregate over a whole window partition (`array_agg(…) OVER (PARTITION BY …)`) repeats its full result on every row. Replay: a few thousand rows in one partition made gigabytes of output with memory flat; found only after approval.
- **Real input for perf fixes:** a perf fix proven on synthetic data only gets timed on the incident's stored input and one real data file, I/O split from CPU; an optimization that does nothing there becomes "drop it?". Replay: a rewrite that nearly halved the synthetic time never took its fast path on a real file; a simpler step alone was the fix.
- **Flags:** one feature flag, checked on server and client; two gates that can disagree is a question naming the failure.
- **Settings placement:** routing choices live where they can be edited later, not on a one-time install form.
- **UI at scale:** a growing list needs a table, filter or limit; a sample says so and links the full set.
- **Delivery model:** domain tables hold domain objects; each outbound channel keeps its own state and leaves a delivery row per send. A send recorded only as a workflow id or log is a must-fix.
- **Select by state, not time:** "still needs sending" is a ledger query, never "created since run start".
- **Coupling:** a new channel reads the domain through a domain read, not another channel's repo.
- **Purpose:** every new table, column and event type has a stated job, and shipped code has a caller.
- **Shared paths:** code that runs for every tenant keeps its behaviour; a refactor there is a pure move.
- **Layering:** grep the consumers of every new shared-lib export. Rules two apps share belong in the lib; one-consumer policy belongs in that app's `domain/`. A precedent doing otherwise is drift.
- **Exhaustive mappings:** a `Partial<Record<Enum, …>>` or `?? DEFAULT` over a domain enum: name the unmapped values and ask for a full `Record`.
- **Robust, in the right boundary** (must-fix when either fails): the logic holds for the next resource type or input form, not just today's one case (a one-off regex, special case or hard-coded list is the smell); and it lives in the module that owns the concept (grep for an existing owner to extend). A precedent on main is a follow-up, never a reason to accept. Replay: a feature-local regex parsed resource ids inside one service while a shared lib owned the concept; tests and a live proof hid it.
- **Vendored provenance:** ask about upstream only for a lib on the repo's upstream-owned list.
- **Liveness:** a schedule or sweep logs one line per run with its counts, with a monitor on its absence.

## Severity

- **Must-fix:** wrong data, lost writes, an ask not met, a tenant leak, a secret or access exposed to a real caller, or an approach that can't meet the asks or locks in a wrong model through a one-way change (schema, stored data, public contract).
- **Question:** a design choice to justify or change, including a better way that is still cheap to switch to later.
- **Follow-up:** right for now, needs a ticket before GA.
- **Nit:** small, real, cheap.
