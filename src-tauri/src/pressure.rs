//! A bounded process sample for Memory Guard. No names, paths, or identifiers leave the sampler.
//! Flow: total resident bytes by category every guard tick and compare consecutive observations.
//! Works with: memguard.rs and ui/app-machine.js.
use serde::Serialize;
use std::collections::VecDeque;
use std::sync::Mutex;
/// Known local workloads only. Unknown programs stay anonymous.
const GROUPS: [&str; 8] = [
    "WSL",
    "Browsers and web views",
    "Build tools",
    "Local AI",
    "DreamSuite",
    "Developer tools",
    "Windows services",
    "Other applications",
];
/// A five-minute window at thirty seconds per reading.
const WINDOW: usize = 11;
/// One aggregate per category, with no per-process history.
type Sample = [u64; GROUPS.len()];
/// Keep only a short window for the local display.
static HISTORY: Mutex<VecDeque<(u64, Sample)>> = Mutex::new(VecDeque::new());
#[derive(Debug, Serialize)]
pub struct Usage {
    pub group: &'static str,
    pub mib: u64,
    pub growing: bool,
}
/// Classify only the file name, without opening a process or inspecting its arguments.
fn category(name: &str) -> usize {
    let name = name.to_ascii_lowercase();
    match name.strip_suffix(".exe").unwrap_or(&name) {
        "vmmemwsl" | "wsl" | "wslhost" | "wslservice" => 0,
        "chrome" | "msedge" | "msedgewebview2" | "firefox" | "brave" => 1,
        "cargo" | "rustc" | "link" | "clippy-driver" | "node" | "msbuild" => 2,
        "ollama" | "ollama_llama_server" | "lm studio" | "llama-server" => 3,
        "dreamsuite-hs" | "runner-pack" => 4,
        "code" | "claude" | "codex" | "chatgpt" => 5,
        "svchost" | "system" | "memory compression" | "msmpeng" => 6,
        _ => 7,
    }
}
/// Discard history on gaps, clock changes and incomplete samples.
fn add(history: &mut VecDeque<(u64, Sample)>, at: u64, sample: Sample) {
    if history.back().is_some_and(|(then, _)| at <= *then || at - *then > 75) {
        history.clear();
    }
    if history.len() >= WINDOW {
        history.pop_front();
    }
    history.push_back((at, sample));
}
/// Sample memory only. Never read environment strings, account names or command lines.
pub fn sample(sys: &mut sysinfo::System, at: u64) {
    sys.refresh_processes_specifics(
        sysinfo::ProcessesToUpdate::All,
        true,
        sysinfo::ProcessRefreshKind::nothing().with_memory(),
    );
    let mut totals = [0; GROUPS.len()];
    for p in sys.processes().values() {
        totals[category(&p.name().to_string_lossy())] += p.memory();
    }
    if let Ok(mut history) = HISTORY.lock() {
        if sys.processes().is_empty() {
            history.clear();
        } else {
            add(&mut history, at, totals);
        }
    }
}
/// Forget earlier measurements when monitoring is disabled.
pub fn reset() {
    if let Ok(mut h) = HISTORY.lock() {
        h.clear();
    }
}
/// Flag sustained increases over at least five minutes, never a single large sample.
fn summarize(h: &VecDeque<(u64, Sample)>) -> Vec<Usage> {
    let (Some((last, now)), Some((first, start))) = (h.back(), h.front()) else {
        return vec![];
    };
    let mut out = Vec::new();
    for (i, group) in GROUPS.iter().enumerate() {
        let mib = now[i] >> 20;
        if mib == 0 {
            continue;
        }
        let growing = h.len() == WINDOW
            && last - first >= 300
            && now[i].saturating_sub(start[i]) >= 256 * 1024 * 1024
            && h.iter().zip(h.iter().skip(1)).filter(|(a, b)| b.1[i] > a.1[i]).count() >= 8;
        out.push(Usage { group, mib, growing });
    }
    out.sort_by_key(|u| std::cmp::Reverse(u.mib));
    out
}
/// The UI receives at most eight aggregate rows.
pub fn view() -> Vec<Usage> {
    HISTORY.lock().map(|h| summarize(&h)).unwrap_or_default()
}

/// Test peaks, repeated growth and stale history.
#[test]
fn process_growth_needs_repeated_samples_and_resets_after_sleep() {
    assert_eq!(category("VmmemWSL.exe"), 0);
    assert_eq!(category("private-account.exe"), 7);
    let mut h = VecDeque::new();
    for i in 0..1000 {
        let mut s = [0; GROUPS.len()];
        s[0] = (100 + i * 30) << 20;
        s[1] = if i == 999 { 3000 << 20 } else { 400 << 20 };
        add(&mut h, i * 30, s);
    }
    assert_eq!(h.len(), WINDOW);
    let out = summarize(&h);
    assert!(out[0].growing);
    assert!(!out[1].growing);
    add(&mut h, 50000, [1 << 20; GROUPS.len()]);
    assert_eq!(h.len(), 1);
    assert!(summarize(&h).iter().all(|x| !x.growing));
}
