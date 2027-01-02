---
name: close-thread
description: Close a space opened by new-thread - a T3 Code thread (settled) or a Herdr workspace (closed; local or on a remote Herdr machine). Stops its processes and removes its git worktree, the other worktrees its sessions created, and their local branches. Use when the user asks to close, finish, or clean up a space, thread or worktree.
---

# close-thread

The argument names one or more spaces. T3 Code: a thread title, link, ID, branch, or worktree path. Herdr: a workspace label, ID, branch slug, or worktree path; a leading `@<where>` names a remote Herdr machine. No argument means the current space. Make **one** tool call; the script detects the app and does every check.

```bash
/opt/homebrew/bin/node ~/.claude/skills/close-thread/close-thread.ts [--machine <where>] [<space> ...]
```

The script checks everything before touching anything, then per space, for its own worktree and every worktree its Claude sessions created: stops processes whose command line references the worktree (skipping your own process ancestry), removes the worktree, and deletes the local branch. It closes the Herdr workspace or settles the T3 Code thread (a new message reopens it). A worktree another open space uses stays, reported as `left open`. Remote branches and PRs are left alone. Never hand the removal to a repo's own worktree wrapper (e.g. `dx wt rm`): its orphan sweep can kill its own parent.

The created worktrees come from the claude-prs hook (`~/.local/state/claude-prs/worktrees.jsonl`). It records T3 Code threads since 2027-01-02, and only for Claude sessions; for an older or Codex thread, name leftovers you know of and offer `/cleanup-worktrees`.

## Exit codes

- **1 — `close-thread preflight failed:`** every problem at once, each with its fix. No match / several matches: pick the one the user's words clearly mean and rerun with its ID; otherwise show the closest candidates and ask. A running T3 Code thread: the user stops it in the app. Machine not saved or unreachable: follow the line (see new-thread), or relay it and stop.
- **2 — `close-thread needs confirmation:`** a dirty tree (changes to `*.lock` files or under `.mise/` alone don't count; they are discarded), unpushed commits, a working agent, or, in Herdr, a main checkout (the checkout stays; the workspace closes and the worktrees created from it go). Show the listed details in a few lines and ask. On yes, rerun with `--force` for just the confirmed spaces (`--force` also forces `git worktree remove`).
- **0** — a `closed …` line per space, with a line per worktree removed or space left open; relay them.

## After it succeeds

- `CLOSE LAST (ends this session): …` — the target is the space you are running in. Send your report first, then make that your last call: the printed `herdr` command, or the `t3_thread_organize` tool.
- `LAST SPACE on <machine>` — ask what to do with the remote workspace: keep it (the default), stop it, or delete it. Delete only on an explicit answer.

`--dry-run` shows what would close without changing anything.
