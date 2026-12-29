#!/bin/sh
# Runs poll.sh when GitHub reports a change on a live session's open PR (`gh event listen`), not on a short timer.
# It also listens to the PRs il-ai watches, and touches `github-event` so il-ai's watcher reads GitHub only then.
# The macOS LaunchAgent keeps it alive; on Linux run_after-6 starts it (no systemd or cron in Podium).
set -eu
DIR="$(cd "$(dirname "$0")" && pwd)"
STATE_DIR="${CLAUDE_PRS_STATE_DIR:-$HOME/.local/state/claude-prs}"
LISTEN="$STATE_DIR/listeners" # one file per listened PR, holding the listener's pid
STREAM="$STATE_DIR/stream"    # events not yet polled for
IL_AI="${IL_AI_STATE_DIR:-$HOME/.local/state/il-ai}"
TYPES=com.github.pull_request.review.submitted.v1,com.github.pull_request.comment.created.v1
TYPES=$TYPES,com.github.pull_request.state.changed.v1,com.github.pull_request.head.changed.v1
TYPES=$TYPES,com.github.pull_request.merge_conflict.v1,com.github.pull_request.check_suite.status.changed.v1
# One PR's check suites finish seconds apart: poll once for the lot.
MIN_GAP="${CLAUDE_PRS_MIN_GAP:-60}"
# Catches what has no event (a new review request) and any PR whose listener cannot attach.
FALLBACK="${CLAUDE_PRS_FALLBACK:-300}"

mkdir -p "$LISTEN"
stop() { cat "$LISTEN"/* 2>/dev/null | xargs kill 2>/dev/null || true; rm -rf "$LISTEN"; }
trap stop EXIT
trap 'exit 0' INT TERM

last=0
while :; do
  urls="$({
    find "$STATE_DIR" -maxdepth 1 -name '*-*-*-*-*.json' -mtime -3 -exec cat {} + 2>/dev/null \
      | jq -r '.prs[] | select(.state != "MERGED" and .state != "CLOSED") | .url'
    jq -r '.[].url' "$IL_AI/own.json" 2>/dev/null
    cat "$IL_AI/follow" 2>/dev/null
  } | sed '/^$/d' | sort -u)"
  keys=" "
  for url in $urls; do
    key="$(printf '%s' "$url" | tr '/:' '__')"
    keys="$keys$key "
    file="$LISTEN/$key"
    if [ -f "$file" ]; then
      kill -0 "$(cat "$file")" 2>/dev/null && continue
      # A listener that died (rate limit, subscription cap) is retried no sooner than 5 minutes later.
      [ -n "$(find "$file" -mmin +5)" ] || continue
    fi
    gh event listen --resource "$url" --event "$TYPES" --follow --jq .type >>"$STREAM" 2>/dev/null &
    echo $! >"$file"
    # Events before the listener attached are not replayed: read the PR's current state.
    echo "listening $url" >>"$STREAM"
  done
  for file in "$LISTEN"/*; do
    [ -f "$file" ] || continue
    case "$keys" in *" ${file##*/} "*) continue ;; esac
    kill "$(cat "$file")" 2>/dev/null || true
    rm -f "$file"
  done
  now="$(date +%s)"
  if [ $((now - last)) -ge "$FALLBACK" ] || { [ -s "$STREAM" ] && [ $((now - last)) -ge "$MIN_GAP" ]; }; then
    if [ -s "$STREAM" ]; then touch "$STATE_DIR/github-event"; fi
    : >"$STREAM"
    sh "$DIR/poll.sh" || true
    last="$now"
  fi
  sleep "${CLAUDE_PRS_TICK:-10}"
done
