//! Memory Guard: acts before this PC runs out of memory, so a long job never takes the machine down with it.
//!
//! Every 30 seconds the guard reads how full memory is (on Windows the larger of physical memory and the commit charge,
//! since a full commit charge is what makes programs fail to start or crash). It then acts on the jobs DreamSuite
//! itself started, and on nothing else: the user's own programs, the local Admin and the app are never touched.
//! - 85% (alert): the PC runner's Linux file cache is dropped, at most once every five minutes, when that runner is on.
//! - 90% (pause): the lowest-ranked running job is paused, one each reading, and no new job starts.
//! - 95% (stop): one job is ended, a paused one first.
//! - under 80% (resume): one paused job carries on each reading; new jobs may start again.
//!
//! The same lines as the Harness Kit's host memory guard (kit 2.20.0, bin/mem-act.mjs), so a PC and a Tower act alike.
//! A paused job's time limit does not run while it is paused. The guard is on unless the owner turns it off in
//! Security; turning it off resumes every paused job at once.
//! Flow: lib.rs starts `watch` on a thread; crew.rs (run_job) and keyhand.rs (precheck) call `may_start` before they
//! start a job and `enroll` right after; the job's loop asks its Ticket whether to end and how long it has run; the
//! This machine tab reads `view`.
//! Works with: crew.rs, keyhand.rs, runner.rs (cache_drop), commands/keys_and_views.rs (memory_guard_view,
//! memory_guard_set), ui/app-machine.js (the memory chart), docs/THREAT-MODEL.md.

use serde::Serialize;
use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

/// The share of memory at which the guard starts to act: the runner's file cache is dropped.
pub const ALERT: f64 = 0.85;
/// At or above this share one job is paused each reading and no new job starts.
pub const PAUSE: f64 = 0.90;
/// At or above this share one job is ended each reading.
pub const STOP: f64 = 0.95;
/// Below this share paused jobs carry on, one each reading, and new jobs may start again.
pub const RESUME: f64 = 0.80;
/// Store all four percentages together so a decision cannot mix revisions.
static LIMITS: Mutex<[u8; 4]> = Mutex::new([80, 85, 90, 95]);
/// Read the currently enforced thresholds atomically.
pub fn limits() -> [u8; 4] {
    LIMITS.lock().map(|x| *x).unwrap_or([80, 85, 90, 95])
}
/// Accept strictly increasing percentages with room for emergency recovery.
pub fn valid(v: [u8; 4]) -> bool {
    v[0] >= 30 && v[3] <= 97 && v.windows(2).all(|w| w[0] < w[1])
}
/// Apply a validated local or approved device policy.
pub fn configure(v: [u8; 4]) {
    if valid(v) {
        if let Ok(mut x) = LIMITS.lock() {
            *x = v;
        }
    }
}
/// Convert percentages to shares once per decision.
fn shares() -> [f64; 4] {
    match limits() {
        [80, 85, 90, 95] => [RESUME, ALERT, PAUSE, STOP],
        v => v.map(|x| f64::from(x) / 100.0),
    }
}
/// How often the guard reads memory.
pub const EVERY: Duration = Duration::from_secs(30);
/// The runner's file cache is dropped at most this often (seconds).
const CACHE_EVERY_S: u64 = 300;
/// Readings kept for the chart: two hours at one every 30 seconds.
const KEEP_READINGS: usize = 240;
/// Actions kept for the list under the chart.
const KEEP_ACTIONS: usize = 40;

/// What kind of job DreamSuite started, which decides its words and its rank.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum Kind {
    /// A harness check (the kit's precheck): cheap to run again, so it is paused and ended first.
    Check,
    /// A crew job (an AI agent at work): ending it wastes the agent's work, so it goes last.
    Agent,
}

