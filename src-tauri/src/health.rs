//! Self-healing. The app's services (the project's Admin, Samantha's speech engine) are watched; one that stops without
//! being told to is started again after 1, 2, 4 ... up to 60 seconds. Five stops in ten minutes and the app gives up on
//! that service until it is started by hand, and says so on the Security tab, so a broken service never spins. Every
//! stop, restart and repair is kept in a short health log in the app's data folder: what happened and when, never a
//! key, a path from a project or a run's output.
//! Flow: a service that stops unasked is restarted after a growing wait; each stop and restart is logged as an event;
//! the Security tab reads view and events.
//! Works with: lib.rs (health_view, health_note), admin.rs and speech.rs (the watched services).

use serde::Serialize;
use std::collections::{BTreeMap, VecDeque};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

/// Stops counted for giving up, and the window they are counted in.
pub const GIVE_UP_AFTER: usize = 5;
pub const GIVE_UP_WINDOW: Duration = Duration::from_secs(600);
/// Lines kept in the health log.
pub const LOG_KEEP: usize = 200;

/// Wait before restart number `n` (0 = the first): 1, 2, 4, 8, 16, 32, then 60 seconds.
pub fn backoff(n: usize) -> Duration {
    Duration::from_secs(if n >= 6 { 60 } else { 1u64 << n })
}

#[derive(Serialize, serde::Deserialize, Clone, Debug, PartialEq)]
pub struct Event {
    pub at: u64,
    pub service: String,
    pub what: String,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum State {
    Ok,
    Restarting,
    Stopped,
    GaveUp,
}

#[derive(Default)]
struct Service {
    stops: VecDeque<Instant>,
    next_try: Option<Instant>,
    gave_up: bool,
    restarts: u64,
}

#[derive(Serialize, Clone, Debug)]
pub struct ServiceView {
    pub name: String,
    pub state: State,
    pub restarts: u64,
}

pub struct Health {
    file: Option<PathBuf>,
    remaining: usize,
    events: VecDeque<Event>,
    services: BTreeMap<String, Service>,
}

/// The current time in seconds since 1970, for event stamps.
fn now_s() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

impl Health {
    /// Makes the health tracker, loading recent events from its log file.
    pub fn new(file: Option<PathBuf>) -> Self {
        let events: VecDeque<Event> = file
            .as_deref()
            .map(|f| {
                crate::journal::recent::<Event>(f, LOG_KEEP, 1024 * 1024)
                    .into_iter()
                    .rev()
                    .collect()
            })
            .unwrap_or_default();
        let remaining = file.as_deref().map(budget).unwrap_or_default();
        Health {
            file,
            events,
            remaining,
            services: BTreeMap::new(),
        }
    }

    /// Notes something that happened. Text is cut short and kept to one line.
    pub fn note(&mut self, service: &str, what: &str) {
        let what: String = what.replace(['\r', '\n'], " ").chars().take(200).collect();
        let e = Event {
            at: now_s(),
            service: service.chars().take(40).collect(),
            what,
        };
        if let Some(f) = &self.file {
            if crate::journal::append(f, &e).is_ok() {
                if self.remaining == 0 {
                    self.remaining = rotate(f);
                } else {
                    self.remaining -= 1;
                }
            }
        }
        self.events.push_back(e);
        while self.events.len() > LOG_KEEP {
            self.events.pop_front();
        }
    }

    /// A service stopped without being told to. Returns when to try it again, or None when the app gives up.
    pub fn stopped(&mut self, name: &str, now: Instant) -> Option<Instant> {
        let s = self.services.entry(name.to_string()).or_default();
        while s.stops.front().is_some_and(|t| now.duration_since(*t) > GIVE_UP_WINDOW) {
            s.stops.pop_front();
        }
        s.stops.push_back(now);
        let (n, gave_up) = (s.stops.len(), s.stops.len() >= GIVE_UP_AFTER);
        s.gave_up = gave_up;
        s.next_try = if gave_up { None } else { Some(now + backoff(n - 1)) };
        let next = s.next_try;
        if gave_up {
            self.note(
                name,
                &format!("stopped {GIVE_UP_AFTER} times in 10 minutes; not restarted again until you start it"),
            );
        } else {
            self.note(
                name,
                &format!("stopped unexpectedly; restarting in {} s", backoff(n - 1).as_secs()),
            );
        }
        next
    }

