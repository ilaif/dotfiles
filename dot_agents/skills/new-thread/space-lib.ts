import { execFileSync } from "node:child_process";

export function run(cmd: string, argv: string[], input?: string): string {
  return execFileSync(cmd, argv, {
    encoding: "utf8",
    input,
    stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
    maxBuffer: 64 * 1024 ** 2,
  }).trim();
}

export function tryRun(cmd: string, argv: string[]): string | undefined {
  try {
    return run(cmd, argv);
  } catch {
    return undefined;
  }
}

export type Shell = {
  sh: (cmd: string, ...argv: string[]) => string;
  trySh: (cmd: string, ...argv: string[]) => string | undefined;
};

export const localShell: Shell = {
  sh: (cmd, ...argv) => run(cmd, argv),
  trySh: (cmd, ...argv) => tryRun(cmd, argv),
};

// Preflight reports every missing prerequisite at once, so one rerun fixes them all.
export const problems: string[] = [];

export function failIfProblems(script: string) {
  if (!problems.length) return;
  console.error(`${script} preflight failed:\n${problems.map((p) => `- ${p}`).join("\n")}`);
  process.exit(1);
}

export type Host = "t3" | "herdr";

export function detectHost(): Host | undefined {
  // T3 Code first: when the app is opened from a Herdr pane, its threads inherit HERDR_ENV.
  if (process.env.T3CODE_THREAD_ID) return "t3";
  if (process.env.HERDR_ENV === "1") return "herdr";
  problems.push("not inside T3 Code or Herdr (neither T3CODE_THREAD_ID nor HERDR_ENV=1 is set): run from a T3 Code thread or a Herdr pane");
}

export type OpenSpace = { repo: string; base: string; slug: string; agent: string; model?: string; task: string };

export function sleep(ms: number) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

// Run in a new worktree. The folders setup copies from the main checkout are cloned first (APFS, macOS only),
// so copying a big build cache takes almost no disk.
export const SETUP = [
  `main=$(git worktree list --porcelain | sed -n '1s/^worktree //p')`,
  `for entry in $(grep -v '^#' .worktreeinclude 2>/dev/null); do entry=\${entry%/}; [ -d "$main/$entry" ] && [ ! -e "$entry" ] && mkdir -p "$(dirname "$entry")" && cp -cRp "$main/$entry" "$entry" 2>/dev/null; done`,
  "[ -f mise.toml ] && mise trust",
  "if [ -x scripts/setup-worktree.sh ]; then ./scripts/setup-worktree.sh </dev/null",
  `elif grep -q '"setup-worktree"' package.json 2>/dev/null; then mise x -- pnpm run setup-worktree --skip install,build </dev/null`,
  "fi",
].join("; ");
