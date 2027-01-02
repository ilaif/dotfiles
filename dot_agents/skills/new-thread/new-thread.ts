// Usage: node new-thread.ts --slug <slug> --task <task> [--agent claude] [--model <id>] [--machine <where>] [--repo <path>] [--remote-control]
//        node new-thread.ts --list-models [--agent claude] [--machine <where>]
import { statfsSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import { checkHerdr, on, resolveMachine } from "./herdr-lib.ts";
import { listHerdrModels, openHerdrSpace } from "./herdr-space.ts";
import { detectHost, failIfProblems, localShell, problems, tryRun } from "./space-lib.ts";
import { checkT3 } from "./t3-lib.ts";
import { checkT3Space, listT3Models, openT3Space } from "./t3-space.ts";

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

if (!args["list-models"]) {
  if (!args.slug) problems.push("--slug is required");
  if (!args.task) problems.push("--task is required");
}
if (!AGENTS.includes(args.agent)) problems.push(`unknown agent "${args.agent}"; expected one of: ${AGENTS.join(", ")}`);
const host = detectHost();
if (host === "t3") checkT3();
if (host === "herdr") checkHerdr();
if (host === "t3" && args.machine) problems.push(`--machine opens a space on a Herdr machine, and this is a T3 Code thread: see "Another machine" in SKILL.md`);
failIfProblems("new-thread");

const machine = args.machine ? resolveMachine(args.machine) : undefined;
failIfProblems("new-thread");

const { sh, trySh } = machine ? on(machine) : localShell;

if (args["list-models"]) {
  const models = host === "t3" ? listT3Models(args.agent) : listHerdrModels({ agent: args.agent, sh });
  failIfProblems("new-thread");
  console.log(models);
  process.exit(0);
}

function findRepo(): string | undefined {
  if (args.repo) return args.repo;
  if (machine) {
    const repo = on(machine).herdr("workspace", "list").workspaces.find(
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
if (host === "t3") checkT3Space({ repo, agent: args.agent, model: args.model, remoteControl: args["remote-control"] });
else if (!machine && !tryRun("which", [args.agent])) problems.push(`agent CLI "${args.agent}" not on PATH`);

/** Opening a space only checks out files and never installs dependencies, so even a large repo takes well under 1 GB. A full disk fails mid-checkout. */
const MIN_FREE_BYTES = 1024 ** 3;
if (!machine && repo) {
  const stats = statfsSync(dirname(repo));
  const free = stats.bavail * stats.bsize;
  if (free < MIN_FREE_BYTES) {
    problems.push(
      `only ${(free / 1024 ** 3).toFixed(1)} GB free beside ${repo} (need ${MIN_FREE_BYTES / 1024 ** 3} GB): remove stale worktrees (/cleanup-worktrees), then rerun`,
    );
  }
}
failIfProblems("new-thread");

const base = sh("git", "-C", repo!, "symbolic-ref", "--short", "refs/remotes/origin/HEAD").replace(/^origin\//, "");
sh("git", "-C", repo!, "fetch", "origin", base);
const space = { repo: repo!, base, slug: args.slug, agent: args.agent, model: args.model, task: args.task };

console.log(host === "t3" ? openT3Space(space) : openHerdrSpace({ ...space, machine, remoteControl: args["remote-control"] }));