    /// Whether a stopped service is due to be tried again now.
    pub fn due(&self, name: &str, now: Instant) -> bool {
        self.services
            .get(name)
            .and_then(|s| s.next_try)
            .is_some_and(|t| now >= t)
    }

    /// Already counted as stopped: waiting for its retry, or given up on.
    pub fn waiting(&self, name: &str) -> bool {
        self.services
            .get(name)
            .is_some_and(|s| s.gave_up || s.next_try.is_some())
    }

    /// Records the result of an automatic restart of one service.
    pub fn restarted(&mut self, name: &str, ok: Result<(), String>) {
        let s = self.services.entry(name.to_string()).or_default();
        match ok {
            Ok(()) => {
                s.next_try = None;
                s.restarts += 1;
                self.note(name, "restarted and answering again");
            }
            Err(e) => {
                // a failed restart counts as another stop
                self.note(name, &format!("restart failed: {e}"));
                self.stopped(name, Instant::now());
            }
        }
    }

    /// Started or stopped by hand: the count starts again.
    pub fn reset(&mut self, name: &str) {
        self.services.remove(name);
    }

    /// What the Security tab shows for each watched service: state and restart count.
    pub fn view(&self, names: &[&str], running: &dyn Fn(&str) -> bool) -> Vec<ServiceView> {
        names
            .iter()
            .map(|n| {
                let s = self.services.get(*n);
                let state = match s {
                    Some(s) if s.gave_up => State::GaveUp,
                    Some(s) if s.next_try.is_some() => State::Restarting,
                    _ if running(n) => State::Ok,
                    _ => State::Stopped,
                };
                ServiceView {
                    name: n.to_string(),
                    state,
                    restarts: s.map(|s| s.restarts).unwrap_or(0),
                }
            })
            .collect()
    }

