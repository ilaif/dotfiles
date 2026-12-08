#!/bin/sh
# Monitor command for one Claude session: prints each event poll.sh appends for that session's PRs, one line each.
# poll.sh skips the notify.sh fallback for a session while this runs; it finds it by "tail.sh <session_id>".
set -eu
STATE_DIR="${CLAUDE_PRS_STATE_DIR:-$HOME/.local/state/claude-prs}"
touch "$STATE_DIR/events.jsonl"
tail -n0 -F "$STATE_DIR/events.jsonl" \
  | jq -r --unbuffered --arg s "$1" 'select(.sessions | index($s)) | "\(.ref): \(.text) (\(.url))"'
