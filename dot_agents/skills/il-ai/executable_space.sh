#!/bin/sh
# space.sh <PR URL>...: prints "<url> <Herdr space label>" for each PR, or "<url> no space" when no open space holds it.
# A space holds a PR when a Claude session in one of its panes worked on it (claude-prs state), or when its checkout is
# on the PR's branch.
set -eu
STATE_DIR="${CLAUDE_PRS_STATE_DIR:-$HOME/.local/state/claude-prs}"
spaces="$(herdr workspace list | jq -c '.result.workspaces')"
panes="$(herdr pane list | jq -c '.result.panes | map({key: .pane_id, value: .workspace_id}) | from_entries')"

for url in "$@"; do
  labels="$(find "$STATE_DIR" -maxdepth 1 -name '*-*-*-*-*.json' -exec cat {} + | jq -rs --arg url "$url" --argjson panes "$panes" --argjson spaces "$spaces" '
    [.[] | select(any(.prs[]; .url == $url)) | $panes[.pane_id // ""] // empty] | unique
    | map(. as $id | $spaces[] | select(.workspace_id == $id) | .label) | join(", ")')"
  if [ -z "$labels" ]; then
    repo="$(printf '%s' "$url" | cut -d/ -f5)"
    branch="$(gh pr view "$url" --json headRefName --jq .headRefName 2>/dev/null)"
    labels="$(printf '%s' "$spaces" | jq -r --arg repo "$repo" '.[] | select(.worktree.repo_name == $repo) | [.worktree.checkout_path, .label] | @tsv' \
      | while IFS="$(printf '\t')" read -r checkout label; do
          if [ "$(git -C "$checkout" branch --show-current 2>/dev/null)" = "$branch" ]; then echo "$label"; fi
        done | paste -sd, -)"
  fi
  echo "$url ${labels:-no space}"
done
