#!/usr/bin/env bash
set -euo pipefail
herdr="${HERDR_BIN_PATH:-herdr}"
state_dir="${CLAUDE_PRS_STATE_DIR:-$HOME/.local/state/claude-prs}"
target="${PRS_TARGET_PANE:-}"

agents="$("$herdr" agent list | jq -c '[.result.agents[] | {key: .pane_id, value: .}] | from_entries')"
ws_names="$("$herdr" workspace list | jq -c '[.result.workspaces[] | {key: .workspace_id, value: (.label // .name)}] | from_entries')"

rows="$(jq -rs --argjson agents "$agents" --argjson ws "$ws_names" --arg t "$target" '
  map(select(.pane_id != null and $agents[.pane_id] != null))
  | group_by(.pane_id) | map(max_by(.updated_ms))
  | sort_by(if .pane_id == $t then 0 else 1 end, $ws[$agents[.pane_id].workspace_id])
  | .[] | . as $s
  | .prs[] | [.url, "\($ws[$agents[$s.pane_id].workspace_id] // $s.pane_id)\(if $s.pane_id == $t then " ←" else "" end)", "\(.repo)#\(.number)"] | @tsv
' "$state_dir"/*.json 2>/dev/null || true)"

if [[ -z "$rows" ]]; then
  echo "No PRs in live Claude sessions. Press any key."; read -rsn1; exit 0
fi

lines="$(jq -rn -L "$(dirname "$0")" --rawfile rows /dev/stdin --slurpfile snap "$state_dir/snapshot.json" 'include "review";
  $rows | split("\n")[] | select(. != "") | split("\t") as [$url, $space, $ref]
  | $snap[0][$url] | select(. != null)
  | (if .state == "DRAFT" then "98;114;164" else "80;250;123" end) as $rgb
  | "\($url)\t\($space)\t\u001b[38;2;\($rgb)m\($ref)\u001b[0m\t\(.ci | ci_badge)\t\(.review | review_badge)\t\(.title // "")"' <<<"$rows")"

picked="$(printf '%s\n' "$lines" \
  | fzf --ansi --delimiter '\t' --with-nth 2.. --tabstop 2 --reverse --no-sort \
        --header 'enter: open PR · esc: close' --prompt 'PRs › ' || true)"
[[ -n "$picked" ]] && open "${picked%%$'\t'*}"
