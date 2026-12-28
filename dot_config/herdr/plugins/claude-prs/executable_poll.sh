#!/bin/sh
# Runs every 15s on macOS (LaunchAgent) and every 30s on Linux (poll-loop.sh): one GraphQL request for every open PR of a live Claude
# session and the reviews requested from me. It is the only GitHub poller besides the il-ai watch: the status line, sidebar and PR picker read its
# files. Diffs each PR against snapshot.json and appends the changes to events.jsonl, which each session tails
# through tail.sh.
# Copies state, review and CI into the session files and republishes the Herdr tokens of sessions whose PRs changed.
# Also writes the reviews requested from me to review-requests.json, deletes state of sessions idle for 7 days and rotates events.jsonl.
set -eu

STATE_DIR="${CLAUDE_PRS_STATE_DIR:-$HOME/.local/state/claude-prs}"
PLUGIN_DIR="$(cd "$(dirname "$0")" && pwd)"
SNAPSHOT="$STATE_DIR/snapshot.json"
EVENTS="$STATE_DIR/events.jsonl"
# A session counts as live while a hook touched it in the last 3 days.
LIVE_MS=259200000

find "$STATE_DIR" -maxdepth 1 -type f \( -name '*-*-*-*-*.json' -o -name '*.statusline' -o -name '*.notify' \) -mtime +7 -delete
# Leftovers of writes killed between write and rename: <file>.<pid> and .statusline.tmp.
find "$STATE_DIR" -maxdepth 1 -type f \( -name '*.[0-9]*' -o -name '*.tmp' \) -mmin +60 -delete
# tail -F follows a rename to a fresh file without replaying it; trimming the file in place would replay it.
if [ -f "$EVENTS" ] && [ "$(wc -l <"$EVENTS")" -gt 5000 ]; then mv "$EVENTS" "$EVENTS.old" && : >"$EVENTS"; fi

[ -s "$SNAPSHOT" ] || echo '{}' >"$SNAPSHOT"

# {url: [session_id]} for every open PR of a live session.
owners="$(find "$STATE_DIR" -maxdepth 1 -name '*-*-*-*-*.json' -mtime -3 -exec cat {} + 2>/dev/null \
  | jq -sc --argjson live "$LIVE_MS" '[.[] | select((.updated_ms // 0) > (now * 1000 - $live)) | .session_id as $s
      | .prs[] | select(.state != "MERGED" and .state != "CLOSED") | {url, s: $s}]
    | group_by(.url) | map({key: .[0].url, value: map(.s) | unique}) | from_entries')"

# statusCheckRollup.state is read apart from contexts: queried together, GitHub counts superseded runs in it, so a
# cancelled run that was rerun and passed reads as FAILURE.
query="$(printf '%s' "$owners" | jq -r 'keys | to_entries | map(.key as $i | .value | split("/") as $p
    | "p\($i): repository(owner: \"\($p[3])\", name: \"\($p[4])\") { pullRequest(number: \($p[6])) { ...f } }")
  | "query { viewer { login }
    search(query: \"is:pr is:open archived:false user-review-requested:@me\", type: ISSUE, first: 50) {
      nodes { ... on PullRequest { url title isDraft headRefOid author { login } viewerLatestReview { submittedAt }
        timelineItems(last: 100, itemTypes: REVIEW_REQUESTED_EVENT) { nodes { ... on ReviewRequestedEvent { createdAt
          requestedReviewer { ... on User { login } } } } } } } }
    \(join(" ")) } \(if length > 0 then "fragment f on PullRequest { url title state isDraft mergeStateStatus author { login } statusCheckRollup { state }
    latestReviews(first: 20) { nodes { author { login } authorAssociation state } }
    reviewRequests(first: 20) { nodes { requestedReviewer { __typename ... on User { login } ... on Team { slug } } } }
    reviewThreads(last: 100) { nodes { id isResolved path comments(first: 1) { nodes { author { login } url } } } }
    commits(last: 1) { nodes { commit { statusCheckRollup { contexts(first: 100) { nodes { __typename
      ... on CheckRun { name conclusion databaseId checkSuite { workflowRun { event workflow { name } } } } ... on StatusContext { context state } } } } } } } }" else "" end)"')"
