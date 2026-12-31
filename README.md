# Dotfiles

## Agent skills

Chezmoi deploys `dot_agents/skills/` to `~/.agents/skills/`. The source file `dot_claude/symlink_skills` creates `~/.claude/skills → ../.agents/skills`. These directories are non-exact, so other installed skills are preserved.

Check the configured source before syncing:

```sh
chezmoi source-path
chezmoi diff
```

To preview this checkout explicitly without changing the configured source:

```sh
chezmoi --source "$PWD" diff
```

Review differences before applying them. Own skills live in `dot_agents/skills/`. Third-party skills are listed in `run_after-3-sync-skills`, which installs missing ones and updates all of them via `npx skills` (lock file: `~/.agents/.skill-lock.json`) on every apply. Add a third-party skill by appending `"<owner/repo> <skill>"` to that list, not by copying it into the source directory.

## Claude Code settings

`~/.claude/settings.json` is partly owned by Claude Code and other tools (hooks, `autoMode`, plugin toggles). `dot_claude/modify_private_settings.json.tmpl` deep-merges the tracked keys in `claude-settings.json` over the live file, so tracked keys win and untracked keys are kept. Edit `claude-settings.json` to change a synced setting; keep work-specific keys (`autoMode` environment notes) out of this public repo.

`/cleanup-worktrees [root-directory] [--dry-run]` audits Git worktrees (default `~/git`), checks Herdr activity inside Herdr, and asks before removing folders or pruning registrations. Branches and unfinished work are preserved.

## Getting started

1. First things first, setup various mac settings: `make mac-setup`
2. Bootstrap chezmoi to install all dotfiles and dev packages: `make bootstrap-chezmoi`

Podium workspaces: `./install.sh` installs chezmoi and applies this checkout with `machine=podium`. Templates, `.chezmoiignore` and the run scripts branch on chezmoi's `machine` data (`mac` or `podium`, chosen once at `chezmoi init`), not on the OS, so Mac-only parts (brew, launchd, the notifier) skip on Podium.

## To pull the latest changes and apply them

```sh
chezmoi update
```

## Daily commands - for using chezmoi

```sh
chezmoi add $FILE           # adds $FILE from your home directory to the source directory.
chezmoi edit $FILE          # opens your editor with the file in the source directory that corresponds to $FILE.
chezmoi status              # gives a quick summary of what files would change if you ran chezmoi apply.
chezmoi diff                # shows the changes that chezmoi apply would make to your home directory.
chezmoi apply               # updates your dotfiles from the source directory.
chezmoi edit --apply $FILE  # is like chezmoi edit $FILE but also runs chezmoi apply $FILE afterwards.
chezmoi cd                  # opens a subshell in the source directory.
```

## Homebrew packages

`Brewfile` is the package baseline, copied from the current `~/Brewfile`. Devbox global package management is retired; existing local Devbox installations are not removed.

Edit `Brewfile` to review package changes. The install hook runs `brew bundle --force --file="$HOME/Brewfile"`; because it is a non-template `run_onchange` hook, changing only `Brewfile` does not retrigger it after its first run. Run the bundle command explicitly when you intend to install changed packages.

## Local-only settings

Git name and email remain chezmoi's `gitUser` and `gitEmail` data, not fixed personal details. The Git credential helper resolves `gh` from `PATH` and retrieves credentials at runtime.

Machine-specific aliases and functions (for example the database secret helpers) live in `$HOME/.custom_aliases`. It is optional, sourced from `.aliases` when present, and never tracked here: it belongs to the private layer.

## Private layer

Work-related files live in a separate private chezmoi repo with its own config, `~/.config/chezmoi-act/chezmoi.yaml`. On a Mac that has that config, `chezmoi apply` applies this repo and then the private one (`run_after-9-private-layer`). Each file belongs to one repo only.

## Review before applying

This consolidation changes source files only. A future broad apply or bootstrap is not a preferences-only operation: existing hooks install/update Homebrew packages, authenticate/install GitHub extensions, install global pnpm packages, and create/touch `$HOME/.secrets/env`. Bootstrap uses `init --apply`; `make mac-setup` changes system settings. None of these operations is needed for source review.

The refresh hook creates `$HOME/.secrets/env`, the file the shell sources. The current home `docker-prune` alias is preserved, including forced removal of all Docker images. Review it before using it.

The Homebrew baseline is intentionally not expanded to cover every current shell/editor dependency (for example, Delta, mise, aws-sso, bun, and Claude Code). Review installed-tool availability on other machines.
