import type { on } from "../new-thread/herdr-lib.ts";
import { problems } from "../new-thread/space-lib.ts";
import { type CloseHost, matchOne } from "./close-host.ts";

export type Workspace = {
  workspace_id: string;
  label: string;
  agent_status: string;
  worktree?: { checkout_path: string; is_linked_worktree: boolean; repo_root: string };
};

export function herdrHost({ herdr, workspaces, names, currentId }: {
  herdr: ReturnType<typeof on>["herdr"]; workspaces: Workspace[]; names: string[]; currentId?: string;
}): CloseHost {
  const chosen = (names.length ? names : [currentId!]).flatMap((name) => {
    const found = matchOne({
      name,
      all: workspaces,
      keys: (w) => [w.label, w.workspace_id, w.worktree?.checkout_path, w.worktree?.checkout_path.split("/").pop()],
      describe: (w) => `${w.label} (${w.workspace_id})`,
      kind: "workspaces",
    });
    if ("match" in found) return [found.match];
    problems.push(found.problem);
    return [];
  });
  return {
    targets: chosen.map((w) => ({
      id: w.workspace_id,
      label: `${w.label} (${w.workspace_id})`,
      own: w.worktree?.is_linked_worktree ? { path: w.worktree.checkout_path, repo: w.worktree.repo_root } : undefined,
      busy: w.agent_status === "working" && w.workspace_id !== currentId,
      current: w.workspace_id === currentId,
    })),
    ledgerKey: "workspace_id",
    usedBy: (path) => {
      const other = workspaces.find((w) => w.worktree?.checkout_path === path && !chosen.includes(w));
      return other && `space ${other.label} (${other.workspace_id})`;
    },
    noWorktreeWarning: "main checkout or no worktree: the checkout stays, the workspace closes",
    close: (target) => herdr("workspace", "close", target.id),
    closeWhen: "after removal",
    closeLast: (target) => `herdr workspace close ${target.id}`,
  };
}
