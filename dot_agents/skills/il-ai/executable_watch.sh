#!/bin/sh
# Checks GitHub and Slack every 15s and exits at the first new item for il-ai, printing one line per item, so the
# session that runs it in the background wakes only then.
# Review requests come from the claude-prs poller's file; the PRs listed in `follow` are read from GitHub here. Slack needs a user token with search:read in the macOS Keychain
# (service il-ai-slack); without one only GitHub is watched.
set -eu
STATE_DIR="${IL_AI_STATE_DIR:-$HOME/.local/state/il-ai}"
REQUESTS="${CLAUDE_PRS_STATE_DIR:-$HOME/.local/state/claude-prs}/review-requests.json"
ME=U094RC7A7R6
BOTS='["U0A0E5A53C5", "U09AQJVSMLJ", "U09U2EC0TT2"]' # Nudge, Linear, Datadog
ABOUT_PR='pull/[0-9]|#[0-9]{2,}|\bPRs?\b|review|ריוויו|תאשר|אישור'

mkdir -p "$STATE_DIR"
cd "$STATE_DIR"
touch seen-requests conversations follow
[ -s follow-state.json ] || echo '{}' >follow-state.json
[ -s slack-cursor ] || date +%s >slack-cursor
token="$(security find-generic-password -s il-ai-slack -w 2>/dev/null || true)"
[ -n "$token" ] || echo "No Slack token in the Keychain: watching GitHub only"

new_requests() {
  jq -r 'to_entries[] | select(.value.draft | not) | "\(.key) \(.value.requested_at)"' "$REQUESTS" \
    | grep -vxFf seen-requests | tee -a seen-requests | sed 's/^/github: review requested /' || true
}

# What changed on the PRs in `follow` (one URL per line) since Ilai's last review there or the last wake, or, on a PR he
# never reviewed, since the first look: comments by people, new commits, leaving draft, and a merge or close, which ends the following.
followed_prs() {
  [ -s follow ] || return 0
  query="$(sort -u follow | jq -Rrs 'split("\n") | map(select(length > 0) | split("/")) | to_entries
    | map("p\(.key): repository(owner: \"\(.value[3])\", name: \"\(.value[4])\") { pullRequest(number: \(.value[6])) { ...f } }")
    | "query { viewer { login } \(join(" ")) }
      fragment c on Comment { createdAt body author { login __typename } }
      fragment f on PullRequest { url state isDraft headRefOid viewerLatestReview { submittedAt commit { oid } }
        comments(last: 20) { nodes { url ...c } } reviews(last: 20) { nodes { url ...c } }
        reviewThreads(last: 30) { nodes { comments(last: 3) { nodes { url ...c } } } } }"')"
  gh api graphql -f query="$query" >prs.json 2>/dev/null || true
  jq -c --slurpfile old follow-state.json '.data | .viewer.login as $me | [.[] | .pullRequest? // empty
    | ($old[0][.url] // {}) as $was | .viewerLatestReview as $mine
    | ([$was.seen, $mine.submittedAt] | max // (now | todate)) as $since
    | (if $mine and $mine.submittedAt > ($was.seen // "") then $mine.commit.oid else $was.head // .headRefOid end) as $head
    | ([.comments.nodes[], .reviews.nodes[], .reviewThreads.nodes[].comments.nodes[]]
        | map(select(.createdAt > $since and .body != "" and .author.login != $me and .author.__typename == "User"))
        | sort_by(.createdAt)) as $new
    | {url, state, value: {head: .headRefOid, draft: .isDraft, seen: ([$since, $new[].createdAt] | max)}, lines: [
        (if .state != "OPEN" then "github: \(.state | ascii_downcase) \(.url)" else empty end),
        (if .state == "OPEN" and .headRefOid != $head then "github: new commits \(.url) \($head)..\(.headRefOid)" else empty end),
        (if .state == "OPEN" and $was.draft and (.isDraft | not) then "github: left draft \(.url)" else empty end),
        ($new[] | "github: comment \(.url) from \(.author.login): \(.body | gsub("\\s+"; " ") | .[:300])")]}]' prs.json >changes.json 2>/dev/null || return 0
  jq -r '.[].lines[]' changes.json
  jq -c --slurpfile old follow-state.json '$old[0] + (map(select(.state == "OPEN") | {key: .url, value}) | from_entries)' changes.json >follow-state.new
  mv follow-state.new follow-state.json
  jq -r '.[] | select(.state != "OPEN") | .url' changes.json >ended
  if [ -s ended ]; then grep -vxFf ended follow >follow.new || true; mv follow.new follow; fi
}

# search.messages allows 20 calls a minute; three queries every 15s make 12.
search() {
  printf 'header = "Authorization: Bearer %s"\n' "$token" \
    | curl -s -m 10 -K - -G https://slack.com/api/search.messages --data-urlencode "query=$1" -d 'sort=timestamp&count=50' || true
}

# Wakes for a message that mentions a PR or a review, or that continues a conversation SKILL.md recorded in
# `conversations` ("<channel> <epoch>" or "<channel>/<thread ts> <epoch>") in the last day.
new_messages() {
  [ -n "$token" ] || return 0
  { search "is:dm -from:<@$ME>"; search "<@$ME>"; search "is:thread with:<@$ME> -from:<@$ME>"; } >responses.json
  jq -rs '.[] | select(.ok | not) | "slack error: \(.error)"' responses.json
  jq -cs --arg me "$ME" --argjson bots "$BOTS" --argjson cursor "$(cat slack-cursor)" '
    [.[].messages.matches[]? | select((.ts | tonumber) > $cursor and .user != $me and (.user | IN($bots[]) | not))]
    | unique_by(.channel.id, .ts) | sort_by(.ts | tonumber)' responses.json >messages.json
  jq -r --arg about "$ABOUT_PR" --rawfile known conversations '
    ($known | split("\n") | map(split(" ") | select(length == 2 and (.[1] | tonumber) > now - 86400) | .[0])) as $known
    | .[] | (.permalink | capture("thread_ts=(?<t>[0-9.]+)").t // null) as $thread
    | (if $thread then "\(.channel.id)/\($thread)" else .channel.id end) as $conversation
    | select((.text | test($about; "i")) or ($conversation | IN($known[])))
    | "slack: \($conversation) \(.ts) from \(.user): \(.text | gsub("\n"; " ") | .[:300]) \(.permalink)"' messages.json
  jq -r 'last.ts // empty' messages.json >cursor.new
  if [ -s cursor.new ]; then mv cursor.new slack-cursor; fi
}

while :; do
  found="$(new_requests; followed_prs; new_messages)"
  if [ -n "$found" ]; then printf '%s\n' "$found"; exit 0; fi
  sleep 15
done
