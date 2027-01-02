// Usage: node t3-setup.ts <thread-id>
// Started in the background by t3-space.ts: T3 Code runs a project's setup script only for threads opened in the app.
import { execFileSync } from "node:child_process";
import { SETUP, sleep } from "./space-lib.ts";
import { showThread } from "./t3-lib.ts";

const threadId = process.argv[2];

for (let attempt = 1; attempt <= 120; attempt++) {
  const { worktreePath } = showThread(threadId);
  if (worktreePath) {
    execFileSync("sh", ["-c", SETUP], { cwd: worktreePath, stdio: "inherit" });
    process.exit(0);
  }
  sleep(1000);
}
throw new Error(`thread ${threadId} got no worktree within 2 minutes`);
