# Claude Code hook (PreToolUse: Bash, Monitor): refuses commands that wait on a PR. The claude-prs poller already
# watches every PR of the session and wakes it. Loops that read several PRs once, and waits on `gh run`
# (main has no PR to watch), pass.
import json
import re
import sys

command = json.load(sys.stdin)["tool_input"].get("command", "")
reads_pr = re.search(r"\bgh\s+pr\s+(view|checks|list|status)\b|\bgh\s+api\b.*pull", command, re.IGNORECASE | re.DOTALL)
waits = re.search(r"(^|[;&|(\n]|\bdo|\bthen)\s*sleep\s", command)
watches = re.search(r"\bgh\s+pr\s+checks\b[^;&|\n]*\s--watch\b", command)
if watches or (reads_pr and waits):
    print(json.dumps({"hookSpecificOutput": {
        "hookEventName": "PreToolUse",
        "permissionDecision": "deny",
        "permissionDecisionReason": "Never poll GitHub for PR state. End your turn: PR events (new thread, failed CI, conflict, approval, ready to merge) wake this session. To read the state once, drop the sleep or --watch.",
    }}))