    /// Every recent event, newest first.
    pub fn events(&self) -> Vec<Event> {
        self.events.iter().rev().cloned().collect()
    }
}

/// Reads the health log file, keeping only the newest events.
fn budget(f: &Path) -> usize {
    use std::io::BufRead;
    let Ok(file) = std::fs::File::open(f) else {
        return LOG_KEEP * 2;
    };
    let mut input = std::io::BufReader::new(file);
    for n in 0..LOG_KEEP * 2 {
        match input.skip_until(b'\n') {
            Ok(0) => return LOG_KEEP * 2 - n,
            Ok(_) => (),
            Err(_) => return 0,
        }
    }
    0
}

/// Compact only when the on-disk row budget runs out. Preserve the original on failure.
fn rotate(f: &Path) -> usize {
    use std::io::Write;
    let rows = crate::journal::recent::<Event>(f, LOG_KEEP, 1024 * 1024);
    if rows.len() != LOG_KEEP {
        return 0;
    }
    let tmp = f.with_extension("log.tmp");
    let Ok(mut out) = std::fs::OpenOptions::new().create_new(true).write(true).open(&tmp) else {
        return 0;
    };
    let result = (|| -> std::io::Result<()> {
        for row in rows.iter().rev() {
            serde_json::to_writer(&mut out, row)?;
            out.write_all(b"\n")?;
        }
        out.sync_all()?;
        drop(out);
        std::fs::rename(&tmp, f)
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(tmp);
        return 0;
    }
    LOG_KEEP
}

/// Settings kept with a backup: a settings file that no longer reads comes back from the last good copy.
pub fn heal_settings(file: &Path) -> Option<String> {
    let bak = file.with_extension("json.bak");
    let good = |p: &Path| {
        std::fs::read_to_string(p)
            .ok()
            .is_some_and(|t| serde_json::from_str::<serde_json::Value>(&t).is_ok())
    };
    if !file.exists() {
        return None;
    }
    if good(file) {
        let same = std::fs::read(file).ok() == std::fs::read(&bak).ok();
        if !same {
            let _ = std::fs::copy(file, &bak);
        }
        return None;
    }
    if good(&bak) && std::fs::copy(&bak, file).is_ok() {
        return Some("the settings file was damaged and came back from its backup".into());
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn waits_grow_then_hold_at_a_minute() {
        let w: Vec<u64> = (0..8).map(|n| backoff(n).as_secs()).collect();
        assert_eq!(w, vec![1, 2, 4, 8, 16, 32, 60, 60]);
    }

    #[test]
    fn a_failing_service_is_restarted_then_given_up_on() {
        let mut h = Health::new(None);
        let t0 = Instant::now();
        for i in 0..4 {
            let next = h.stopped("admin", t0 + Duration::from_secs(i)).expect("restarted");
            assert_eq!(next, t0 + Duration::from_secs(i) + backoff(i as usize));
        }
        assert!(!h.due("admin", t0 + Duration::from_secs(3)));
        assert!(h.due("admin", t0 + Duration::from_secs(3) + backoff(3)));
        assert!(
            h.stopped("admin", t0 + Duration::from_secs(5)).is_none(),
            "five stops in ten minutes: give up"
        );
        assert_eq!(h.view(&["admin"], &|_| false)[0].state, State::GaveUp);
        h.reset("admin");
        assert_eq!(h.view(&["admin"], &|_| true)[0].state, State::Ok);
    }

    #[test]
    fn old_stops_do_not_count() {
        let mut h = Health::new(None);
        let t0 = Instant::now();
        for i in 0..4 {
            h.stopped("speech", t0 + Duration::from_secs(i));
        }
        // the fifth comes eleven minutes later: only it counts, so a one second wait
        let late = t0 + Duration::from_secs(660);
        assert_eq!(h.stopped("speech", late), Some(late + backoff(0)));
    }

    #[test]
    fn the_log_keeps_one_line_events_and_reads_back() {
        let d = std::env::temp_dir().join(format!("ds-health-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        let f = d.join("health.log");
        let mut h = Health::new(Some(f.clone()));
        h.note("admin", "line one\nline two");
        let again = Health::new(Some(f));
        assert_eq!(again.events()[0].what, "line one line two");
        let _ = std::fs::remove_dir_all(&d);
    }

    /// A torn final row must not consume the first event after restarting.
    #[test]
    fn health_recovers_and_rotates_after_a_torn_row() {
        let f = std::env::temp_dir().join(format!("health-torn-{}.log", std::process::id()));
        std::fs::write(&f, b"{bad").unwrap();
        let mut h = Health::new(Some(f.clone()));
        h.note("admin", "first");
        assert_eq!(Health::new(Some(f.clone())).events()[0].what, "first");
        for i in 0..(LOG_KEEP * 3) {
            h.note("admin", &i.to_string());
        }
        let saved = Health::new(Some(f.clone())).events();
        assert_eq!(saved, h.events());
        assert_eq!(saved.len(), LOG_KEEP);
        assert!(std::fs::read_to_string(&f).unwrap().lines().count() <= LOG_KEEP * 2);
        std::fs::remove_file(f).unwrap();
    }

    #[test]
    fn damaged_settings_come_back_from_the_backup() {
        let d = std::env::temp_dir().join(format!("ds-heal-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        let f = d.join("settings.json");
        std::fs::write(&f, "{\"a\":1}").unwrap();
        assert!(heal_settings(&f).is_none());
        std::fs::write(&f, "{\"a\":").unwrap();
        assert!(heal_settings(&f).is_some());
        assert_eq!(std::fs::read_to_string(&f).unwrap(), "{\"a\":1}");
        let _ = std::fs::remove_dir_all(&d);
    }
}
