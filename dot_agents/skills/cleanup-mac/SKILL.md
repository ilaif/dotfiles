---
name: cleanup-mac
description: Free macOS disk space — disk full, low space, or a GB target. Clears caches without asking; proposes Docker images, old versions, local clusters, unused apps and orphan volumes for approval.
argument-hint: "[target GB] [--dry-run]"
compatibility: macOS (APFS). dust, docker/OrbStack, mise, pnpm optional. sudo steps go to the user.
---

# Cleanup Mac

Measure → clear caches → propose → apply what was approved. `--dry-run` deletes nothing: it runs steps 1 and 3, with the caches listed in the proposal.

Two words carry the whole skill:
- **Real** space is a `df -k` diff around a delete. A `du` total is only **claimed**. Label every GB figure as one or the other.
- A **cache** is data its tool rebuilds or downloads again by itself. A folder's name doesn't prove it.

## Rules for every delete

- Look inside anything you don't recognise. Local databases, unpushed commits and patches turn up in cache and temp folders; those go to the proposal by name.
- Keep what a running process has open (`lsof`), and the caches of the app that hosts this session.
- Quit an app before touching its data (`osascript -e 'tell application "X" to quit'`), and reopen it after. If it refuses to quit, skip it.
- Put globs in a bash script: zsh aborts the whole command on one unmatched glob.
- Diff `df -k` around each tier. OrbStack hands space back late, so read it again at the end.

## 1. Measure

```bash
df -h /System/Volumes/Data
diskutil apfs list | grep -E 'Name:|Capacity Consumed|Role' | paste - - -
dust -d 1 -n 15 -x ~ ; dust -d 1 -n 10 ~/Library ~/Library/Application\ Support ~/Library/Group\ Containers
docker system df
dust -d 1 -n 15 -x /private/tmp
```

`dust ~` misses separate APFS volumes (an orphan `Nix Store`, the `VM` swap volume) and can miss OrbStack's disk, `~/Library/Group Containers/HUAQ24HBR6.dev.orbstack`.

`~/git` is mostly **phantom**: pnpm hardlinks and APFS clones count in full in every worktree. 176GB claimed freed ~9GB real when 8 worktrees went, and one worktree's `node_modules` freed 0GB. For any other large folder you suspect, delete one disposable sample and diff.

**Done:** every candidate over 1GB has a real or claimed figure, and phantom ones are labelled.

## 2. Clear caches

Running this skill is the approval for this tier (approval: none). Clear all of it:
- `~/Library/Caches/*`, `~/.cache/*`, `~/.npm/_cacache`
- `go clean -modcache`, `pnpm store prune`, `mise cache clear`, `docker builder prune -af`
- Every pnpm store other than the one `pnpm store path` prints (e.g. `~/Library/pnpm/store`), once no `node_modules` symlink points into it. Judge by symlinks: `.modules.yaml` and the store's `projects/` name it long after the last use.
- Claude `vm_bundles`, and each Electron or Chromium app's `Cache`, `Code Cache`, `GPUCache`, `Service Worker/{CacheStorage,ScriptCache}`
- Zoom: only `AutoUpdater`, `data/ZoomAppCache` and `Logs/zoom.us` under `Application Support/zoom.us`; the rest is the chat database.
- Forge's throwaway Postgres: with no client on the port in `~/.cache/forge/test-postgres/state.json`, run `pg/bin/pg_ctl stop -D data` there, then delete the folder. Also `~/.forge-postgres-smoke-*` that no process uses. The next Forge test run makes new ones.

Keep `~/.cache/pre-commit/patch*` and `~/.cache/prek/patches`: they can be the only copy of unstaged work after a hook crash.

**Done:** every item above is cleared, or listed as kept with its reason.

## 3. Propose

Rank by yield on this machine. The yields below come from one 460GB dev Mac; use them for ordering only.

| Tier | What | Yield | Approval |
| --- | --- | --- | --- |
| Docker | `docker image prune -af`, `docker exec <k3d-server-container> crictl rmi --prune`. Name images that exist only locally | ~30GB | user's go |
| Old versions | `mise prune -y`; `~/.codex/packages/*/releases/*` except the one `current` links to; `~/Library/Application Support/JetBrains/<IDE><old-version>` | ~8GB | user's go |
| Temp files | entries in `/private/tmp` that you own, where the entry and everything in it is over 24 hours old. Leave sockets, unreadable trees and this session's scratchpad | ~4GB | user's go |
| Local cluster reset | the repo's own teardown for its k3d/kind dev cluster (fallback `k3d cluster delete`), then `docker system prune -af --volumes` | ~21GB | explicit: wipes local databases and seed data; the repo's bring-up rebuilds it |
| Orphan volumes | `sudo diskutil apfs deleteVolume <disk>`, once `/etc/fstab`, `/etc/synthetic.conf`, LaunchDaemons and `_nixbld` users show no reference | ~14GB | explicit |
| Unused apps | `/Applications/<app>.app` plus `~/.<app>`, `Application Support`, `Preferences`, `Saved Application State` | ~13GB | explicit, multi-select per group (`kMDItemLastUsedDate` is mostly null) |
| Leftover app data | folders in `~/Library/Application Support` whose app is gone from `/Applications` and `~/Applications` and isn't running. Open each database and say what it holds: chat history is common | ~2GB | explicit, per app |
| User files | `~/Movies`, `~/Downloads` | varies | explicit, per folder |
| Worktrees | `/cleanup-worktrees` | small (phantom) | its own gate |
| Reboot | frees the `VM` swap volume | ~15GB | the user's choice |

**Gate:** one go covers every "user's go" tier. An "explicit" tier needs its exact items named in the user's approval.

Offer these for the user to shrink inside the app: Arc and Chrome history and site data (browser settings), Notion offline data (sign out and back in).

**Done:** every candidate from step 1 is cleared, in a tier, or listed as kept.

## 4. Apply

Recheck each approved item right before deleting it, and skip what changed since the proposal.

Hand these to the user, as one combined `!` command or a Finder step:
- **sudo**: this shell has no TTY to type a password.
- **App Store apps** (iMovie, GarageBand, iWork) refuse `rm`. Use Finder: ⌘⇧A, select, ⌘⌫.

**Done:** report free space before → after, real GB per tier, what was kept and why, apps still closed, and the remaining options by yield.
