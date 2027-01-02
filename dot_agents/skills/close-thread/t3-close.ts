import { dirname } from "node:path";
import { localShell, problems } from "../new-thread/space-lib.ts";
import { openThreads, showThread, t3, type Thread } from "../new-thread/t3-lib.ts";
import { type CloseHost, matchOne, type Worktree } from "./close-host.ts";

export async function t3Host({ names, currentId }: { names: string[]; currentId: string }): Promise<CloseHost> {
  const current = showThread(currentId);
  const threads = await openThreads();
  const chosen = names.length ? names.flatMap((name) => findThread({ name, threads })) : [current];
  const chosenIds = new Set(chosen.map((t) => t.threadId));
  // T3 Code refuses to settle a running thread, and its CLI can't stop one.
  for (const t of chosen) {
    if (t.threadId !== currentId && isActive(t)) problems.push(`thread "${t.title}" is ${t.status}: stop it in T3 Code (${t.link}), then rerun`);
  }
  return {
    targets: chosen.map((t) => ({
      id: t.threadId,
      label: `${t.title} (${t.link})`,
      own: linkedWorktree(t.worktreePath),
      busy: false,
      current: t.threadId === currentId,
    })),
    ledgerKey: "thread_id",
    usedBy: (path) => {
      const other = threads.find((t) => t.worktreePath === path && !chosenIds.has(t.threadId));
      return other && `thread ${other.title} (${other.link})`;
    },
    close: (target) => t3(["thread", "settle", target.id]),
    closeWhen: "before removal",
    closeLast: (target) => `t3_thread_organize action "settle" on this thread (${target.id})`,
  };
}

function findThread({ name, threads }: { name: string; threads: Thread[] }): Thread[] {
  const found = matchOne({
    name,
    all: threads,
    keys: (t) => [t.threadId, t.link, t.title, t.branch, t.worktreePath, t.worktreePath?.split("/").pop()],
    describe: (t) => `${t.title} (branch ${t.branch ?? "none"}, ${t.threadId})`,
    kind: "open threads",
  });
  if ("match" in found) return [found.match];
  problems.push(found.problem);
  return [];
}

function isActive({ status }: Thread) {
  return ["preparing", "queued", "starting", "running", "waiting"].includes(status);
}

/** Nothing when the path is a main checkout, or when T3 Code's own cleanup already removed the worktree. */
function linkedWorktree(path: string | null): Worktree | undefined {
  const dirs = path && localShell.trySh("git", "-C", path, "rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir");
  if (!path || !dirs) return undefined;
  const [gitDir, commonDir] = dirs.split("\n");
  return gitDir === commonDir ? undefined : { path, repo: dirname(commonDir) };
}
