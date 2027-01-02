import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { type Machine, on } from "./herdr-lib.ts";
import { type OpenSpace, SETUP, sleep } from "./space-lib.ts";

type Herdr = ReturnType<typeof on>;

// One "<id>\t<label>" line per model the agent accepts for --model.
export function listHerdrModels({ agent, sh }: { agent: string; sh: Herdr["sh"] }): string {
  if (agent === "claude") {
    const aliases = ["fable", "opus", "opus[1m]", "sonnet", "haiku"].map((a) => `${a}\tlatest ${a}`).join("\n");
    const picker = sh("sh", "-c", `jq -r '.modelPicker.options[]? | "\\(.model)\\t\\(.label)"' "$HOME/.claude/settings.json"`);
    return [aliases, picker].filter(Boolean).join("\n");
  }
  if (agent === "codex") return sh("sh", "-c", `codex debug models | jq -r '.models[] | "\\(.slug)\\t\\(.display_name)"'`);
  if (agent === "opencode") return sh("opencode", "models");
  return `${agent} has no model list; pass the name the user gave`;
}

export function openHerdrSpace({ machine, remoteControl, ...space }: OpenSpace & { machine?: Machine; remoteControl: boolean }): string {
  const { herdr, trySh } = on(machine);
  const model = space.model ?? currentSessionModel(space.agent);
  const agentCommand = [space.agent, model && `--model ${model}`, remoteControl && "--remote-control"].filter(Boolean).join(" ");

  const created = createWorktree({ space, herdr, trySh });
  const workspaceId: string = created.workspace.workspace_id;
  const rootPane: string = created.root_pane.pane_id;
  const bottomPane: string = herdr(
    "pane", "split", rootPane, "--direction", "down", "--ratio", "0.9", "--cwd", created.path, "--no-focus",
  ).pane.pane_id;

  launchAgent({ herdr, rootPane, agentCommand, task: space.task, remoteControl });
  herdr("pane", "run", bottomPane, SETUP);
  return `${machine?.label ?? "Local"} · workspace ${created.slug} (${workspaceId}) · ${created.path} · branch ${created.slug} · ${agentCommand}`;
}

// A claude space inherits the launching Claude session's model unless --model names one,
// so a default saved by /model in some other session doesn't pick the model.
function currentSessionModel(agent: string): string | undefined {
  const sessionId = process.env.CLAUDE_CODE_SESSION_ID;
  if (agent !== "claude" || !sessionId) return undefined;
  const projects = join(homedir(), ".claude", "projects");
  const dir = readdirSync(projects).find((d) => existsSync(join(projects, d, `${sessionId}.jsonl`)));
  if (!dir) return undefined;
  const lines = readFileSync(join(projects, dir, `${sessionId}.jsonl`), "utf8").trimEnd().split("\n");
  for (const line of lines.reverse()) {
    const model = JSON.parse(line).message?.model;
    if (typeof model === "string" && model !== "<synthetic>") return model;
  }
  return undefined;
}

function createWorktree({ space: { repo, base, slug: wanted }, herdr, trySh }: { space: OpenSpace } & Pick<Herdr, "herdr" | "trySh">) {
  for (let n = 1; ; n++) {
    const slug = n === 1 ? wanted : `${wanted}-${n}`;
    const path = `${dirname(repo)}/${slug}`;
    const branchExisted = !!trySh("git", "-C", repo, "rev-parse", "--verify", "--quiet", `refs/heads/${slug}`);
    try {
      return { slug, path, ...herdr("worktree", "create", "--cwd", repo, "--branch", slug, "--base", base, "--path", path, "--label", slug, "--no-focus") };
    } catch (err) {
      // git creates the branch before checking out, so a failed create can leave a branch named for nothing.
      if (!branchExisted) {
        trySh("git", "-C", repo, "worktree", "prune");
        trySh("git", "-C", repo, "branch", "-D", slug);
      }
      const collision = /already (exists|used by worktree)/.test((err as { stderr: string }).stderr);
      if (collision && n < 5) continue;
      throw err;
    }
  }
}

function launchAgent({ herdr, rootPane, agentCommand, task, remoteControl }: {
  herdr: Herdr["herdr"]; rootPane: string; agentCommand: string; task: string; remoteControl: boolean;
}) {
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
  herdr("agent", "prompt", rootPane, task);
  if (!remoteControl) return;
  // Remote Control connects while the task is typed and can swallow its Enter.
  try {
    herdr("agent", "wait", rootPane, "--until", "working", "--timeout", "8000");
  } catch {
    herdr("agent", "send-keys", rootPane, "enter");
  }
}