impl Kind {
    /// The job's name in a sentence, as the person sees it.
    pub fn words(self) -> &'static str {
        match self {
            Kind::Check => "the harness check",
            Kind::Agent => "the crew job",
        }
    }

    /// Lower ranks are paused and ended first.
    fn rank(self) -> u8 {
        match self {
            Kind::Check => 1,
            Kind::Agent => 2,
        }
    }
}

/// One job as the planner sees it.
#[derive(Debug, Clone, PartialEq)]
pub struct JobView {
    pub id: u64,
    pub rank: u8,
    pub paused: bool,
    /// When it started, in seconds since 1970: among equal ranks the newest is paused first (it has done least).
    pub started_s: u64,
}

/// What the guard remembers between readings.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Memo {
    pub held: bool,
    pub last_cache_s: Option<u64>,
}

/// One step the planner asks for.
#[derive(Debug, Clone, PartialEq)]
pub enum Act {
    Hold,
    Release,
    DropCache,
    Pause(u64),
    Resume(u64),
    End(u64),
}

/// The level a share of memory is at: "ok", "alert", "pause" or "stop".
pub fn level(share: f64) -> &'static str {
    let [_, alert, pause, stop] = shares();
    if share >= stop {
        "stop"
    } else if share >= pause {
        "pause"
    } else if share >= alert {
        "alert"
    } else {
        "ok"
    }
}

/// Decides what to do at one reading: pure, so every level is tested without a full machine. At most one job is
/// paused, resumed or ended per reading, so the guard never overreacts to one spike.
pub fn plan(share: f64, jobs: &[JobView], memo: &Memo, now_s: u64, cache_ok: bool) -> Vec<Act> {
    let [resume, alert, pause, stop] = shares();
    let mut out = Vec::new();
    if share >= pause && !memo.held {
        out.push(Act::Hold);
    }
    if share < resume && memo.held {
        out.push(Act::Release);
    }
    let cache_due = memo
        .last_cache_s
        .map(|t| now_s.saturating_sub(t) >= CACHE_EVERY_S)
        .unwrap_or(true);
    if share >= alert && cache_ok && cache_due {
        out.push(Act::DropCache);
    }
    // Lowest rank first; among equals, the newest.
    let first = |want_paused: bool| {
        jobs.iter()
            .filter(|j| j.paused == want_paused)
            .min_by(|a, b| a.rank.cmp(&b.rank).then(b.started_s.cmp(&a.started_s)))
            .map(|j| j.id)
    };
    if share >= stop {
        if let Some(id) = first(true).or_else(|| first(false)) {
            out.push(Act::End(id));
        }
    } else if share >= pause {
        if let Some(id) = first(false) {
            out.push(Act::Pause(id));
        }
    } else if share < resume {
        // Highest rank first; among equals, the oldest.
        if let Some(id) = jobs
            .iter()
            .filter(|j| j.paused)
            .max_by(|a, b| a.rank.cmp(&b.rank).then(b.started_s.cmp(&a.started_s)))
            .map(|j| j.id)
        {
            out.push(Act::Resume(id));
        }
    }
    out
}

/// One job DreamSuite started, while it runs.
struct Entry {
    id: u64,
    pid: u32,
    kind: Kind,
    started_s: u64,
    end: AtomicBool,
    /// When it was paused, while it is; and how long it has been paused in all.
    paused: Mutex<(Option<Instant>, Duration)>,
}

impl Entry {
    /// Whether the job is paused right now.
    fn is_paused(&self) -> bool {
        self.paused.lock().map(|g| g.0.is_some()).unwrap_or(false)
    }
}

/// The job's handle: the job's own loop asks it whether to end and how long it has really run. Dropping it (the job
/// ended) takes the job off the list and wakes it first if it was paused.
pub struct Ticket(Arc<Entry>);

impl Ticket {
    /// True once the guard ended this job: the loop stops its whole tree.
    pub fn ended(&self) -> bool {
        self.0.end.load(Ordering::SeqCst)
    }

