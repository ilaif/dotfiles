---
name: new-thread
description: Open a new space for a task and fire-and-forget a coding agent in it, on its own git worktree - a T3 Code thread when run from T3 Code, a Herdr workspace when run from Herdr (local, or remote with `@<machine>`, "in workspace X"). Use when the user asks to start work in a new space, thread, worktree, or parallel session, and before creating, moving or adopting a worktree by hand.
---

# new-thread

The argument is the task. Parse and slugify in your head, then make **one** tool call: the script (two when a model is named, see below). The script detects the app (T3 Code or Herdr), checks every prerequisite and opens the space there. Your part is the parsing, the slug, the model match and the report.

## 1. Parse

A leading `@<where>`, or naming a remote workspace in words ("in workspace abc-123", "on abc-123"), picks that remote machine; otherwise the space is local. Then an agent name followed by `:` is an override (`claude`, `codex`, `pi`, `opencode`, `omp`); anything else is all task. Default agent: `claude`.

A model named before the task, such as "opus model:" or "with the fast sonnet", goes to `--model`, not the task. First list what the agent accepts:

```bash
/opt/homebrew/bin/node ~/.claude/skills/new-thread/new-thread.ts --list-models --agent <agent> [--machine <where>]
```

It prints one `<id>\t<label>` line per model. Pick the line that best matches what the user said and pass its exact `<id>` to `--model`. Several plausible matches: list them and ask. None: relay the list and stop. No model named: skip the listing and omit the flag; a space with the same agent as this session then inherits its model.

`codex: fix the flaky auth test` → local, agent `codex`, task `fix the flaky auth test`.
`opus model: fix the flaky auth test` → local, agent `claude`, `--list-models`, then model `opus`, task `fix the flaky auth test`.
`@abc-123 claude: fix the flaky auth test` or `open a new space in workspace abc-123 to fix the flaky auth test` → remote machine `abc-123`.

## 2. Slugify

Slugify the task into a branch name, leading with the ticket ID if the task names one (`abc-123-<rest>`).

## 3. Run the script

```bash
/opt/homebrew/bin/node ~/.claude/skills/new-thread/new-thread.ts --slug <slug> --agent <agent> --task "<task>" [--model <id>] [--machine <where>] [--remote-control]
```

Add `--remote-control` (Herdr, claude only) when the user wants to follow the space from another device. A T3 Code thread already opens there through its link.

Pass `<where>` as the user wrote it; the script matches it against each saved Herdr machine's label, the label after `/`, or the SSH target's last dot-separated part.

**Preflight.** Before touching anything, the script checks every prerequisite and on failure exits 1 with a `new-thread preflight failed:` list — every problem at once, each with its fix. Fix what you can and rerun once:

- No machine match: follow `~/.claude/CLAUDE.local.md` to save the machine, then rerun. No instructions there: relay and stop.
- Several matches: list them, ask which, rerun with the full label.
- The repo is not a T3 Code project: run the `t3 project add` line, then rerun.
- Anything that needs the user (not inside T3 Code or Herdr, an agent disabled in T3 Code, `herdr machine reconnect`): relay the line and stop.

**Run.** It fetches and bases on the default branch; a taken branch name gets `-2`, `-3`, …. Local runs use the repo of the current directory. The branch stays local — the spawned agent owns pushing. Dependencies aren't installed; the spawned agent installs them if its task needs them.

- **T3 Code:** starts a thread and returns its link at once. T3 Code then clones the worktree from its cached checkout (Settings > Labs > Fast worktree checkout) into `~/.t3/worktrees` and the script runs the repo's worktree setup there in the background, without dependencies, logging to the printed path.
- **Herdr:** creates the worktree as a sibling of the repo (`~/git/<slug>`), launches the agent in the root pane, and runs the repo's worktree setup in a bottom pane. Remote runs use the machine's main checkout.

### Another machine, from T3 Code

The script is local-only there. Call `t3_environment_links`. Machine linked: call `t3_thread_launch` with its `environmentId`, the repo's `projectId` there, the task as `message`, and `workspaceStrategy` `{type: "worktree", baseRef: "origin/<default branch>", startFromOrigin: true, branch: <slug>}`. Not linked: say so and stop.

## 4. Report

Relay the script's one-line output: the thread link (T3 Code) or workspace label, ID and worktree path (Herdr), branch, and agent with its model. Then **fire and forget**: treat the spawned agent as out of scope for the rest of the session. Inspect it only if the user asks.

## Worktree rules

For any worktree, whether or not the script made it:

- **Look first.** Check `git worktree list`, and `t3 thread list` or `herdr workspace list`, for a space already on the task, and hand off to it. Confirm a path is free before creating or moving a worktree onto it.
- **Location:** for one you make by hand, `~/git/<dir>`, a sibling of the repo. A nested one shows up as untracked files in the parent; fix it with `git worktree move <old> <new>`, which keeps the branch and untracked files.
- **By hand:** `git worktree add -b <branch> ~/git/<dir> origin/<default branch>`.
- **Adopt an existing worktree:** in T3 Code, `t3_thread_launch` with `workspaceStrategy` `{type: "existing_worktree", worktreePath: <worktree>}`. In Herdr, `herdr workspace create --cwd <worktree> --label <label> --no-focus`. `herdr worktree open` would bind it under the parent repo's space instead. Park or hide a space with `/hide`.
- **Integrate in place:** merge main or a stacked branch in the session's own worktree. Wait for an agent still writing there. If a side worktree is unavoidable, say up front where the work happens.
