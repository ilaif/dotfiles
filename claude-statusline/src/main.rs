//! Claude Code status line. Reads the session JSON on stdin and local files only: no network, no login token.
//! PR state comes from the claude-prs poller (~/.config/herdr/plugins/claude-prs/poll.sh).

use serde_json::{json, Value};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{SystemTime, UNIX_EPOCH};

const CYAN: &str = "6;152;154";
const MAGENTA: &str = "117;80;123";
const GRAY: &str = "85;87;83";
const BLUE: &str = "52;101;164";
const GREEN: &str = "78;154;6";
const YELLOW: &str = "196;160;0";

fn main() {
    let mut input = String::new();
    std::io::stdin().read_to_string(&mut input).expect("read stdin");
    let session: Value = serde_json::from_str(&input).expect("status line JSON on stdin");
    let home = PathBuf::from(std::env::var_os("HOME").expect("HOME"));
    let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs() as i64;

    let session_id = session["session_id"].as_str().unwrap_or("");
    let cwd = session["workspace"]["current_dir"].as_str().or(session["cwd"].as_str()).unwrap_or(".");
    let git = git(cwd);
    let route = route(&session, session_id, &home);
    let limits = shared_limits(&session["rate_limits"], &home, now);

    let lines = [
        vec![
            session["model"]["display_name"].as_str().map(|m| paint(CYAN, &format!("Model: {m}"))),
            router_proxied().then(|| route_label(&route)),
            session["effort"]["level"].as_str().map(|e| paint(MAGENTA, &format!("Thinking: {e}"))),
            Some(paint(GRAY, &format!("Ctx: {}", tokens(session["context_window"]["total_input_tokens"].as_f64().unwrap_or(0.0))))),
            git.as_ref().filter(|g| !g.changes.is_empty()).map(|g| paint(YELLOW, &g.changes)),
            prs(session_id, &home),
        ],
        vec![
            Some(paint(BLUE, &format!("cwd: {cwd}"))),
            Some(paint(MAGENTA, &format!("⎇ {}", git.as_ref().map_or("no git", |g| &g.branch)))),
        ],
        vec![
            percent(&limits["five_hour"]).map(|p| paint(CYAN, &format!("5h: {p:.1}%"))),
            limits["five_hour"]["resets_at"].as_i64().map(|t| paint(GREEN, &format!("Reset: {}", duration(t - now)))),
            percent(&limits["seven_day"]).map(|p| paint(YELLOW, &format!("Weekly: {p:.1}%"))),
            limits["seven_day"]["resets_at"].as_i64().map(|t| paint(GREEN, &format!("Weekly Reset: {}", duration(t - now)))),
            overage(&route, &session, &limits, &input, &home),
        ],
    ];

    let out: Vec<String> = lines
        .into_iter()
        .map(|line| line.into_iter().flatten().collect::<Vec<_>>())
        .filter(|line| !line.is_empty())
        // The leading reset keeps Claude Code from trimming the line's first space.
        .map(|line| format!("\x1b[0m {}", line.join("  ")))
        .collect();
    println!("{}", out.join("\n"));
}

fn paint(rgb: &str, text: &str) -> String {
    format!("\x1b[38;2;{rgb}m{text}\x1b[0m")
}

fn tokens(n: f64) -> String {
    match n {
        n if n >= 1e6 => format!("{:.1}M", n / 1e6),
        n if n >= 1e3 => format!("{:.1}k", n / 1e3),
        n => format!("{n}"),
    }
}

fn duration(seconds: i64) -> String {
    let minutes = seconds / 60;
    let (d, h, m) = (minutes / 1440, minutes / 60 % 24, minutes % 60);
    let parts: String = [(d, "d"), (h, "h"), (m, "m")].iter().filter(|(n, _)| *n > 0).map(|(n, u)| format!("{n}{u}")).collect();
    if parts.is_empty() { "0m".into() } else { parts }
}

struct Git {
    branch: String,
    /// `!` conflicts, `+` staged, `*` unstaged, `?` untracked.
    changes: String,
}

