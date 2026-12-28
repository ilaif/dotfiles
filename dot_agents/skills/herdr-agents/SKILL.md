---
name: herdr-agents
description: Ilai's rules for leading worker agents in Herdr panes. Load before starting, briefing or messaging an agent in another pane, starting a Codex peer, or committing in a worktree that agents share.
---

# herdr-agents

`/herdr` holds the CLI commands; this holds how a lead and its workers behave. Read `.local/local.md` when it exists: this machine's models.

## Workers

- Launch workers as Claude Code panes unless Ilai names another agent.
- Give each a `BRIEF.md`: role, rules, the files it owns, and one writer per worktree. Put the reporting rules below in it from the start.
- Tell workers to decide for themselves: no plan mode, no questions to the user.
- Send tasks with `herdr agent prompt`. Watch for idle workers waiting on each other; the lead pushes the next handoff.

## Reporting

Ilai types in the lead's pane, and a prompt sent there overwrites his text. So workers write to files, and only the lead prompts panes:

- `~/.claude/handoffs/INBOX.md`: one appended line when something needs the lead, `<agent> | blocked|decision|done | <sentence> | <ref>`.
- `REPORTS.md`: progress.

The lead watches the inbox with a Monitor on `tail -F`, re-arms it when it expires, and answers by prompting the worker's pane.

## Committing in a shared worktree

pre-commit stashes unstaged edits and restores them afterwards, which wipes what other agents write meanwhile. So commit from a sibling worktree on the PR branch:

1. Keep the agents on a scratch branch in the shared worktree.
2. For each finished area, pipe `git diff --binary -- <paths>` into `git apply` in the sibling.
3. Commit there, with the hooks running.