# A URL GitHub can't resolve fails the whole query with partial data; keep the data, drop that PR below.
response="$(gh api graphql -f query="$query" 2>/dev/null || true)"
[ -n "$response" ] || exit 0

# review-requests.json: {url: request} for every open PR that waits on a review requested from me by name (team
# requests stay out), for the il-ai skill. A request I already answered with a later review is dropped.
requests="$(printf '%s' "$response" | jq -c '.data | .viewer.login as $me | [.search.nodes[]
    | {key: .url, value: {title, draft: .isDraft, head: .headRefOid, author: .author.login,
        requested_at: ([.timelineItems.nodes[] | select(.requestedReviewer.login == $me) | .createdAt] | max),
        reviewed_at: .viewerLatestReview.submittedAt}}
    | select((.value.reviewed_at // "") < (.value.requested_at // "~"))] | from_entries' 2>/dev/null || true)"
if [ -n "$requests" ]; then
  printf '%s\n' "$requests" >"$STATE_DIR/review-requests.json.$$" && mv "$STATE_DIR/review-requests.json.$$" "$STATE_DIR/review-requests.json"
fi
[ "$owners" != "{}" ] || { echo '{}' >"$SNAPSHOT"; exit 0; }

gone="$(printf '%s' "$response" | jq -c --argjson owners "$owners" '($owners | keys) as $k
  | [.data // {} | to_entries[] | select(.key | test("^p[0-9]")) | select(.value.pullRequest == null) | $k[.key[1:] | tonumber]]')"

# {url: snapshot} for every PR GitHub resolved.
current="$(printf '%s' "$response" | jq -c -L "$PLUGIN_DIR" 'include "review";
  [.data // {} | .[] | .pullRequest | select(. != null)
    | .latestReviews |= .nodes | .reviewRequests |= [.nodes[].requestedReviewer]
    # contexts lists every run of a check; only the newest one counts.
    | ([.commits.nodes[0].commit.statusCheckRollup.contexts.nodes[]?]
    | group_by([.name // .context, .checkSuite.workflowRun.workflow.name, .checkSuite.workflowRun.event]) | map(max_by(.databaseId))) as $checks
    | {key: .url, value: {
        title: .title,
        state: (if .isDraft and .state == "OPEN" then "DRAFT" else .state end),
        review: review_state,
        merge: .mergeStateStatus,
        ci: .statusCheckRollup.state,
        failing: [$checks[] | select((.conclusion // .state) | IN("FAILURE", "ERROR", "TIMED_OUT", "STARTUP_FAILURE", "CANCELLED", "ACTION_REQUIRED"))
          | .name // .context] | unique,
        requested: [.reviewRequests[] | .login // .slug | select(. != null)],
        approvers: [.author.login as $me | .latestReviews[] | select(.state == "APPROVED" and .author.login != $me and human)
          | .author.login],
        threads: [.reviewThreads.nodes[] | select(.isResolved | not)
          | {id, path, author: .comments.nodes[0].author.login, url: .comments.nodes[0].url}]}}]
  | from_entries')"

# Every push to the base branch makes GitHub recompute mergeStateStatus, which reads UNKNOWN meanwhile: keep the last known one.
current="$(printf '%s' "$current" | jq -c --slurpfile old "$SNAPSHOT" 'with_entries($old[0][.key] as $o
  | if .value.merge == "UNKNOWN" and $o != null then .value += ($o | {review, merge}) else . end)')"

# A PR seen for the first time only seeds the snapshot: its current state is not news.
jq -c --argjson cur "$current" --argjson owners "$owners" '. as $old
  | $cur | to_entries[] | .key as $url | .value as $n | select($old[$url] != null) | $old[$url] as $o
  | ($url | split("/")) as $p
  | [if $n.state != $o.state then {kind: "state", text: "\($o.state) → \($n.state)"} else empty end,
     if $n.review != $o.review then {kind: "review", text: "review \($o.review) → \($n.review)"} else empty end,
     if $n.state == "OPEN" and ($n.review | IN("APPROVED", "READY")) and ($o.review | IN("APPROVED", "READY") | not) then {kind: "ready", text: "ready to merge"} else empty end,
     ($n.failing - $o.failing) as $f | if ($f | length) > 0 then {kind: "ci_failed", text: "CI failed: \($f | join(", "))"} else empty end,
     if $n.ci == "SUCCESS" and $o.ci != "SUCCESS" then {kind: "ci_passed", text: "CI passed"} else empty end,
     ($n.approvers - ($o.approvers // $n.approvers)) as $a | if ($a | length) > 0 then {kind: "approved", text: "approved by \($a | join(", "))"} else empty end,
     ($n.requested - $o.requested) as $r | if ($r | length) > 0 then {kind: "review_requested", text: "review requested from \($r | join(", "))"} else empty end,
     if $n.merge == "DIRTY" and $o.merge != "DIRTY" then {kind: "conflict", text: "merge conflict with base"} else empty end,
     ($o.threads | map(.id)) as $seen | ($n.threads[] | select(.id as $i | $seen | index($i) | not)
       | {kind: "thread", text: "new unresolved thread by \(.author) on \(.path // "the PR"): \(.url)"})]
  | .[] | . + {ts: (now | todate), url: $url, ref: "\($p[4])#\($p[6])", sessions: $owners[$url]}' "$SNAPSHOT" >"$EVENTS.$$"

# Only PRs a live session still owns stay; one that comes back is seeded again.
jq -c --argjson cur "$current" --argjson owners "$owners" '. + $cur | with_entries(select(.key | in($owners)))' "$SNAPSHOT" >"$SNAPSHOT.$$"
# A short write (disk full) leaves jq exiting 0 with an empty file; never let it replace the snapshot.
if [ -s "$SNAPSHOT.$$" ]; then mv "$SNAPSHOT.$$" "$SNAPSHOT"; else rm -f "$SNAPSHOT.$$" "$EVENTS.$$"; exit 1; fi
cat "$EVENTS.$$" >>"$EVENTS"

# A session without a running tail.sh gets its events on its next tool call or prompt, through notify.sh.
# Actionable events (new thread, failed check, conflict, a person's approval, ready to merge) instead wake the session when its pane sits idle:
# wake.sh types them in as its next prompt, so an idle session costs nothing until there is something to do.
for session_id in $(jq -r '.sessions[]' "$EVENTS.$$" | sort -u); do
  pgrep -f "tail.sh $session_id" >/dev/null && continue
  mine="$(jq -c --arg s "$session_id" 'select(.sessions | index($s))' "$EVENTS.$$")"
  if printf '%s\n' "$mine" | jq -e -s 'any(.kind | IN("thread", "ci_failed", "conflict", "approved", "ready"))' >/dev/null \
    && sh "$PLUGIN_DIR/wake.sh" "$session_id" "$(printf '%s\n' "$mine" | jq -r '"\(.ref): \(.text) (\(.url))"' | paste -sd ';' -)"; then
    continue
  fi
  jq -r --arg s "$session_id" 'select(.sessions | index($s)) | "- \(.ref): \(.text) (\(.url))"' "$EVENTS.$$" \
    >>"$STATE_DIR/$session_id.notify"
done

for session_id in $(printf '%s' "$owners" | jq -r '[.[][]] | unique[]'); do
  f="$STATE_DIR/$session_id.json"
  before="$(jq -c '[.prs[] | {state, review}]' "$f")"
  jq --argjson cur "$current" --argjson gone "$gone" '.prs |= map(select(.url as $u | $gone | index($u) | not))
    | .prs[] |= (. + (($cur[.url] // {}) | {state, review, ci} | with_entries(select(.value != null))))
    | .refreshed_ms = (now * 1000 | floor)' "$f" >"$f.$$"
  if [ -s "$f.$$" ]; then mv "$f.$$" "$f"; else rm -f "$f.$$"; continue; fi
  [ "$(jq -c '[.prs[] | {state, review}]' "$f")" != "$before" ] || continue
  pane_id="$(jq -r '.pane_id // empty' "$f")"
  [ -n "$pane_id" ] || continue
  jq -c '{hook_event_name: "Publish", session_id, cwd}' "$f" \
    | HERDR_ENV=1 HERDR_PANE_ID="$pane_id" sh "$PLUGIN_DIR/hook.sh" --run
done
rm -f "$EVENTS.$$"
