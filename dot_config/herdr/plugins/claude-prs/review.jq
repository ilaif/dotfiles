# Review status of a `gh pr view --json author,latestReviews,reviewRequests,mergeStateStatus` object. Approvals
# count from any reviewer, bots and agents included; every other state counts only humans. The PR author and
# team review requests are ignored. An approved PR that GitHub would still
# not merge (missing code-owner review, required checks, conflicts, behind base) is APPROVED_BLOCKED. GitHub
# reports UNKNOWN until its first query computes the state, so UNKNOWN counts as mergeable. A PR GitHub would merge
# without any approval (the repo requires none) is READY: CLEAN only, since UNKNOWN is not yet computed.
def human: (.login // .author.login // "") as $l | ($l | endswith("[bot]") | not) and .authorAssociation != "NONE";

def review_state:
  .author.login as $me
  | [.latestReviews[] | select(.author.login != $me)] as $r
  | [$r[] | select(human) | .state] as $s
  | if any($s[]; . == "CHANGES_REQUESTED") then "CHANGES"
    elif any($r[]; .state == "APPROVED") then
      (if .mergeStateStatus | IN("BLOCKED", "BEHIND", "DIRTY", "DRAFT") then "APPROVED_BLOCKED" else "APPROVED" end)
    elif .mergeStateStatus | IN("CLEAN", "HAS_HOOKS") then "READY"
    elif any($s[]; . == "COMMENTED") then "COMMENTED"
    elif any(.reviewRequests[]; .__typename == "User" and human) then "REQUESTED"
    else "NONE" end;

def review_icon: {NONE: "○", REQUESTED: "◐", COMMENTED: "◆", CHANGES: "◆", APPROVED_BLOCKED: "◕", APPROVED: "●", READY: "●"}[. // ""] // "";

def review_rgb: {NONE: "98;114;164", REQUESTED: "241;250;140", COMMENTED: "255;184;108", CHANGES: "255;85;85", APPROVED_BLOCKED: "80;250;123", APPROVED: "80;250;123", READY: "80;250;123"}[. // ""] // "248;248;242";

# CI rollup state from GraphQL's statusCheckRollup; null means the PR has no checks.
def ci_badge: if . == null then ""
  elif . == "SUCCESS" then " \u001b[38;2;80;250;123m✓\u001b[0m"
  elif IN("FAILURE", "ERROR") then " \u001b[38;2;255;85;85m✗\u001b[0m"
  else " \u001b[38;2;241;250;140m…\u001b[0m" end;

def review_badge: if review_icon == "" then "" else "\u001b[38;2;\(review_rgb)m\(review_icon)\u001b[0m " end;