    /// How long the job has run since `started`, leaving out the time it was paused.
    pub fn ran(&self, started: Instant) -> Duration {
        let (since, total) = self.0.paused.lock().map(|g| *g).unwrap_or((None, Duration::ZERO));
        let now_paused = since.map(|s| s.elapsed()).unwrap_or(Duration::ZERO);
        started.elapsed().saturating_sub(total + now_paused)
    }
}

impl Drop for Ticket {
    /// Wakes the job's tree if it was paused, so nothing it started is left frozen, then takes it off the list.
    fn drop(&mut self) {
        if self.0.is_paused() {
            let _ = os::wake(self.0.pid);
        }
        if let Ok(mut g) = JOBS.lock() {
            g.retain(|e| e.id != self.0.id);
        }
    }
}

/// Numbers jobs so the planner can name them.
static NEXT: AtomicU64 = AtomicU64::new(1);
/// The jobs DreamSuite started that are running now.
static JOBS: Mutex<Vec<Arc<Entry>>> = Mutex::new(Vec::new());
/// Whether new jobs wait (memory reached the pause line and has not yet fallen under the resume line).
static HELD: AtomicBool = AtomicBool::new(false);
/// Whether the guard is on. The app sets it from the settings at start; on unless the owner turned it off.
static ON: AtomicBool = AtomicBool::new(true);
/// The chart's readings and the action list.
static SEEN: Mutex<Seen> = Mutex::new(Seen {
    readings: VecDeque::new(),
    actions: VecDeque::new(),
});

/// What the This machine tab shows.
struct Seen {
    readings: VecDeque<Reading>,
    actions: VecDeque<Note>,
}

/// One memory reading.
#[derive(Debug, Clone, Copy, Serialize)]
pub struct Reading {
    pub at: u64,
    /// The share the guard acts on, 0 to 1.
    pub share: f64,
    /// Physical memory in use, 0 to 1.
    pub physical: f64,
    /// The commit charge against its limit, 0 to 1 (Windows only).
    pub commit: Option<f64>,
}

/// One thing the guard did, in words.
#[derive(Debug, Clone, Serialize)]
pub struct Note {
    pub at: u64,
    pub act: &'static str,
    pub words: String,
}

/// Everything the memory chart and its list need.
#[derive(Debug, Serialize)]
pub struct View {
    pub on: bool,
    pub held: bool,
    pub level: &'static str,
    pub share: Option<f64>,
    pub lines: Lines,
    pub usage: Vec<crate::pressure::Usage>,
    pub readings: Vec<Reading>,
    pub actions: Vec<Note>,
    pub jobs: Vec<JobNow>,
}

/// The guard's lines as percentages, for the chart.
#[derive(Debug, Serialize)]
pub struct Lines {
    pub alert: u8,
    pub pause: u8,
    pub stop: u8,
    pub resume: u8,
}

/// A running job as the page shows it.
#[derive(Debug, Serialize)]
pub struct JobNow {
    pub what: &'static str,
    pub paused: bool,
}

/// Tests that start real jobs take this, so the guard test's hold never refuses another test's job.
#[cfg(test)]
pub static TEST_LOCK: Mutex<()> = Mutex::new(());

/// Seconds since 1970.
fn now_s() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Turns the guard on or off. Off wakes every paused job and lets new jobs start.
pub fn set_on(on: bool) {
    ON.store(on, Ordering::SeqCst);
    if !on {
        crate::pressure::reset();
        HELD.store(false, Ordering::SeqCst);
        let all: Vec<Arc<Entry>> = JOBS.lock().map(|g| g.clone()).unwrap_or_default();
        for e in all.iter().filter(|e| e.is_paused()) {
            resume(e);
        }
    }
}

/// Whether the guard is on.
pub fn is_on() -> bool {
    ON.load(Ordering::SeqCst)
}