fn git(cwd: &str) -> Option<Git> {
    let out = Command::new("git")
        .args(["--no-optional-locks", "-C", cwd, "status", "--porcelain=v2", "--branch"])
        .stderr(Stdio::null())
        .output()
        .ok()
        .filter(|o| o.status.success())?;
    Some(parse_git(&String::from_utf8_lossy(&out.stdout)))
}

fn parse_git(status: &str) -> Git {
    let (mut branch, mut oid) = ("", "");
    let (mut conflict, mut staged, mut unstaged, mut untracked) = (false, false, false, false);
    for line in status.lines() {
        if let Some(b) = line.strip_prefix("# branch.head ") {
            branch = b;
        } else if let Some(o) = line.strip_prefix("# branch.oid ") {
            oid = o;
        } else if line.starts_with("u ") {
            conflict = true;
        } else if line.starts_with("? ") {
            untracked = true;
        } else if line.starts_with("1 ") || line.starts_with("2 ") {
            staged |= line.as_bytes()[2] != b'.';
            unstaged |= line.as_bytes()[3] != b'.';
        }
    }
    let branch = if branch == "(detached)" { &oid[..oid.len().min(8)] } else { branch };
    let changes = [(conflict, '!'), (staged, '+'), (unstaged, '*'), (untracked, '?')];
    Git { branch: branch.into(), changes: changes.iter().filter(|(on, _)| *on).map(|(_, c)| c).collect() }
}

fn read_json(path: &Path) -> Option<Value> {
    serde_json::from_slice(&std::fs::read(path).ok()?).ok()
}

/// The session's open and draft PRs as links: review icon, PR colored by state, CI mark. Same look as claude-prs' review.jq.
fn prs(session_id: &str, home: &Path) -> Option<String> {
    let state_dir = std::env::var_os("CLAUDE_PRS_STATE_DIR").map_or_else(|| home.join(".local/state/claude-prs"), PathBuf::from);
    let state = read_json(&state_dir.join(format!("{session_id}.json")))?;
    let links: Vec<String> = state["prs"].as_array()?.iter().filter_map(pr).collect();
    (!links.is_empty()).then(|| links.join(" "))
}

fn pr(pr: &Value) -> Option<String> {
    let color = match pr["state"].as_str() {
        Some("MERGED" | "CLOSED") => return None,
        Some("OPEN") => "80;250;123",
        Some("DRAFT") => "98;114;164",
        _ => "248;248;242",
    };
    let review = match pr["review"].as_str() {
        Some("NONE") => paint("98;114;164", "○") + " ",
        Some("REQUESTED") => paint("241;250;140", "◐") + " ",
        Some("COMMENTED") => paint("255;184;108", "◆") + " ",
        Some("CHANGES") => paint("255;85;85", "◆") + " ",
        Some("APPROVED_BLOCKED") => paint("80;250;123", "◕") + " ",
        Some("APPROVED" | "READY") => paint("80;250;123", "●") + " ",
        _ => String::new(),
    };
    let ci = match pr["ci"].as_str() {
        None => String::new(),
        Some("SUCCESS") => " ".to_string() + &paint("80;250;123", "✓"),
        Some("FAILURE" | "ERROR") => " ".to_string() + &paint("255;85;85", "✗"),
        Some(_) => " ".to_string() + &paint("241;250;140", "…"),
    };
    let label = format!("{}#{}", pr["repo"].as_str()?, pr["number"]);
    let link = format!("\x1b]8;;{}\x1b\\{label}\x1b]8;;\x1b\\", pr["url"].as_str()?);
    Some(format!("{review}{}{ci}", paint(color, &link)))
}

fn percent(window: &Value) -> Option<f64> {
    window["used_percentage"].as_f64()
}

