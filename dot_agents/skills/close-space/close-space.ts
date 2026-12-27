// Usage: node close-space.ts [--machine <where>] [--force] [--dry-run] [<space> ...]
// Exit 1: preflight problems. Exit 2: something would be lost; confirm, then rerun with --force.
import { parseArgs } from "node:util";
import { checkHerdr, failIfProblems, on, problems, resolveMachine, run } from "../new-space/herdr-lib.ts";

const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    machine: { type: "string" },
    force: { type: "boolean", default: false },
    "dry-run": { type: "boolean", default: false },
  },
});

type Workspace = {
  workspace_id: string;
  label: string;
  agent_status: string;
  worktree?: { checkout_path: string; is_linked_worktree: boolean; repo_root: string };
};

checkHerdr();
failIfProblems("close-space");

const machine = args.machine ? resolveMachine(args.machine) : undefined;
if (machine && !positionals.length) problems.push("a remote close needs the space name; the current workspace is local");
failIfProblems("close-space");

const { herdr, sh, trySh } = on(machine);
const workspaces: Workspace[] = herdr("workspace", "list").workspaces;
const currentId = machine ? undefined : process.env.HERDR_WORKSPACE_ID;

function resolve(name: string): Workspace | undefined {
  const matches = workspaces.filter(
    (w) =>
      w.label === name ||
      w.workspace_id === name ||
      w.worktree?.checkout_path === name ||
      w.worktree?.checkout_path.split("/").pop() === name,
  );
  if (matches.length === 1) return matches[0];
  const candidates = (matches.length ? matches : workspaces).map((w) => `${w.label} (${w.workspace_id})`).join(", ");
  problems.push(`"${name}" matches ${matches.length ? "several" : "no"} workspaces; candidates: ${candidates}`);
}

const targets = (positionals.length ? positionals : [currentId!]).map(resolve);
failIfProblems("close-space");

type Worktree = { path: string; repo: string };

// Appended by the claude-prs Herdr plugin (hook.sh) on the machine the sessions run on.
const createdWorktrees: (Worktree & { workspace_id: string })[] = sh(
  "sh", "-c", 'cat "${CLAUDE_PRS_STATE_DIR:-$HOME/.local/state/claude-prs}/worktrees.jsonl" 2>/dev/null || true',
)
  .split("\n")
  .filter(Boolean)
  .map((line) => JSON.parse(line)); // no-smell: our own hook writes it, and this script has no dependencies
// A path created again later belongs to the space that created it last.
const creatorByPath = new Map(createdWorktrees.map((entry) => [entry.path, entry]));
const workspaceByPath = new Map(workspaces.map((w) => [w.worktree?.checkout_path, w]));

const spaces = targets.map((w) => {
  const wt = w!.worktree?.is_linked_worktree ? w!.worktree : undefined;
  const created = [...creatorByPath.values()].filter(
    (entry) => entry.workspace_id === w!.workspace_id && trySh("test", "-e", `${entry.path}/.git`) !== undefined,
  );
  const own = wt ? [{ path: wt.checkout_path, repo: wt.repo_root }] : [];
  return {
    workspace: w!,
    wt,
    worktrees: [...own, ...created.filter((entry) => !workspaceByPath.has(entry.path))].map(inspectWorktree),
    // Worktrees opened as their own workspace (new-space) are closed on their own.
    openElsewhere: created.flatMap((entry) => workspaceByPath.get(entry.path) ?? []).filter((other) => !targets.includes(other)),
  };
});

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

const agentBusy = (s: (typeof spaces)[number]) =>
  s.workspace.agent_status === "working" && s.workspace.workspace_id !== currentId;
const atRisk = (s: (typeof spaces)[number]) => s.worktrees.filter((t) => t.dirty || t.unpushed);
const risky = spaces.filter((s) => atRisk(s).length || agentBusy(s) || !s.wt);
if (risky.length && !args.force) {
  console.error("close-space needs confirmation:");
  for (const s of risky) {
    console.error(`- ${s.workspace.label} (${s.workspace.workspace_id})`);
    if (!s.wt) console.error("  main checkout or no worktree: the checkout stays, the workspace closes");
    if (agentBusy(s)) console.error("  agent is working");
    for (const t of s.worktrees) {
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
    console.log(`would close ${s.workspace.label} (${s.workspace.workspace_id})`);
    for (const t of s.worktrees) console.log(`  would remove ${t.path} · branch ${t.branch || "none"}`);
    reportOpenElsewhere(s);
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

function reportOpenElsewhere(s: (typeof spaces)[number]) {
  for (const w of s.openElsewhere) console.log(`  left open: space ${w.label} (${w.workspace_id}), created from this one`);
}

let closeLast: string | undefined;
for (const s of spaces) {
  console.log(`closed ${s.workspace.label} (${s.workspace.workspace_id})`);
  s.worktrees.forEach(removeWorktree);
  reportOpenElsewhere(s);
  if (s.workspace.workspace_id === currentId) closeLast = s.workspace.workspace_id;
  else herdr("workspace", "close", s.workspace.workspace_id);
}

if (closeLast) console.log(`CLOSE LAST (ends this session): herdr workspace close ${closeLast}`);

if (machine) {
  const closed = new Set(spaces.map((s) => s.workspace.workspace_id));
  const remaining = workspaces.filter((w) => !closed.has(w.workspace_id) && w.worktree?.is_linked_worktree);
  if (!remaining.length) console.log(`LAST SPACE on ${machine.label}: ask whether to keep, stop, or delete the remote workspace`);
}
