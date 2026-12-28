---
name: perf-investigation
description: Ilai's rules for performance work. Load when a query, endpoint, page or pipeline step is slow, times out or runs out of memory, when changing or reviewing a performance PR, or when cutting CI or test time.
---

# perf-investigation

Read `.local/local.md` when it exists: this machine's org-specific targets, tools and past cases.

**Measure** first and last: a number names the bottleneck, and the same number proves the fix.

## It got worse: diff the data first

For a new timeout or out-of-memory failure:

1. Compare input row counts, per source or label, between the last good run and the first bad one. Every failure hitting exactly the cap points to a step change in the data.
2. Follow the table that grew upstream and `git log` the code that **produces** it, not only the failing query.
3. Consider more memory, replicas or time only once 1 and 2 come back empty.

## Fix the cause

Restructure the work so it reads and computes less. A session toggle, raised limit, retry or disabled feature is a stopgap: label it as one, beside the real fix.

**Cold is the real latency.** Users hit cold caches, so targets hold cold. Benchmark cold and warm, and fix a slow cold read by reading fewer bytes. Cache warming is not a fix.

## Performance PRs

- Prove the result is unchanged, then benchmark the emitted query on production-scale data against the old path. Repeat after every query change.
- Review bots often ask for extra guards, filters or reordering in the query. Apply only comments that show wrong rows; answer the rest "No change: perf-sensitive query shape; not a correctness bug".

## CI and tests

- **CI changes are cost-neutral.** Report normalized minutes (minutes × vCPU ÷ 2) beside wall time. If cost rises, ask with the dollar difference. Prefer parallelism on the same runner over bigger runners or more shards.
- **Trimming tests cuts load, not count.** Rank files by duration from a full CI log and attack the most expensive first. Keep input/output tests by default; a deeper test stays with one line on what input/output can't catch. Report seconds before and after.
