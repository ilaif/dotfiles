#!/bin/sh
# Claude Code hook (SessionStart, PostToolUse:Bash, Stop, SessionEnd), and poll.sh's Publish after a PR changed.
# Records the PRs a session created or pushed to in ~/.local/state/claude-prs/<session_id>.json and
# publishes its open and draft PRs as the `open1`..`open8` / `draft1`..`draft8` sidebar tokens on the
# session's Herdr pane. Also appends the git worktrees a session created to worktrees.jsonl, keyed by Herdr
# workspace or T3 Code thread, for the close-thread skill. In T3 Code, which tracks PRs itself, it only does that.
# Bash calls that cannot touch a PR or a worktree return immediately; the rest runs detached. PR states come from poll.sh.
set -eu

STATE_DIR="${CLAUDE_PRS_STATE_DIR:-$HOME/.local/state/claude-prs}"
HERDR="${HERDR_BIN_PATH:-herdr}"
SOURCE="ilai.claude-prs"
PLUGIN_DIR="$(cd "$(dirname "$0")" && pwd)"
SLOTS=8
PR_URL='https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/pull/[0-9]+'
PR_COMMAND='gh pr create|gh stack|git push|gh api'
WORKTREE_COMMAND='worktree (add|create)|dx wt add|new-thread\.ts'
# A REST call that creates or edits a PR: `gh api` on repos/<owner>/<repo>/pulls[/<n>] with a write flag.
API_PR_PATH='repos/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/pulls(/[0-9]+)?([^A-Za-z0-9_/]|$)'
API_WRITE_FLAG=' (-f|-F|--field|--raw-field|--input|-X *(POST|PATCH)|--method *(POST|PATCH))[ =]'

if [ "${1:-}" != "--run" ]; then
  if [ -n "${T3CODE_THREAD_ID:-}" ]; then
    # new-thread.ts opens its own thread, which owns its worktree.
    PR_COMMAND='^$'
    WORKTREE_COMMAND='worktree (add|create)|dx wt add'
  else
    [ "${HERDR_ENV:-}" = "1" ] || exit 0
  fi
  input="$(cat)"
  case "$input" in
    *'"PostToolUse"'*) printf '%s' "$input" | grep -qE "$PR_COMMAND|$WORKTREE_COMMAND" || exit 0 ;;
    *) [ -z "${T3CODE_THREAD_ID:-}" ] || exit 0 ;;
  esac
  printf '%s' "$input" | nohup sh "$0" --run >/dev/null 2>&1 &
  exit 0
fi

hook="$(cat)"
field() { printf '%s' "$hook" | jq -r "$1"; }

event="$(field .hook_event_name)"
# A subagent shares its parent's session_id, so the PRs it opens or pushes belong to that session; only its
# other events are skipped.
[ -z "$(field '.agent_id // empty')" ] || [ "$event" = "PostToolUse" ] || exit 0
session_id="$(field .session_id)"
cwd="$(field .cwd)"
pane_id="${HERDR_PANE_ID:-}"
state_file="$STATE_DIR/$session_id.json"
mkdir -p "$STATE_DIR"

clear_args() {
  jq -rn --argjson slots "$SLOTS" '[range(1; $slots + 1) as $i | "open", "draft" | "--clear-token", "\(.)\($i)"] | .[]'
}