/// Refuses a new job while memory is held, with what to do in plain words.
pub fn may_start() -> Result<(), String> {
    if is_on() && HELD.load(Ordering::SeqCst) {
        let at = SEEN
            .lock()
            .ok()
            .and_then(|g| g.readings.back().map(|r| r.share))
            .map(|s| format!(" ({}%)", (s * 100.0).round()))
            .unwrap_or_default();
        let recovery = limits()[0];
        return Err(format!(
            "Memory Guard is holding new jobs: this PC's memory is nearly full{at}. It lets jobs start again by itself \
             once memory is under {recovery}%. Close a program you do not need to speed that up."
        ));
    }
    Ok(())
}

/// Puts a job DreamSuite just started on the guard's list. Keep the Ticket until the job ends.
pub fn enroll(pid: u32, kind: Kind) -> Ticket {
    let e = Arc::new(Entry {
        id: NEXT.fetch_add(1, Ordering::SeqCst),
        pid,
        kind,
        started_s: now_s(),
        end: AtomicBool::new(false),
        paused: Mutex::new((None, Duration::ZERO)),
    });
    if let Ok(mut g) = JOBS.lock() {
        g.push(e.clone());
    }
    Ticket(e)
}

/// Pauses one job's whole tree and notes when.
fn pause(e: &Entry) -> bool {
    let ok = os::freeze(e.pid).is_ok();
    if ok {
        if let Ok(mut g) = e.paused.lock() {
            g.0 = Some(Instant::now());
        }
    }
    ok
}

/// Wakes one job's whole tree and adds the paused time to its total.
fn resume(e: &Entry) {
    let _ = os::wake(e.pid);
    if let Ok(mut g) = e.paused.lock() {
        if let Some(s) = g.0.take() {
            g.1 += s.elapsed();
        }
    }
}

/// Reads memory now: the share to act on, physical use and (Windows) the commit charge.
pub fn read(sys: &mut sysinfo::System) -> Reading {
    sys.refresh_memory();
    let total = sys.total_memory().max(1) as f64;
    let physical = (sys.used_memory() as f64 / total).clamp(0.0, 1.0);
    let commit = os::commit_share();
    let at = now_s();
    if is_on() {
        crate::pressure::sample(sys, at);
    }
    Reading {
        at,
        share: commit.map(|c| c.max(physical)).unwrap_or(physical),
        physical,
        commit,
    }
}

/// The words for one act, with the share as a whole percent.
fn words(act: &Act, share: f64, what: &str) -> String {
    let recovery = limits()[0];
    let pct = (share * 100.0).round();
    match act {
        Act::Hold => format!("Memory is at {pct}%: new jobs wait until it is under {recovery}%."),
        Act::Release => format!("Memory is down to {pct}%: new jobs can start again."),
        Act::DropCache => format!("Memory is at {pct}%: cleared the PC runner's file cache to give memory back."),
        Act::Pause(_) => format!(
            "Memory is at {pct}%. Paused {what} so your PC does not run out. It carries on by itself once memory is \
             under {recovery}%."
        ),
        Act::Resume(_) => format!("Memory is down to {pct}%. {} carries on.", capital(what)),
        Act::End(_) => format!(
            "Memory reached {pct}%. Ended {what} to keep your PC from crashing. Run it again once memory is lower."
        ),
    }
}

/// The sentence's first letter in capitals.
fn capital(s: &str) -> String {
    let mut c = s.chars();
    c.next()
        .map(|f| f.to_uppercase().collect::<String>() + c.as_str())
        .unwrap_or_default()
}

/// The short name of an act, for the list and the log.
fn act_name(a: &Act) -> &'static str {
    match a {
        Act::Hold => "hold",
        Act::Release => "release",
        Act::DropCache => "cache",
        Act::Pause(_) => "pause",
        Act::Resume(_) => "resume",
        Act::End(_) => "end",
    }
}

