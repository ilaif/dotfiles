export type Worktree = { path: string; repo: string };
export type Target = { id: string; label: string; own?: Worktree; busy: boolean; current: boolean };

/** What close-thread needs from the app the spaces live in. */
export type CloseHost = {
  targets: Target[];
  /** Ledger field that names the space a worktree was created from. */
  ledgerKey: "workspace_id" | "thread_id";
  /** Another open space that uses this worktree, described for the report. */
  usedBy: (path: string) => string | undefined;
  /** Shown when closing a space that has no worktree of its own; absent when that close is easy to undo. */
  noWorktreeWarning?: string;
  close: (target: Target) => void;
  closeWhen: "before removal" | "after removal";
  closeLast: (target: Target) => string;
};

export function matchOne<T>({ name, all, keys, describe, kind }: {
  name: string; all: T[]; keys: (item: T) => (string | null | undefined)[]; describe: (item: T) => string; kind: string;
}): { match: T } | { problem: string } {
  const matches = all.filter((item) => keys(item).includes(name));
  if (matches.length === 1) return { match: matches[0] };
  const candidates = (matches.length ? matches : all).map(describe).join(", ");
  return { problem: `"${name}" matches ${matches.length ? "several" : "no"} ${kind}; candidates: ${candidates}` };
}
