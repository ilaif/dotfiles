import json
import os
import subprocess

tab = os.environ.get("HERDR_TAB_ID")
if os.environ.get("HERDR_ENV") == "1" and tab:
    out = subprocess.run(["herdr", "tab", "get", tab], capture_output=True, text=True).stdout
    if out and json.loads(out)["result"]["tab"]["label"].isdigit():
        print(json.dumps({"hookSpecificOutput": {"hookEventName": "UserPromptSubmit", "additionalContext": f"This Herdr tab still has its default name. Before any other tool call, run `herdr tab rename {tab} <slug>`, where the slug is 2-4 lowercase kebab-case words naming the topic (e.g. `pr1759-grokbot-review`)."}}))
