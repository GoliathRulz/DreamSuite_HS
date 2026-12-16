//! Local machine health: "a status bar that shows the Drive Storage ... for the drive that the harness is on", and a
//! tab with "all the stats about the machine the user is running it on: CPU % used; Memory % used; Disk Usage; etc."
//! with "a slice of each of the charts showing the usage of the resources by the harness in comparison to the rest of
//! the machine".
//!
//! Read only: it reads the operating system's own counters through the sysinfo crate and changes nothing. The page
//! passes nothing in. "The harness" here is this app's process and every process it started, at any depth (the bundled
//! Node, git, the kit's checks), found by walking parent ids; a process the harness did not start (another app, a
//! service) counts as the rest of the machine. Network traffic has no per-process counter, so it has no slice.
//! Flow: the Monitor samples CPU, memory, disks and the app's own processes on request; drive_space and machine_health
//! in lib.rs read it for the storage bar and This machine.
//! Works with: lib.rs (drive_space, machine_health), ui/app-vault.js (storage bar),
//! ui/app-machine.js (This machine charts).

use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};
use sysinfo::{Disks, Networks, Pid, ProcessesToUpdate, System};

/// Free space levels.
pub const LOW_FREE: f64 = 0.10;
pub const CRITICAL_FREE: f64 = 0.05;
/// The workspace's size is counted at most this often, and gives up after this many entries or this long.
const SIZE_EVERY: Duration = Duration::from_secs(300);
const SIZE_MAX_ENTRIES: u64 = 400_000;
const SIZE_MAX_TIME: Duration = Duration::from_secs(4);
const TOP: usize = 8;

#[derive(Debug, Serialize, Clone, PartialEq)]
pub struct Drive {
    pub mount: String,
    pub name: String,
    pub file_system: String,
    pub kind: String,
    pub removable: bool,
    pub total: u64,
    pub free: u64,
    /// True for the drive the workspace is on.
    pub harness: bool,
    /// "ok", "low" (under 10% free, yellow) or "critical" (under 5% free, red).
    pub level: String,
}

#[derive(Debug, Serialize)]
pub struct DriveSpace {
    pub workspace: String,
    pub drive: Option<Drive>,
}

#[derive(Debug, Serialize, Clone)]
pub struct Proc {
    pub name: String,
    /// Share of the whole machine's CPU (all cores together), 0 to 100.
    pub cpu: f32,
    pub memory: u64,
    pub harness: bool,
}

#[derive(Debug, Serialize)]
pub struct Health {
    pub os: String,
    pub host: String,
    pub uptime_s: u64,
    pub cpu_brand: String,
    pub cores_logical: usize,
    pub cores_physical: Option<usize>,
    /// Seconds since the last reading, which the rates below cover. 0 on the very first reading.
    pub span_s: f64,
    pub cpu: f32,
    pub cpu_harness: f32,
    pub cpu_cores: Vec<f32>,
    pub mem_total: u64,
    pub mem_used: u64,
    pub mem_harness: u64,
    pub swap_total: u64,
    pub swap_used: u64,
    /// Bytes a second read from and written to disk by every process, and by the harness.
    pub disk_read: u64,
    pub disk_write: u64,
    pub disk_read_harness: u64,
    pub disk_write_harness: u64,
    pub net_rx: u64,
    pub net_tx: u64,
    pub processes: usize,
    pub processes_harness: usize,
    pub top: Vec<Proc>,
    pub drives: Vec<Drive>,
    pub workspace: String,
    /// The workspace folder's size on disk, counted every few minutes; None until the first count ends.
    pub workspace_bytes: Option<u64>,
    /// True when the count stopped at its limit, so the size is at least this much.
    pub workspace_partial: bool,
}

pub struct Monitor {
    sys: System,
    disks: Disks,
    nets: Networks,
    last: Instant,
    first: bool,
    size: Option<(PathBuf, Instant, u64, bool)>,
}

impl Monitor {
    /// Makes the monitor and takes a first sample so later readings have a base.
    pub fn new() -> Result<Self, String> {
        let mut sys = System::new().map_err(|e| format!("cannot read this machine's counters: {e}"))?;
        sys.refresh_cpu_usage();
        sys.refresh_memory();
        sys.refresh_processes(ProcessesToUpdate::All, true);
        let disks = Disks::new_with_refreshed_list().map_err(|e| format!("cannot list the drives: {e}"))?;
        let nets = Networks::new_with_refreshed_list().map_err(|e| format!("cannot list the network adapters: {e}"))?;
        Ok(Monitor {
            sys,
            disks,
            nets,
            last: Instant::now(),
            first: true,
            size: None,
        })
    }

    /// The drive the workspace is on, fresh.
    pub fn drive_space(&mut self, workspace: &Path) -> DriveSpace {
        self.disks.refresh(true);
        let drives = drives(&self.disks, workspace);
        DriveSpace {
            workspace: shown(workspace),
            drive: drives.into_iter().find(|d| d.harness),
        }
    }