/// One reading and what came of it: records the reading, plans, acts, and returns the sentences of what was done
/// (the caller logs them and tells the person). `cache` drops the runner's file cache and says whether it did.
pub fn tick(r: Reading, memo: &mut Memo, cache_ok: bool, cache: &dyn Fn() -> bool) -> Vec<String> {
    if let Ok(mut g) = SEEN.lock() {
        g.readings.push_back(r);
        while g.readings.len() > KEEP_READINGS {
            g.readings.pop_front();
        }
    }
    if !is_on() {
        memo.held = false;
        return Vec::new();
    }
    let all: Vec<Arc<Entry>> = JOBS.lock().map(|g| g.clone()).unwrap_or_default();
    let views: Vec<JobView> = all
        .iter()
        .filter(|e| !e.end.load(Ordering::SeqCst))
        .map(|e| JobView {
            id: e.id,
            rank: e.kind.rank(),
            paused: e.is_paused(),
            started_s: e.started_s,
        })
        .collect();
    let find = |id: u64| all.iter().find(|e| e.id == id);
    let mut said = Vec::new();
    for a in plan(r.share, &views, memo, r.at, cache_ok) {
        let what = match &a {
            Act::Pause(id) | Act::Resume(id) | Act::End(id) => find(*id).map(|e| e.kind.words()).unwrap_or("a job"),
            _ => "",
        };
        let done = match &a {
            Act::Hold => {
                memo.held = true;
                HELD.store(true, Ordering::SeqCst);
                true
            }
            Act::Release => {
                memo.held = false;
                HELD.store(false, Ordering::SeqCst);
                true
            }
            Act::DropCache => {
                memo.last_cache_s = Some(r.at);
                cache()
            }
            Act::Pause(id) => find(*id).map(|e| pause(e)).unwrap_or(false),
            Act::Resume(id) => find(*id)
                .map(|e| {
                    resume(e);
                    true
                })
                .unwrap_or(false),
            Act::End(id) => find(*id)
                .map(|e| {
                    e.end.store(true, Ordering::SeqCst);
                    true
                })
                .unwrap_or(false),
        };
        if done {
            let w = words(&a, r.share, what);
            if let Ok(mut g) = SEEN.lock() {
                g.actions.push_back(Note {
                    at: r.at,
                    act: act_name(&a),
                    words: w.clone(),
                });
                while g.actions.len() > KEEP_ACTIONS {
                    g.actions.pop_front();
                }
            }
            said.push(w);
        }
    }
    said
}

/// Read one sample without copying the chart, audit messages and job list on every sync.
pub fn pressure() -> (bool, bool, Option<f64>) {
    let share = SEEN.lock().ok().and_then(|g| g.readings.back().map(|r| r.share));
    (is_on(), HELD.load(Ordering::SeqCst), share)
}

/// The chart, the action list and the running jobs, for the This machine tab.
pub fn view() -> View {
    let (readings, actions) = SEEN
        .lock()
        .map(|g| {
            (
                g.readings.iter().copied().collect(),
                g.actions.iter().rev().cloned().collect(),
            )
        })
        .unwrap_or_default();
    let readings: Vec<Reading> = readings;
    let share = readings.last().map(|r| r.share);
    let jobs = JOBS
        .lock()
        .map(|g| {
            g.iter()
                .map(|e| JobNow {
                    what: e.kind.words(),
                    paused: e.is_paused(),
                })
                .collect()
        })
        .unwrap_or_default();
    let [resume, alert, pause, stop] = limits();
    View {
        on: is_on(),
        held: HELD.load(Ordering::SeqCst),
        level: share.map(level).unwrap_or("ok"),
        share,
        lines: Lines {
            alert,
            pause,
            stop,
            resume,
        },
        usage: if is_on() { crate::pressure::view() } else { Vec::new() },
        readings,
        actions,
        jobs,
    }
}

/// Pausing, waking and the commit charge, per operating system. Only ever called with the id of a process this app
/// started itself, and only on it and the processes it started.
#[cfg(unix)]
mod os {
    use std::process::{Command, Stdio};

