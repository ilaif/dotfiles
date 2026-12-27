---
name: close-space
description: Close a Herdr workspace created by new-space (local or on a remote Herdr machine) — stop its processes, remove its git worktree, the other worktrees its sessions created, and their local branches, and close the workspace. Use when the user asks to close, finish, or clean up a space or worktree.
---

# close-space

The argument names one or more spaces: a workspace label, workspace ID, branch slug, or worktree path. No argument means the current workspace. A leading `@<where>` names a remote Herdr machine. Make **one** tool call — the script; don't check `HERDR_ENV`, list workspaces, or run git first.

```bash
/opt/homebrew/bin/node ~/.claude/skills/close-space/close-space.ts [--machine <where>] [<space> ...]
```

The script checks everything before touching anything, then per space, for its own worktree and every worktree its Claude sessions created: stops processes whose command line references the worktree (skipping your own process ancestry), removes the worktree (pruning if git already forgot it), and deletes the local branch. Then it closes the workspace. A created worktree that is open as its own workspace (new-space) stays, reported as `left open`. The list of created worktrees comes from the claude-prs Herdr plugin (`~/.local/state/claude-prs/worktrees.jsonl`). Remote branches and PRs are left alone. Never hand the removal to a repo's own worktree wrapper (e.g. `dx wt rm`): its orphan sweep can kill its own parent.

## Exit codes

- **1 — `close-space preflight failed:`** every problem at once, each with its fix. No match / several matches: show the candidates and ask. Machine not saved or unreachable: follow the line (see new-space), or relay it and stop.
- **2 — `close-space needs confirmation:`** a dirty tree (changes to `*.lock` files or under `.mise/` alone don't count; they are discarded), unpushed commits, a working agent, or a main checkout (the checkout stays; the workspace closes and the worktrees created from it go). Show the listed details in a few lines and ask. On yes, rerun with `--force` for just the confirmed spaces (`--force` also forces `git worktree remove`).
- **0** — a `closed …` line per space, with a line per worktree removed or space left open; relay them.

## After it succeeds

- `CLOSE LAST (ends this session): herdr workspace close <id>` — the target is the workspace you are running in. Send your report first, then make that command your last call.
- `LAST SPACE on <machine>` — ask what to do with the remote workspace: keep it (the default), stop it, or delete it. Delete only on an explicit answer.

`--dry-run` shows what would close without changing anything.
