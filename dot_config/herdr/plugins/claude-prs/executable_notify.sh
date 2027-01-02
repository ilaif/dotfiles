#!/bin/sh
# Claude Code hook (PostToolUse, UserPromptSubmit): hands the model what hook.sh and poll.sh queued, as
# additionalContext, at its next tool call or prompt without a turn being started: PR events from while no tail.sh ran for it.
set -eu
[ "${HERDR_ENV:-}" = "1" ] || exit 0
STATE_DIR="${CLAUDE_PRS_STATE_DIR:-$HOME/.local/state/claude-prs}"
input="$(cat)"
session_id="$(printf '%s' "$input" | sed -nE 's/.*"session_id": *"([^"]+)".*/\1/p' | head -1)"
f="$STATE_DIR/$session_id.notify"
[ -s "$f" ] || exit 0
mv "$f" "$f.$$"
event="$(printf '%s' "$input" | sed -nE 's/.*"hook_event_name": *"([^"]+)".*/\1/p' | head -1)"
jq -Rn --arg e "$event" '[inputs | select(startswith("- arm: ") | not)] as $events
  | select($events | length > 0)
  | {hookSpecificOutput: {hookEventName: $e, additionalContext: "PR status changed (claude-prs):\n\($events | join("\n"))"}}' <"$f.$$"
rm -f "$f.$$"