    /// Samples the machine now and splits use between the harness and the rest.
    pub fn health(&mut self, workspace: &Path) -> Health {
        self.sys.refresh_cpu_usage();
        self.sys.refresh_memory();
        self.sys.refresh_processes(ProcessesToUpdate::All, true);
        self.disks.refresh(true);
        self.nets.refresh(true);
        let span = self.last.elapsed().as_secs_f64();
        self.last = Instant::now();
        let first = std::mem::replace(&mut self.first, false);
        let per_s = |bytes: u64| {
            if first || span <= 0.0 {
                0
            } else {
                (bytes as f64 / span).round() as u64
            }
        };

        let cores = self.sys.cpus().len().max(1);
        let mine = sysinfo::get_current_pid().ok();
        let parents: HashMap<Pid, Option<Pid>> = self.sys.processes().iter().map(|(p, x)| (*p, x.parent())).collect();
        let harness = family(mine, &parents);

        let (mut cpu_h, mut mem_h, mut rd, mut wr, mut rd_h, mut wr_h) = (0f32, 0u64, 0u64, 0u64, 0u64, 0u64);
        let mut procs: Vec<Proc> = Vec::with_capacity(self.sys.processes().len());
        for (pid, p) in self.sys.processes() {
            let is_h = harness.contains(pid);
            let cpu = p.cpu_usage() / cores as f32;
            let du = p.disk_usage();
            rd += du.read_bytes;
            wr += du.written_bytes;
            if is_h {
                cpu_h += cpu;
                mem_h += p.memory();
                rd_h += du.read_bytes;
                wr_h += du.written_bytes;
            }
            procs.push(Proc {
                name: p.name().to_string_lossy().into_owned(),
                cpu,
                memory: p.memory(),
                harness: is_h,
            });
        }
        procs.sort_by(|a, b| {
            b.cpu
                .partial_cmp(&a.cpu)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then(b.memory.cmp(&a.memory))
        });
        procs.truncate(TOP);

        let (mut rx, mut tx) = (0u64, 0u64);
        for (_, n) in &self.nets {
            rx += n.received();
            tx += n.transmitted();
        }

        let (ws_bytes, ws_partial) = self.workspace_size(workspace);
        Health {
            os: System::long_os_version().unwrap_or_default(),
            host: System::host_name().unwrap_or_default(),
            uptime_s: System::uptime().unwrap_or(0),
            cpu_brand: self
                .sys
                .cpus()
                .first()
                .map(|c| c.brand().trim().to_string())
                .unwrap_or_default(),
            cores_logical: self.sys.cpus().len(),
            cores_physical: System::physical_core_count().ok(),
            span_s: if first { 0.0 } else { (span * 10.0).round() / 10.0 },
            cpu: self.sys.global_cpu_usage().clamp(0.0, 100.0),
            cpu_harness: cpu_h.clamp(0.0, 100.0),
            cpu_cores: self.sys.cpus().iter().map(|c| c.usage().clamp(0.0, 100.0)).collect(),
            mem_total: self.sys.total_memory(),
            mem_used: self.sys.used_memory(),
            mem_harness: mem_h,
            swap_total: self.sys.total_swap(),
            swap_used: self.sys.used_swap(),
            disk_read: per_s(rd),
            disk_write: per_s(wr),
            disk_read_harness: per_s(rd_h),
            disk_write_harness: per_s(wr_h),
            net_rx: per_s(rx),
            net_tx: per_s(tx),
            processes: self.sys.processes().len(),
            processes_harness: harness.len(),
            top: procs,
            drives: drives(&self.disks, workspace),
            workspace: shown(workspace),
            workspace_bytes: ws_bytes,
            workspace_partial: ws_partial,
        }
    }

    /// The workspace folder's size, counted now and then, and whether the count stopped early.
    fn workspace_size(&mut self, workspace: &Path) -> (Option<u64>, bool) {
        let fresh = matches!(&self.size, Some((p, at, _, _)) if p == workspace && at.elapsed() < SIZE_EVERY);
        if !fresh {
            let (bytes, partial) = size_of(workspace, SIZE_MAX_ENTRIES, SIZE_MAX_TIME);
            self.size = Some((workspace.to_path_buf(), Instant::now(), bytes, partial));
        }
        match &self.size {
            Some((_, _, b, p)) => (Some(*b), *p),
            None => (None, false),
        }
    }
}

/// `root` and every process whose parent chain leads to it.
fn family(root: Option<Pid>, parents: &HashMap<Pid, Option<Pid>>) -> HashSet<Pid> {
    let mut out = HashSet::new();
    let Some(root) = root else { return out };
    out.insert(root);
    let mut kids: HashMap<Pid, Vec<Pid>> = HashMap::new();
    for (p, parent) in parents {
        if let Some(pp) = parent {
            if pp != p {
                kids.entry(*pp).or_default().push(*p);
            }
        }
    }
    let mut todo = vec![root];
    while let Some(p) = todo.pop() {
        for k in kids.get(&p).map(|v| v.as_slice()).unwrap_or(&[]) {
            if out.insert(*k) {
                todo.push(*k);
            }
        }
    }
    out
}

/// A path as Windows shows it, without the long path prefix.
fn shown(p: &Path) -> String {
    dunce::simplified(p).display().to_string()
}