# Prints the ID of the Herdr workspace this session's pane is in, or nothing when the session has no pane.
session_workspace() {
  [ "${HERDR_ENV:-}" = "1" ] && [ -n "$pane_id" ] || return 0
  # Background sessions run in the Claude daemon and inherit HERDR_PANE_ID from the pane that spawned it, so
  # only a pane whose live agent is this session (or none, once it has exited) counts.
  # A pane closed since the session recorded it has no sidebar to publish to.
  pane="$("$HERDR" pane get "$pane_id" 2>/dev/null)" || return 0
  printf '%s' "$pane" | jq -r --arg s "$session_id" '.result.pane
    | select((.agent_session.value // $s) == $s) | .workspace_id'
}

report() {
  [ -n "$(session_workspace)" ] || return 0
  "$HERDR" pane report-metadata "$pane_id" --source "$SOURCE" "$@" >/dev/null 2>&1
}

publish() {
  set --
  # With no open or draft PRs the second substitution is empty; skip that blank line, herdr rejects '' as an option.
  while IFS= read -r arg; do [ -z "$arg" ] || set -- "$@" "$arg"; done <<EOF
$(clear_args)
$(jq -r -L "$PLUGIN_DIR" --argjson slots "$SLOTS" 'include "review";
  def slots($kind; $states): [.prs[] | select(.state as $s | $states | index($s))][-$slots:]
    | to_entries[] | "--token", "\($kind)\(.key + 1)=\([(.value.review | review_icon), "\(.value.repo)#\(.value.number)"] | map(select(. != "")) | join(" "))";
  slots("open"; [null, "OPEN"]), slots("draft"; ["DRAFT"])' "$state_file")
EOF
  report "$@"
}

branch_pr_url() { (cd "$1" && gh pr view --json url --jq .url 2>/dev/null) || true; }

# The Bash tool resets its cwd after each call, so a push in another repo names it in the command itself:
# `git -C <dir> push` or the last `cd <dir>` before it. Anything else pushed from the session's cwd.
push_dir() {
  command_line="$(printf '%s' "$1" | tr '\n' ';')"
  dir="$(printf '%s' "$command_line" | sed -nE 's/.*git -C +([^ ;&|]+) +push.*/\1/p')"
  [ -n "$dir" ] || dir="$(printf '%s' "$command_line" | sed -nE 's/.*(^|[;&|( ])cd +([^ ;&|)]+).*git push.*/\2/p')"
  case "$dir" in
    '') dir="$cwd" ;;
    '~'*) dir="$HOME${dir#\~}" ;;
    /*) ;;
    *) dir="$cwd/$dir" ;;
  esac
  printf '%s' "$dir"
}

# Commands name worktrees through variables, loops and wrappers, so find them on disk instead of parsing the command:
# created within the Bash tool's 10-minute limit (git writes `commondir` once, at creation), with the folder name or the
# branch's last segment somewhere in the command. The name check keeps out worktrees parallel sessions create meanwhile.
record_worktrees() {
  if [ -n "${T3CODE_THREAD_ID:-}" ]; then
    owner="$(jq -nc --arg t "$T3CODE_THREAD_ID" '{thread_id: $t}')"
  else
    workspace_id="$(session_workspace)"
    [ -n "$workspace_id" ] || return 0
    owner="$(jq -nc --arg w "$workspace_id" '{workspace_id: $w}')"
  fi
  ledger="$STATE_DIR/worktrees.jsonl"
  touch "$ledger"
  find "$HOME"/git/*/.git/worktrees /workspace/*/.git/worktrees -mindepth 2 -maxdepth 2 -name commondir -mmin -11 2>/dev/null \
    | while IFS= read -r commondir; do
      admin_dir="${commondir%/commondir}"
      worktree="$(sed 's#/\.git$##' "$admin_dir/gitdir")"
      branch="$(sed -n 's#^ref: refs/heads/##p' "$admin_dir/HEAD")"
      printf '%s' "$1" | grep -qwF -e "${worktree##*/}" -e "${branch:-$worktree}" -e "$(basename "${branch:-$worktree}")" || continue
      # A later command that names the same new worktree is not another creation.
      jq -e -s --arg p "$worktree" 'any(.[]; .path == $p and .created_ms > (now - 660) * 1000)' "$ledger" >/dev/null && continue
      jq -nc --argjson owner "$owner" --arg s "$session_id" --arg p "$worktree" --arg r "${admin_dir%/.git/worktrees/*}" \
        '$owner + {session_id: $s, path: $p, repo: $r, created_ms: (now * 1000 | floor)}' >>"$ledger"
    done
}

