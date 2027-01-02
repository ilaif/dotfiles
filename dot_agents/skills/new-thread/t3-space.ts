import { spawn } from "node:child_process";
import { mkdirSync, openSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { localShell, type OpenSpace, problems } from "./space-lib.ts";
import { isProject, type ModelSelection, provider, showThread, t3 } from "./t3-lib.ts";

export function listT3Models(agent: string): string {
  return provider(agent)?.models.map((m) => `${m.slug}\t${m.name}`).join("\n") ?? "";
}

export function checkT3Space({ repo, agent, model, remoteControl }: { repo?: string; agent: string; model?: string; remoteControl: boolean }) {
  const found = provider(agent);
  if (model && found && !found.models.some((m) => m.slug === model)) problems.push(`${agent} has no model "${model}" in T3 Code: pick one from --list-models`);
  if (repo && !isProject(repo)) problems.push(`${repo} is not a T3 Code project: run \`t3 project add ${repo}\``);
  if (remoteControl) problems.push("--remote-control is for Herdr: T3 Code threads already open on other devices through their link; drop the flag");
}

export function openT3Space({ repo, base, slug, agent, model, task }: OpenSpace): string {
  const branch = freeBranch({ repo, slug });
  const selection = selectModel({ agent, model });
  const { threadId } = t3(
    [
      "thread", "start", repo, "-", "--title", slug, "--generate-title", "--worktree", `origin/${base}`, "--branch", branch,
      "--provider", selection.instanceId, "--model", selection.model,
      ...(selection.options ?? []).flatMap((o) => ["--option", `${o.id}=${o.value}`]),
    ],
    task,
  );
  // T3 Code makes the worktree in the background; the thread itself shows if that fails.
  const log = setupInBackground({ threadId, slug: branch });
  return `T3 Code · thread ${showThread(threadId).link} · branch ${branch} · ${agent} ${selection.model} · setup log ${log}`;
}

function setupInBackground({ threadId, slug }: { threadId: string; slug: string }): string {
  const dir = join(homedir(), ".local", "state", "new-thread");
  mkdirSync(dir, { recursive: true });
  const log = join(dir, `${slug.replaceAll("/", "-")}.log`);
  const out = openSync(log, "w");
  spawn(process.execPath, [join(import.meta.dirname, "t3-setup.ts"), threadId], { detached: true, stdio: ["ignore", out, out] }).unref();
  return log;
}

function freeBranch({ repo, slug }: { repo: string; slug: string }): string {
  for (let n = 1; ; n++) {
    const branch = n === 1 ? slug : `${slug}-${n}`;
    if (localShell.trySh("git", "-C", repo, "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`) === undefined) return branch;
  }
}

// Same agent as this thread: inherit its model and options. Another agent: its default model.
function selectModel({ agent, model }: { agent: string; model?: string }): ModelSelection {
  const { instanceId, models } = provider(agent)!;
  if (model) return { instanceId, model };
  const current: ModelSelection = t3(["thread", "configure", process.env.T3CODE_THREAD_ID!]);
  if (current.instanceId === instanceId) return current;
  return { instanceId, model: (models.find((m) => m.isDefault) ?? models[0]).slug };
}