/// Every drive with its free and total space, marking the workspace's drive.
fn drives(disks: &Disks, workspace: &Path) -> Vec<Drive> {
    let ws = dunce::canonicalize(workspace).unwrap_or_else(|_| workspace.to_path_buf());
    // The workspace's drive is the one with the longest mount point the workspace sits under.
    let best = disks
        .iter()
        .filter(|d| ws.starts_with(d.mount_point()))
        .map(|d| d.mount_point().as_os_str().len())
        .max();
    let mut seen = HashSet::new();
    let mut out: Vec<Drive> = disks
        .iter()
        .filter(|d| d.total_space() > 0 && seen.insert(d.mount_point().to_path_buf()))
        .map(|d| {
            let (total, free) = (d.total_space(), d.available_space().min(d.total_space()));
            Drive {
                mount: shown(d.mount_point()),
                name: d.name().to_string_lossy().into_owned(),
                file_system: d.file_system().to_string_lossy().into_owned(),
                kind: match d.kind() {
                    sysinfo::DiskKind::SSD => "SSD",
                    sysinfo::DiskKind::HDD => "HDD",
                    _ => "",
                }
                .to_string(),
                removable: d.is_removable(),
                total,
                free,
                harness: Some(d.mount_point().as_os_str().len()) == best && ws.starts_with(d.mount_point()),
                level: level(free, total).to_string(),
            }
        })
        .collect();
    out.sort_by(|a, b| b.harness.cmp(&a.harness).then(a.mount.cmp(&b.mount)));
    out
}

/// The storage level word: low under 10 percent free, critical under 5.
pub fn level(free: u64, total: u64) -> &'static str {
    if total == 0 {
        return "ok";
    }
    let share = free as f64 / total as f64;
    if share < CRITICAL_FREE {
        "critical"
    } else if share < LOW_FREE {
        "low"
    } else {
        "ok"
    }
}

/// Bytes under `root`, never following a link, stopping at `max_entries` or `max_time`. Returns (bytes, stopped early).
pub fn size_of(root: &Path, max_entries: u64, max_time: Duration) -> (u64, bool) {
    let start = Instant::now();
    let (mut bytes, mut seen) = (0u64, 0u64);
    let mut todo = vec![root.to_path_buf()];
    while let Some(dir) = todo.pop() {
        let Ok(list) = std::fs::read_dir(&dir) else { continue };
        for e in list.flatten() {
            seen += 1;
            if seen > max_entries || start.elapsed() > max_time {
                return (bytes, true);
            }
            let Ok(m) = std::fs::symlink_metadata(e.path()) else {
                continue;
            };
            if m.is_dir() {
                todo.push(e.path());
            } else if m.is_file() {
                bytes += m.len();
            }
        }
    }
    (bytes, false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn family_takes_children_at_any_depth_and_nothing_else() {
        let p = |n: usize| Pid::from(n);
        let parents: HashMap<Pid, Option<Pid>> = [
            (p(1), None),
            (p(10), Some(p(1))),
            (p(11), Some(p(10))),
            (p(12), Some(p(11))),
            (p(20), Some(p(1))),
            (p(30), Some(p(30))),
        ]
        .into_iter()
        .collect();
        let f = family(Some(p(10)), &parents);
        assert_eq!(f, [p(10), p(11), p(12)].into_iter().collect());
        assert!(family(None, &parents).is_empty());
    }

    #[test]
    fn levels_are_ten_and_five_percent_free() {
        assert_eq!(level(10, 100), "ok");
        assert_eq!(level(9, 100), "low");
        assert_eq!(level(5, 100), "low");
        assert_eq!(level(4, 100), "critical");
        assert_eq!(level(0, 0), "ok");
    }

    #[test]
    fn size_counts_files_and_stops_at_its_limit() {
        let d = std::env::temp_dir().join(format!("ds-size-{}", std::process::id()));
        std::fs::create_dir_all(d.join("a/b")).unwrap();
        std::fs::write(d.join("one"), vec![0u8; 100]).unwrap();
        std::fs::write(d.join("a/b/two"), vec![0u8; 50]).unwrap();
        assert_eq!(size_of(&d, 1000, Duration::from_secs(5)), (150, false));
        assert!(size_of(&d, 1, Duration::from_secs(5)).1);
        std::fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn a_reading_of_this_machine_has_sane_numbers() {
        let mut m = Monitor::new().unwrap();
        std::thread::sleep(sysinfo::MINIMUM_CPU_UPDATE_INTERVAL);
        let h = m.health(&std::env::temp_dir());
        assert!(h.mem_total > 0 && h.mem_used <= h.mem_total);
        assert!(h.cores_logical > 0 && h.cpu_cores.len() == h.cores_logical);
        assert!(
            h.processes_harness >= 1 && h.mem_harness > 0,
            "this test process counts as the harness"
        );
        assert!(h.cpu_harness <= h.cpu + 100.0);
        assert!(h.top.len() <= TOP);
        assert!(h.drives.iter().filter(|d| d.harness).count() <= 1);
    }
}
