import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { promisify } from "node:util";
import { problems, run, tryRun } from "./space-lib.ts";

const CLI = process.env.T3CODE_CLI_PATH ?? "t3";
const T3_HOME = process.env.T3CODE_HOME ?? join(homedir(), ".t3");

export type Thread = {
  threadId: string;
  title: string;
  link: string;
  status: string;
  settled: boolean;
  branch: string | null;
  worktreePath: string | null;
};
export type ModelSelection = { instanceId: string; model: string; options?: { id: string; value: string | boolean }[] };
type Provider = { instanceId: string; enabled: boolean; models: { slug: string; name: string; isDefault?: boolean | null }[] };

export function t3(argv: string[], input?: string) {
  return JSON.parse(run(CLI, [...argv, "--json"], input));
}

export function checkT3() {
  if (!tryRun(CLI, ["--version"])) problems.push(`the t3 CLI (${CLI}) doesn't run: open T3 Code once to repair it`);
}

export function showThread(threadId: string): Thread {
  return t3(["thread", "show", threadId, "--messages", "0"]).thread;
}

// The CLI lists threads one project at a time and can't list projects, so their ids come from T3 Code's database.
function projectIds(): string[] {
  const db = new DatabaseSync(join(T3_HOME, "userdata", "statev2.sqlite"), { readOnly: true });
  const rows = db.prepare("SELECT project_id FROM projection_projects WHERE deleted_at IS NULL").all();
  db.close();
  return rows.map((row) => String(row.project_id));
}

// `thread list` leaves out the branch and worktree, so each open thread is read on its own.
export async function openThreads(): Promise<Thread[]> {
  const json = async (...argv: string[]) =>
    JSON.parse((await promisify(execFile)(CLI, [...argv, "--json"], { maxBuffer: 64 * 1024 ** 2 })).stdout);
  const listed: Thread[] = (await Promise.all(projectIds().map((id) => json("thread", "list", "--project", id)))).flat();
  return Promise.all(listed.filter((t) => !t.settled).map(async (t) => (await json("thread", "show", t.threadId, "--messages", "0")).thread));
}

export function isProject(repo: string) {
  return tryRun(CLI, ["thread", "list", "--project", repo, "--json"]) !== undefined;
}

// T3 Code's own cache of each provider's model list; the CLI has no command for it.
export function provider(agent: string): Provider | undefined {
  const file = join(T3_HOME, "caches", `${agent === "claude" ? "claudeAgent" : agent}.json`);
  const found: Provider | undefined = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined;
  if (found?.enabled) return found;
  problems.push(`agent "${agent}" is not enabled in T3 Code: the user can enable it in Settings > Providers`);
}
