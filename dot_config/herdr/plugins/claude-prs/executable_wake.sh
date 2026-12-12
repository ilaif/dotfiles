#!/bin/sh
# Called by poll.sh: types PR events into a session's pane as its next prompt when that pane runs the session
# and sits idle. Exits 1 when it did not, so poll.sh queues the events for notify.sh instead.
set -eu
STATE_DIR="${CLAUDE_PRS_STATE_DIR:-$HOME/.local/state/claude-prs}"
session_id="$1"
events="$2"
pane_id="$(jq -r '.pane_id // empty' "$STATE_DIR/$session_id.json")"
[ -n "$pane_id" ] || exit 1
# /clear and resume keep the pane but change the session; never type into another session.
herdr pane get "$pane_id" 2>/dev/null | jq -e --arg s "$session_id" \
  '.result.pane | .agent_session.value == $s and (.agent_status | IN("idle", "done"))' >/dev/null || exit 1
herdr pane run "$pane_id" "PR events (claude-prs): $events. Handle each per the PR rules: fetch the thread or failing check, then act on it." >/dev/null