/// Rate limits are per account, but an idle session keeps repeating the ones from its last reply. Each render adds its own
/// to a file shared by every session of this Claude config dir and shows the newest known.
fn shared_limits(own: &Value, home: &Path, now: i64) -> Value {
    let config_dir = std::env::var_os("CLAUDE_CONFIG_DIR").map_or_else(|| home.join(".claude"), PathBuf::from);
    let file = config_dir.join("statusline-limits.json");
    let shared = read_json(&file).unwrap_or(Value::Null);
    let merged = json!({
        "five_hour": newest(&own["five_hour"], &shared["five_hour"], now),
        "seven_day": newest(&own["seven_day"], &shared["seven_day"], now),
    });
    if merged != shared {
        let tmp = file.with_extension(format!("{}.tmp", std::process::id()));
        if std::fs::write(&tmp, merged.to_string()).is_ok() {
            let _ = std::fs::rename(&tmp, &file);
        }
    }
    merged
}

/// The window that resets later; within one window usage only grows, so the higher percentage is the newer one.
fn newest(a: &Value, b: &Value, now: i64) -> Value {
    let rank = |w: &Value| (w["resets_at"].as_i64().unwrap_or(0), percent(w).unwrap_or(0.0));
    let best = if rank(a) >= rank(b) { a } else { b };
    if rank(best).0 > now { best.clone() } else { Value::Null }
}

fn router_proxied() -> bool {
    std::env::var("HTTPS_PROXY").is_ok_and(|p| p.contains("127.0.0.1:8787"))
}

/// Which backend claude-act-router serves this session from.
fn route(session: &Value, session_id: &str, home: &Path) -> String {
    let model = session["model"]["id"].as_str().unwrap_or("");
    if model.starts_with("act/") {
        return "foundry".into();
    }
    if model.starts_with("github-copilot/") {
        return "copilot".into();
    }
    std::fs::read_to_string(home.join(".config/claude-model-router/sessions").join(session_id))
        .map_or_else(|_| "claude".into(), |r| r.trim().into())
}

fn route_label(route: &str) -> String {
    match route {
        "foundry" => "\x1b[36m⇄ Foundry\x1b[0m".into(),
        "copilot" => "\x1b[35m⇄ Copilot\x1b[0m".into(),
        _ => "\x1b[32m⇄ Claude\x1b[0m".into(),
    }
}

/// Copilot's quota while the router falls back to it (the script asks GitHub at most once a minute), or Claude extra
/// usage once a plan limit is spent.
fn overage(route: &str, session: &Value, limits: &Value, input: &str, home: &Path) -> Option<String> {
    if route == "copilot" {
        let mut child = Command::new(home.join(".local/bin/claude-usage-overage-statusline"))
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .ok()?;
        child.stdin.take()?.write_all(input.as_bytes()).ok()?;
        let out = String::from_utf8(child.wait_with_output().ok()?.stdout).ok()?;
        return Some(out.trim_end().to_string()).filter(|s| !s.is_empty());
    }
    let spent = ["five_hour", "seven_day"].iter().any(|w| percent(&limits[*w]).is_some_and(|p| p >= 100.0));
    let extra = percent(&session["rate_limits"]["spend_limit"]).filter(|_| spent)?;
    Some(format!("\x1b[35mExtra {extra:.0}%\x1b[0m"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn git_status_marks_and_branch() {
        let g = parse_git("# branch.oid 1234567890ab\n# branch.head main\n1 M. N... a\n1 .M N... b\nu UU N... c\n? d\n");
        assert_eq!((g.branch.as_str(), g.changes.as_str()), ("main", "!+*?"));
        assert_eq!(parse_git("# branch.oid 1234567890ab\n# branch.head (detached)\n").branch, "12345678");
    }

    #[test]
    fn idle_session_does_not_lower_shared_usage() {
        let w = |pct: i64, reset: i64| json!({"used_percentage": pct, "resets_at": reset});
        assert_eq!(newest(&w(5, 200), &w(11, 200), 100), w(11, 200));
        assert_eq!(newest(&w(1, 300), &w(90, 200), 100), w(1, 300));
        assert_eq!(newest(&w(5, 50), &Value::Null, 100), Value::Null);
    }
}
