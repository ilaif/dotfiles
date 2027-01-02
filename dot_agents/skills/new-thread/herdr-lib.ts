import { problems, run, tryRun } from "./space-lib.ts";

export type Machine = { id: string; label: string; target: string; session: string; enabled: boolean };

export function shellQuote(s: string) {
  return `'${s.replaceAll("'", `'"'"'`)}'`;
}

export function checkHerdr() {
  if (!tryRun("which", ["herdr"])) problems.push("herdr CLI not on PATH");
}

export function resolveMachine(where: string): Machine | undefined {
  const machines: Machine[] = JSON.parse(run("herdr", ["machine", "list", "--json"]));
  const matches = machines.filter(
    (m) => m.label === where || m.label.split("/").pop() === where || m.target.split(".").pop() === where,
  );
  if (matches.length === 0) {
    const saved = machines.map((m) => m.label).join(", ") || "none";
    problems.push(`no saved Herdr machine matches "${where}" (saved: ${saved}); save it (see ~/.claude/CLAUDE.local.md), then rerun`);
    return;
  }
  if (matches.length > 1) {
    problems.push(`"${where}" matches several machines (${matches.map((m) => m.label).join(", ")}); ask which, then rerun with its full label`);
    return;
  }
  const [machine] = matches;
  if (!machine.enabled) problems.push(`machine ${machine.label} is disabled: run \`herdr machine enable ${machine.label}\``);
  const [status] = JSON.parse(run("herdr", ["machine", "status", machine.label, "--json"]));
  if (status.status !== "reachable") {
    problems.push(
      `machine ${machine.label} is ${status.status}${status.error ? ` (${status.error})` : ""}: the user must run \`! herdr machine reconnect ${machine.label}\``,
    );
    return machine;
  }
  // `machine status` only proves ssh works; the saved session must also have a running server.
  if (!tryRun("herdr", ["--machine", machine.label, "workspace", "list"])) {
    const sessions = tryRun("ssh", [machine.target, "ls ~/.config/herdr/sessions"])?.split("\n").filter(Boolean) ?? [];
    const fix = sessions.length === 1
      ? `run \`herdr machine remove ${machine.id} && herdr machine add ${machine.target} --label ${machine.label} --remote-session ${sessions[0]}\``
      : `re-save it with \`herdr machine add ${machine.target} --label ${machine.label} --remote-session <session>\` after \`herdr machine remove ${machine.id}\``;
    problems.push(
      `machine ${machine.label} is saved for Herdr session "${machine.session}", but no server answers it (running sessions: ${sessions.join(", ") || "none"}): ${fix}`,
    );
  }
  return machine;
}

export function on(machine: Machine | undefined) {
  const machineFlag = machine ? ["--machine", machine.label] : [];
  const herdr = (...argv: string[]) => {
    const out = run("herdr", [...machineFlag, ...argv]);
    return out && JSON.parse(out).result;
  };
  const sh = (cmd: string, ...argv: string[]) =>
    machine ? run("ssh", [machine.target, [cmd, ...argv].map(shellQuote).join(" ")]) : run(cmd, argv);
  const trySh = (cmd: string, ...argv: string[]) => {
    try {
      return sh(cmd, ...argv);
    } catch {
      return undefined;
    }
  };
  return { herdr, sh, trySh };
}
