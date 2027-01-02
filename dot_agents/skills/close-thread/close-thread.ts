// Usage: node close-thread.ts [--machine <where>] [--force] [--dry-run] [<space> ...]
// Exit 1: preflight problems. Exit 2: something would be lost; confirm, then rerun with --force.
import { parseArgs } from "node:util";
import { checkHerdr, on, resolveMachine } from "../new-thread/herdr-lib.ts";
import { detectHost, failIfProblems, localShell, problems, run } from "../new-thread/space-lib.ts";
import { checkT3 } from "../new-thread/t3-lib.ts";
import type { Target, Worktree } from "./close-host.ts";
import { herdrHost, type Workspace } from "./herdr-close.ts";
import { t3Host } from "./t3-close.ts";

const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    machine: { type: "string" },
    force: { type: "boolean", default: false },
    "dry-run": { type: "boolean", default: false },
  },
});

const app = detectHost();
if (app === "t3") checkT3();
if (app === "herdr") checkHerdr();
if (app === "t3" && args.machine) problems.push("--machine names a Herdr machine, and this is a T3 Code thread: close that space from Herdr");
failIfProblems("close-thread");

const machine = args.machine ? resolveMachine(args.machine) : undefined;
if (machine && !positionals.length) problems.push("a remote close needs the space name; the current workspace is local");
failIfProblems("close-thread");

const { sh, trySh } = machine ? on(machine) : localShell;
const workspaces: Workspace[] = app === "herdr" ? on(machine).herdr("workspace", "list").workspaces : [];
const host = app === "t3"
  ? await t3Host({ names: positionals, currentId: process.env.T3CODE_THREAD_ID! })
  : herdrHost({ herdr: on(machine).herdr, workspaces, names: positionals, currentId: machine ? undefined : process.env.HERDR_WORKSPACE_ID });
failIfProblems("close-thread");

// Appended by the claude-prs hook (hook.sh) on the machine the sessions run on.
const ledger: (Worktree & { workspace_id?: string; thread_id?: string })[] = sh(
  "sh", "-c", 'cat "${CLAUDE_PRS_STATE_DIR:-$HOME/.local/state/claude-prs}/worktrees.jsonl" 2>/dev/null || true',
)
  .split("\n")
  .filter(Boolean)
  .map((line) => JSON.parse(line)); // no-smell: our own hook writes it, and this script has no dependencies
// A path created again later belongs to the space that created it last.
const creatorByPath = new Map(ledger.map((entry) => [entry.path, entry]));

const spaces = host.targets.map((target) => {
  const created = [...creatorByPath.values()].filter(
    (entry) => entry[host.ledgerKey] === target.id && entry.path !== target.own?.path && trySh("test", "-e", `${entry.path}/.git`) !== undefined,
  );
  const all = [...(target.own ? [target.own] : []), ...created];
  return {
    target,
    worktrees: all.filter((t) => !host.usedBy(t.path)).map(inspectWorktree),
    leftOpen: all.flatMap((t) => host.usedBy(t.path) ?? []),
  };
});
type Space = (typeof spaces)[number];

function inspectWorktree({ path, repo }: Worktree) {
  const status = sh("git", "-C", path, "status", "--porcelain");
  return {
    path,
    repo,
    branch: sh("git", "-C", path, "branch", "--show-current"),
    status,
    dirty: status
      .split("\n")
      .filter((line) => line.trim() && !/\.lock$|^\.mise\//.test(line.slice(3)))
      .join("\n"),
    unpushed: sh("git", "-C", path, "log", "--oneline", "HEAD", "--not", "--remotes"),
  };
}

const warning = ({ own }: Target) => (own ? undefined : host.noWorktreeWarning);
const risky = spaces.filter((s) => s.worktrees.some((t) => t.dirty || t.unpushed) || s.target.busy || warning(s.target));
if (risky.length && !args.force) {
  console.error("close-thread needs confirmation:");
  for (const { target, worktrees } of risky) {
    console.error(`- ${target.label}`);
    if (warning(target)) console.error(`  ${warning(target)}`);
    if (target.busy) console.error("  agent is working");
    for (const t of worktrees) {
      console.error(`  removes ${t.path} (${t.branch || "detached"})`);
      if (t.dirty) console.error(`    dirty files:\n${t.dirty.replace(/^/gm, "      ")}`);
      if (t.unpushed) console.error(`    unpushed commits:\n${t.unpushed.replace(/^/gm, "      ")}`);
    }
  }
  console.error("Ask the user; on yes, rerun with --force.");
  process.exit(2);
}

if (args["dry-run"]) {
  for (const s of spaces) {
    console.log(`would close ${s.target.label}`);
    for (const t of s.worktrees) console.log(`  would remove ${t.path} · branch ${t.branch || "none"}`);
    reportLeftOpen(s);
  }
  process.exit(0);
}

function ancestry() {
  const pids = new Set<string>();
  for (let pid = String(process.pid); pid !== "1" && pid !== "0"; pid = run("ps", ["-o", "ppid=", "-p", pid]).trim()) {
    pids.add(pid);
  }
  return pids;
}

const skip = machine ? new Set<string>() : ancestry();

function stopProcesses(path: string) {
  const pids = sh("ps", "-axo", "pid=,command=")
    .split("\n")
    // The next character rules out a sibling whose name starts with this one's (foo, foo-2).
    .filter((line) => line.split(path).slice(1).some((rest) => !/^[\w.-]/.test(rest)))
    .map((line) => line.trim().split(/\s+/)[0])
    .filter((pid) => !skip.has(pid));
  if (pids.length) sh("kill", "-TERM", ...pids);
}

function removeWorktree({ path, repo, branch, status, dirty }: ReturnType<typeof inspectWorktree>) {
  stopProcesses(path);
  try {
    sh("git", "-C", repo, "worktree", "remove", ...(args.force || (status && !dirty) ? ["--force"] : []), path);
  } catch (err) {
    if (sh("git", "-C", repo, "worktree", "list", "--porcelain").split("\n").includes(`worktree ${path}`)) throw err;
    sh("git", "-C", repo, "worktree", "prune");
  }
  if (branch) sh("git", "-C", repo, "branch", "-D", branch);
  console.log(`  removed ${path} · deleted branch ${branch || "none"}`);
}

function reportLeftOpen({ leftOpen }: Space) {
  for (const other of leftOpen) console.log(`  left open: ${other} still uses its worktree`);
}

for (const s of spaces) {
  if (!s.target.current && host.closeWhen === "before removal") host.close(s.target);
  console.log(`closed ${s.target.label}`);
  s.worktrees.forEach(removeWorktree);
  reportLeftOpen(s);
  if (!s.target.current && host.closeWhen === "after removal") host.close(s.target);
}

const current = spaces.find((s) => s.target.current);
if (current) console.log(`CLOSE LAST (ends this session): ${host.closeLast(current.target)}`);

if (machine) {
  const closed = new Set(spaces.map((s) => s.target.id));
  const remaining = workspaces.filter((w) => !closed.has(w.workspace_id) && w.worktree?.is_linked_worktree);
  if (!remaining.length) console.log(`LAST SPACE on ${machine.label}: ask whether to keep, stop, or delete the remote workspace`);
}
