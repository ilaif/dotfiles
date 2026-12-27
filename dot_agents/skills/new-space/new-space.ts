// Usage: node new-space.ts --slug <slug> --task <task> [--agent claude] [--model <id>] [--machine <where>] [--repo <path>] [--remote-control]
//        node new-space.ts --list-models [--agent claude] [--machine <where>]
import { existsSync, readdirSync, readFileSync, statfsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { checkHerdr, failIfProblems, on, problems, resolveMachine, tryRun } from "./herdr-lib.ts";

const AGENTS = ["claude", "codex", "pi", "opencode", "omp"];

const { values: args } = parseArgs({
  options: {
    slug: { type: "string", default: "" },
    task: { type: "string", default: "" },
    agent: { type: "string", default: "claude" },
    "remote-control": { type: "boolean", default: false },
    model: { type: "string" },
    machine: { type: "string" },
    repo: { type: "string" },
    "list-models": { type: "boolean", default: false },
  },
});

function sleep(ms: number) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

if (!args["list-models"]) {
  if (!args.slug) problems.push("--slug is required");
  if (!args.task) problems.push("--task is required");
}
if (!AGENTS.includes(args.agent)) problems.push(`unknown agent "${args.agent}"; expected one of: ${AGENTS.join(", ")}`);
checkHerdr();
failIfProblems("new-space");

// A claude space inherits the launching Claude session's model unless --model names one,
// so a default saved by /model in some other session doesn't pick the model.
function currentSessionModel(): string | undefined {
  const sessionId = process.env.CLAUDE_CODE_SESSION_ID;
  if (args.agent !== "claude" || !sessionId) return undefined;
  const projects = join(homedir(), ".claude", "projects");
  const dir = readdirSync(projects).find(d => existsSync(join(projects, d, `${sessionId}.jsonl`)));
  if (!dir) return undefined;
  const lines = readFileSync(join(projects, dir, `${sessionId}.jsonl`), "utf8").trimEnd().split("\n");
  for (const line of lines.reverse()) {
    const model = JSON.parse(line).message?.model;
    if (typeof model === "string" && model !== "<synthetic>") return model;
  }
  return undefined;
}

const model = args.model ?? currentSessionModel();
const agentCommand = [args.agent, model && `--model ${model}`, args["remote-control"] && "--remote-control"].filter(Boolean).join(" ");

const machine = args.machine ? resolveMachine(args.machine) : undefined;
failIfProblems("new-space");

const { herdr, sh, trySh } = on(machine);

// One "<id>\t<label>" line per model the agent accepts for --model.
function listModels(): string {
  if (args.agent === "claude") {
    const aliases = ["fable", "opus", "opus[1m]", "sonnet", "haiku"].map((a) => `${a}\tlatest ${a}`).join("\n");
    const picker = sh("sh", "-c", `jq -r '.modelPicker.options[]? | "\\(.model)\\t\\(.label)"' "$HOME/.claude/settings.json"`);
    return [aliases, picker].filter(Boolean).join("\n");
  }
  if (args.agent === "codex") return sh("sh", "-c", `codex debug models | jq -r '.models[] | "\\(.slug)\\t\\(.display_name)"'`);
  if (args.agent === "opencode") return sh("opencode", "models");
  return `${args.agent} has no model list; pass the name the user gave`;
}

if (args["list-models"]) {
  console.log(listModels());
  process.exit(0);
}

function findRepo(): string | undefined {
  if (args.repo) return args.repo;
  if (machine) {
    const repo = herdr("workspace", "list").workspaces.find(
      (w: { worktree?: { is_linked_worktree: boolean } }) => w.worktree && !w.worktree.is_linked_worktree,
    )?.worktree.checkout_path;
    if (!repo) problems.push(`no Herdr workspace on ${machine.label} is a main git checkout; pass --repo <path>`);
    return repo;
  }
  const commonDir = trySh("git", "rev-parse", "--path-format=absolute", "--git-common-dir");
  if (!commonDir) problems.push(`${process.cwd()} is not inside a git repo; cd into one or pass --repo <path>`);
  return commonDir && dirname(commonDir);
}

const repo = findRepo();
if (repo) {
  const where = machine ? `${machine.label}:${repo}` : repo;
  if (!trySh("git", "-C", repo, "remote", "get-url", "origin")) problems.push(`${where} has no "origin" remote`);
  else if (!trySh("git", "-C", repo, "symbolic-ref", "--short", "refs/remotes/origin/HEAD")) {
    problems.push(`${where} has no origin/HEAD: run \`git -C ${repo} remote set-head origin --auto\``);
  }
}
if (!machine && !tryRun("which", [args.agent])) problems.push(`agent CLI "${args.agent}" not on PATH`);

/** A worktree with installed dependencies can take several GB; a full disk fails mid-checkout. */
const MIN_FREE_BYTES = 8 * 1024 ** 3;
if (!machine && repo) {
  const stats = statfsSync(dirname(repo));
  const free = stats.bavail * stats.bsize;
  if (free < MIN_FREE_BYTES) {
    problems.push(
      `only ${(free / 1024 ** 3).toFixed(1)} GB free beside ${repo} (need ${MIN_FREE_BYTES / 1024 ** 3} GB): remove stale worktrees (/cleanup-worktrees), then rerun`,
    );
  }
}
failIfProblems("new-space");

sh("git", "-C", repo!, "fetch", "origin");
const base = sh("git", "-C", repo!, "symbolic-ref", "--short", "refs/remotes/origin/HEAD").replace(/^origin\//, "");

function createWorktree() {
  for (let n = 1; ; n++) {
    const slug = n === 1 ? args.slug : `${args.slug}-${n}`;
    const path = `${dirname(repo!)}/${slug}`;
    const branchExisted = !!trySh("git", "-C", repo!, "rev-parse", "--verify", "--quiet", `refs/heads/${slug}`);
    try {
      return { slug, path, ...herdr("worktree", "create", "--cwd", repo!, "--branch", slug, "--base", base, "--path", path, "--label", slug, "--no-focus") };
    } catch (err) {
      // git creates the branch before checking out, so a failed create can leave a branch named for nothing.
      if (!branchExisted) {
        trySh("git", "-C", repo!, "worktree", "prune");
        trySh("git", "-C", repo!, "branch", "-D", slug);
      }
      const collision = /already (exists|used by worktree)/.test((err as { stderr: string }).stderr);
      if (collision && n < 5) continue;
      throw err;
    }
  }
}

const created = createWorktree();
const workspaceId: string = created.workspace.workspace_id;
const rootPane: string = created.root_pane.pane_id;

const bottomPane: string = herdr(
  "pane", "split", rootPane, "--direction", "down", "--ratio", "0.9", "--cwd", created.path, "--no-focus",
).pane.pane_id;

herdr("pane", "run", rootPane, agentCommand);
for (let attempt = 1; ; attempt++) {
  try {
    herdr("agent", "wait", rootPane, "--until", "idle", "--timeout", "60000");
    break;
  } catch (err) {
    if (attempt === 30) throw err;
    sleep(2000);
  }
}
herdr("agent", "prompt", rootPane, args.task);
if (args["remote-control"]) {
  // Remote Control connects while the task is typed and can swallow its Enter.
  try {
    herdr("agent", "wait", rootPane, "--until", "working", "--timeout", "8000");
  } catch {
    herdr("agent", "send-keys", rootPane, "enter");
  }
}

const setup = [
  "[ -f mise.toml ] && mise trust",
  "if [ -x scripts/setup-worktree.sh ]; then ./scripts/setup-worktree.sh </dev/null",
  `elif grep -q '"setup-worktree"' package.json 2>/dev/null; then mise x -- pnpm run setup-worktree --skip install,build </dev/null`,
  "fi",
].join("; ");
herdr("pane", "run", bottomPane, setup);

console.log(
  `${machine?.label ?? "Local"} · workspace ${created.slug} (${workspaceId}) · ${created.path} · branch ${created.slug} · ${agentCommand}`,
);
