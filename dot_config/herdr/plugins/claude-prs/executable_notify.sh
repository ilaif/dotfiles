#!/bin/sh
# Claude Code hook (PostToolUse, UserPromptSubmit): hands the model what hook.sh and poll.sh queued, as
# additionalContext, at its next tool call or prompt without a turn being started: the tail.sh command to arm
# once the session has a PR, and PR events from while no tail.sh ran for it.
set -eu
STATE_DIR="${CLAUDE_PRS_STATE_DIR:-$HOME/.local/state/claude-prs}"
input="$(cat)"
session_id="$(printf '%s' "$input" | sed -nE 's/.*"session_id": *"([^"]+)".*/\1/p' | head -1)"
f="$STATE_DIR/$session_id.notify"
[ -s "$f" ] || exit 0
mv "$f" "$f.$$"
event="$(printf '%s' "$input" | sed -nE 's/.*"hook_event_name": *"([^"]+)".*/\1/p' | head -1)"
jq -Rn --arg e "$event" '[inputs] | (map(select(startswith("- arm: ")) | ltrimstr("- arm: ")) | last) as $arm
  | map(select(startswith("- arm: ") | not)) as $events
  | [if $arm then "This session has a PR. Arm a Monitor on `sh \($arm)` (timeout_ms 1800000, description \"PR events\") and re-arm it on each expiry, so PR status events reach you while idle." else empty end,
     if ($events | length) > 0 then "PR status changed (claude-prs):\n\($events | join("\n"))" else empty end]
  | {hookSpecificOutput: {hookEventName: $e, additionalContext: join("\n\n")}}' <"$f.$$"
rm -f "$f.$$"