if [ -n "${T3CODE_THREAD_ID:-}" ]; then
  record_worktrees "$(field .tool_input.command)"
  exit 0
fi

if [ "$event" = "Publish" ]; then
  publish
  exit 0
fi

if [ "$event" = "SessionEnd" ]; then
  set --
  while IFS= read -r arg; do set -- "$@" "$arg"; done <<EOF
$(clear_args)
EOF
  report "$@"
  exit 0
fi

urls=""
background_output=""
case "$event" in
  SessionStart) urls="$(branch_pr_url "$cwd")" ;;
  Stop)
    # A background command's PostToolUse fires at launch, before its output exists; its end starts a turn, so Stop follows it.
    [ ! -s "$state_file" ] || urls="$(jq -r '.background_outputs[]?' "$state_file" | while IFS= read -r file; do
      grep -ohE "$PR_URL" "$file" 2>/dev/null || true
    done)"
    ;;
  PostToolUse)
    command="$(field .tool_input.command)"
    if printf '%s' "$command" | grep -qE "$WORKTREE_COMMAND"; then record_worktrees "$command"; fi
    output_urls="$(field '"\(.tool_response.stdout // "")\n\(.tool_response.stderr // "")"' | grep -oE "$PR_URL" || true)"
    printf '%s' "$command" | grep -qE 'gh pr create|gh stack|git push' && urls="$output_urls"
    api_writes="$(printf '%s\n' "$command" | grep -E "gh api .*$API_PR_PATH" | grep -E "$API_WRITE_FLAG" || true)"
    if [ -n "$api_writes" ] || printf '%s' "$command" | grep -qE 'gh pr create|gh stack|git push'; then
      background_output="$(field '.tool_response.backgroundOutputPath // empty')"
    fi
    # A create returns the new PR's URL only in its output; an edit names the PR in its path.
    [ -z "$api_writes" ] || urls="$urls
$output_urls
$(printf '%s' "$api_writes" | grep -oE "$API_PR_PATH" | sed -nE 's#^repos/([^/]+)/([^/]+)/pulls/([0-9]+).*#https://github.com/\1/\2/pull/\3#p')"
    case "$command" in
      *"git push"*) urls="$urls
$(branch_pr_url "$(push_dir "$command")")" ;;
    esac
    ;;
esac

if [ ! -s "$state_file" ]; then
  jq -n --arg id "$session_id" '{session_id: $id, prs: []}' >"$state_file.$$"
  if [ -s "$state_file.$$" ]; then mv "$state_file.$$" "$state_file"; else rm -f "$state_file.$$"; exit 1; fi
fi
jq --arg urls "$urls" --arg background "$background_output" --arg pane "$pane_id" --arg cwd "$cwd" '
  reduce ($urls | split("\n")[] | select(test("/pull/[0-9]+$"))) as $url (.;
    if any(.prs[]; .url == $url) then . else
      .prs += [{url: $url, repo: ($url | split("/")[4] | if . == "infrastructure" then "infra" else . end), number: ($url | split("/")[6] | tonumber), added_ms: (now * 1000 | floor)}]
    end)
  | if $background == "" then . else .background_outputs = ((.background_outputs // []) + [$background] | unique) end
  | .pane_id = $pane | .cwd = $cwd | .updated_ms = (now * 1000 | floor)' "$state_file" >"$state_file.$$"
if [ -s "$state_file.$$" ]; then mv "$state_file.$$" "$state_file"; else rm -f "$state_file.$$"; exit 1; fi

# SessionStart publishes even with no PRs: it clears tokens a previous session in this pane left behind
# (its SessionEnd clear does not reliably land on /clear or resume).
[ "$(jq '.prs | length' "$state_file")" -gt 0 ] || [ "$event" = "SessionStart" ] || exit 0
publish