    /// Sends a signal to the job's process group: jobs start in a group of their own (process_group(0)), so the
    /// group id is the job's process id and the signal reaches everything it started, and nothing else.
    fn group(pid: u32, sig: &str) -> Result<(), String> {
        let ok = Command::new("kill")
            .args([sig, "--", &format!("-{pid}")])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .map_err(|e| e.to_string())?
            .success();
        if ok {
            Ok(())
        } else {
            Err("the job has already ended".into())
        }
    }

    /// Pauses the job's whole group.
    pub fn freeze(pid: u32) -> Result<(), String> {
        group(pid, "-STOP")
    }

    /// Wakes the job's whole group.
    pub fn wake(pid: u32) -> Result<(), String> {
        group(pid, "-CONT")
    }

    /// There is no commit charge to read here; physical memory is the whole story.
    pub fn commit_share() -> Option<f64> {
        None
    }
}

/// Windows: a process cannot be paused as a whole through a documented call, so each thread of the job's tree is
/// suspended (SuspendThread) and later resumed (ResumeThread), the same count each way. The tree is the job and every
/// process whose parent chain leads to it and that started after it (a reused parent id never pulls in an older
/// program).
#[cfg(windows)]
mod os {
    use std::collections::HashSet;
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Thread32First, Thread32Next, TH32CS_SNAPTHREAD, THREADENTRY32,
    };
    use windows::Win32::System::ProcessStatus::{GetPerformanceInfo, PERFORMANCE_INFORMATION};
    use windows::Win32::System::Threading::{OpenThread, ResumeThread, SuspendThread, THREAD_SUSPEND_RESUME};

    /// The job and the processes it started, at any depth.
    fn tree(root: u32) -> HashSet<u32> {
        let mut sys = match sysinfo::System::new() {
            Ok(s) => s,
            Err(_) => return HashSet::from([root]),
        };
        sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
        let root_pid = sysinfo::Pid::from_u32(root);
        let born = sys.process(root_pid).map(|p| p.start_time()).unwrap_or(0);
        let mut out = HashSet::from([root]);
        let mut grew = true;
        while grew {
            grew = false;
            for (pid, p) in sys.processes() {
                let id = pid.as_u32();
                if out.contains(&id) || p.start_time() < born {
                    continue;
                }
                if p.parent().map(|pp| out.contains(&pp.as_u32())).unwrap_or(false) {
                    out.insert(id);
                    grew = true;
                }
            }
        }
        out
    }

    /// Suspends or resumes every thread of the job's tree.
    fn threads(root: u32, suspend: bool) -> Result<(), String> {
        let pids = tree(root);
        let mut touched = 0usize;
        // SAFETY: the snapshot handle and each thread handle are closed here; THREADENTRY32 is sized as the call needs.
        unsafe {
            let snap = CreateToolhelp32Snapshot(TH32CS_SNAPTHREAD, 0).map_err(|e| e.to_string())?;
            let mut te = THREADENTRY32 {
                dwSize: std::mem::size_of::<THREADENTRY32>() as u32,
                ..Default::default()
            };
            let mut more = Thread32First(snap, &mut te).is_ok();
            while more {
                if pids.contains(&te.th32OwnerProcessID) {
                    if let Ok(h) = OpenThread(THREAD_SUSPEND_RESUME, false, te.th32ThreadID) {
                        if suspend {
                            SuspendThread(h);
                        } else {
                            ResumeThread(h);
                        }
                        let _ = CloseHandle(h);
                        touched += 1;
                    }
                }
                more = Thread32Next(snap, &mut te).is_ok();
            }
            let _ = CloseHandle(snap);
        }
        if touched == 0 {
            Err("the job has already ended".into())
        } else {
            Ok(())
        }
    }

    /// Pauses the job's whole tree.
    pub fn freeze(pid: u32) -> Result<(), String> {
        threads(pid, true)
    }

    /// Wakes the job's whole tree.
    pub fn wake(pid: u32) -> Result<(), String> {
        threads(pid, false)
    }

    /// The commit charge against its limit (GetPerformanceInfo), 0 to 1.
    pub fn commit_share() -> Option<f64> {
        let mut pi = PERFORMANCE_INFORMATION {
            cb: std::mem::size_of::<PERFORMANCE_INFORMATION>() as u32,
            ..Default::default()
        };
        // SAFETY: pi is a properly sized PERFORMANCE_INFORMATION with cb set, as the call requires.
        unsafe { GetPerformanceInfo(&mut pi, pi.cb) }.ok()?;
        if pi.CommitLimit == 0 {
            return None;
        }
        Some((pi.CommitTotal as f64 / pi.CommitLimit as f64).clamp(0.0, 1.0))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Makes a job for the planner tests.
    fn job(id: u64, rank: u8, paused: bool, started_s: u64) -> JobView {
        JobView {
            id,
            rank,
            paused,
            started_s,
        }
    }

    /// Each line acts as the kit's guard does, one job per reading.
    #[test]
    fn guard_percentages_must_be_ordered() {
        assert!(valid([70, 75, 80, 90]));
        assert!(!valid([80, 80, 90, 95]));
        assert!(!valid([80, 85, 90, 100]));
    }
    #[test]
    fn each_line_does_its_one_step() {
        let jobs = [job(1, 1, false, 100), job(2, 2, false, 50)];
        let m = Memo::default();
        assert_eq!(plan(0.50, &jobs, &m, 1000, true), vec![]);
        assert_eq!(plan(0.86, &jobs, &m, 1000, true), vec![Act::DropCache]);
        assert_eq!(plan(0.86, &jobs, &m, 1000, false), vec![], "no runner, no cache step");
        assert_eq!(
            plan(0.91, &jobs, &m, 1000, false),
            vec![Act::Hold, Act::Pause(1)],
            "the check goes before the crew job"
        );
        let held = Memo {
            held: true,
            last_cache_s: Some(900),
        };
        assert_eq!(
            plan(0.91, &jobs, &held, 1000, true),
            vec![Act::Pause(1)],
            "cache dropped under 5 minutes ago"
        );
        let paused = [job(1, 1, true, 100), job(2, 2, false, 50)];
        assert_eq!(
            plan(0.96, &paused, &held, 1000, false),
            vec![Act::End(1)],
            "a paused job ends first"
        );
        assert_eq!(plan(0.96, &jobs, &held, 1000, false), vec![Act::End(1)]);
        assert_eq!(
            plan(0.83, &paused, &held, 1000, false),
            vec![],
            "between the lines nothing moves"
        );
        assert_eq!(
            plan(0.70, &paused, &held, 1000, false),
            vec![Act::Release, Act::Resume(1)]
        );
    }

    /// Among jobs of one rank the newest pauses first and the oldest wakes first.
    #[test]
    fn ties_go_newest_to_pause_and_oldest_to_wake() {
        let m = Memo::default();
        let jobs = [job(1, 2, false, 10), job(2, 2, false, 20)];
        assert_eq!(plan(0.92, &jobs, &m, 30, false), vec![Act::Hold, Act::Pause(2)]);
        let both = [job(1, 2, true, 10), job(2, 2, true, 20), job(3, 1, true, 5)];
        assert_eq!(
            plan(0.50, &both, &m, 30, false),
            vec![Act::Resume(1)],
            "the crew's oldest job first"
        );
    }

    /// The levels sit where the kit's do, and a PC of any size gets the same shares.
    #[test]
    fn levels_match_the_kit_on_any_size_of_pc() {
        for gb in [8u64, 16, 32] {
            let total = gb << 30;
            let at = |used: u64| level(used as f64 / total as f64);
            assert_eq!(at(total * 70 / 100), "ok");
            assert_eq!(at(total * 86 / 100), "alert");
            assert_eq!(at(total * 91 / 100), "pause");
            assert_eq!(at(total * 97 / 100), "stop");
        }
        assert_eq!((ALERT, PAUSE, STOP, RESUME), (0.85, 0.90, 0.95, 0.80));
    }

    /// A real job is paused, its time limit stands still while it is, it wakes, and it ends when asked; when the guard
    /// is off nothing is held.
    #[cfg(unix)]
    #[test]
    fn a_real_job_pauses_wakes_and_ends() {
        use std::os::unix::process::CommandExt;
        let _one = TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let mut c = std::process::Command::new("/bin/sh");
        c.args(["-c", "sleep 30 & sleep 30"]).process_group(0);
        let mut child = c.spawn().unwrap();
        let t = enroll(child.id(), Kind::Check);
        let started = Instant::now();
        let mut memo = Memo::default();
        let r = |share: f64| Reading {
            at: now_s(),
            share,
            physical: share,
            commit: None,
        };
        let said = tick(r(0.92), &mut memo, false, &|| false);
        assert!(said.iter().any(|s| s.contains("Paused the harness check")), "{said:?}");
        assert!(may_start().is_err(), "new jobs wait while held");
        #[cfg(target_os = "linux")]
        {
            let state = |pid: u32| {
                std::fs::read_to_string(format!("/proc/{pid}/stat"))
                    .ok()
                    .and_then(|t| t.rsplit_once(") ").map(|(_, r)| r.chars().next().unwrap_or('?')))
            };
            // A process busy in the kernel ('D') stops as soon as it comes back; on a busy disk that can take a while.
            // So this waits up to ten seconds for 'T', and a process still in 'D' then must hold the guard's SIGSTOP
            // waiting (signal 19, bit 0x40000 of SigPnd or ShdPnd in /proc/<pid>/status): sent, and taken on return.
            let stop_waiting = |pid: u32| {
                std::fs::read_to_string(format!("/proc/{pid}/status"))
                    .map(|t| {
                        t.lines()
                            .filter(|l| l.starts_with("SigPnd:") || l.starts_with("ShdPnd:"))
                            .filter_map(|l| u64::from_str_radix(l.split_whitespace().nth(1).unwrap_or("0"), 16).ok())
                            .any(|m| m & 0x40000 != 0)
                    })
                    .unwrap_or(false)
            };
            let mut seen = None;
            for _ in 0..200 {
                seen = state(child.id());
                if seen == Some('T') {
                    break;
                }
                std::thread::sleep(Duration::from_millis(50));
            }
            let stopped = seen == Some('T') || (seen == Some('D') && stop_waiting(child.id()));
            assert!(stopped, "the job is really stopped (state {seen:?})");
        }
        let before = t.ran(started);
        std::thread::sleep(Duration::from_millis(400));
        assert!(
            t.ran(started) < before + Duration::from_millis(100),
            "paused time does not count"
        );
        let said = tick(r(0.60), &mut memo, false, &|| false);
        assert!(said.iter().any(|s| s.contains("carries on")), "{said:?}");
        #[cfg(target_os = "linux")]
        {
            std::thread::sleep(Duration::from_millis(100));
            let st = std::fs::read_to_string(format!("/proc/{}/stat", child.id())).unwrap_or_default();
            assert!(!st.contains(") T "), "the job runs again: {st}");
        }
        assert!(may_start().is_ok());
        let _ = tick(r(0.97), &mut memo, false, &|| false);
        assert!(t.ended(), "the guard asked the job to end");
        let _ = child.kill();
        let _ = child.wait();
        let _ = std::process::Command::new("kill")
            .args(["-KILL", "--", &format!("-{}", child.id())])
            .status();
        drop(t);
        let _ = tick(r(0.10), &mut memo, false, &|| false);
        set_on(false);
        let _ = tick(r(0.99), &mut memo, false, &|| false);
        assert!(may_start().is_ok(), "off holds nothing");
        set_on(true);
        let v = view();
        assert!(!v.readings.is_empty() && !v.actions.is_empty());
        assert_eq!(v.lines.pause, 90);
    }
}
