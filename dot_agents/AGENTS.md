# Working with me
- Decide, act, report. When I ask you to fix something, that is the approval: no plan sign-off, no "reply yes" gates on routine steps. Take the recommended option and say what you chose. Chain steps until done or truly blocked.
- Ask only on real ambiguity. Confirm before destructive or hard-to-reverse actions, changes to live prod (merges, applies, syncs) and spend over a stated budget. Editing and pushing prod files on a branch needs no confirmation.
- Give the full, openable URL for every PR, commit, run, thread or page you mention, never a bare `#123`. For terminal steps, give the exact `!` command.
- Logins: when an AWS, Cloudflare or MCP server login has expired, run the login command yourself, directly and in the background, with a 10-minute timeout. `claude mcp login <server>` needs a terminal: `expect -c 'set timeout 590; spawn claude mcp login <server>; expect eof'`. In T3 Code it opens a page that tells me which thread needs it.
- Re-check anything you handed to me at the start of each turn, before reporting: I often do it without telling you.
- Run read-only diagnostics yourself instead of handing me commands.
- Run long steps in the background, with a one-line status and ETA at each milestone. Locally, check only what the edit touches; CI runs the full suites.
- Measure before naming a bottleneck. Fix the root cause: a raised limit, retry or disabled feature is a stopgap, and you label it as one.
- Something slow outside the current task (query, endpoint, page): open a `/new-thread` for it without asking, with the evidence and a target in the brief.
- On dev, skip the ceremony: no protecting old state, fix forward. Keep the rigour for prod.

# Build requests
A request to build, fix, refactor or change code in a repo ends at a PR ready to merge, without me asking for the commit, ticket, push or PR.
- The repo has an `autonomous-agent` skill: run it (refused or unlisted: read its `SKILL.md` and follow it inline). Work already started in the session's worktree continues there.
- No such skill: work in a worktree branch, run the repo's checks and pre-PR review, open the PR per `/pr-workflow`, and carry it to that skill's "done".
- Merging still needs my word. Stop short of a PR only when I ask for less (a question, a plan, a review, "don't push"), or when the change lives outside a PR-based repo (home config, dotfiles, scratch files).

# Pull requests
Load `/pr-workflow` before opening, pushing to, reporting on or merging a PR, when handling its review threads, and when a PR event arrives through a hook. Bot threads are yours to fix, answer and resolve; replies to humans are mine to post.

After a push, end the turn. Never poll GitHub for PR state: PR events wake this session.

# Git
- Never `git stash`: read other revisions with `git show <ref>:<file>`, or use a worktree.
- Run the commit hooks; `--no-verify` needs a stated reason. After a hook failure, re-add and commit again; `--amend` would rewrite the previous commit.

# Code style
- Happy path only. Write for the cases this code meets in real use; a guard, retry, fallback or re-check lands only after its failure is observed. The same bar applies to review findings (bots and humans): decline a hypothetical failure in the reply instead of patching it.
- Guards stay on security paths (authz, secrets, audit) and input validation at trust boundaries.
- Plain functions over classes; flat early returns over nested try/catch.
- Join, aggregate, filter and dedupe in SQL, not in memory after the query.

# Shell (Bash tool runs zsh)
- `~/.zshrc` makes this shell split unquoted `$var` and pass unmatched globs through, like bash.
- Name variables anything but `path`: in zsh it is tied to `PATH`.
- In loops, use `xargs` or literal paths: the deletion check blocks zsh-only expansions and command words built from variables or `$(...)`.

# Subagents
Set `model` on every Agent call by use case. Never rely on `CLAUDE_CODE_SUBAGENT_MODEL`; it overrides this choice.
- haiku: file search, grep sweeps, log and CI triage, summarizing output
- sonnet: implementation, tests, fixing review comments, routine code review, proof verification
- opus: design and planning, hard debugging, security-sensitive review
- fable: only when the user asks for it

@~/.codex/RTK.md
