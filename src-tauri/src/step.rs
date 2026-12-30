//! Lifetime of a finite tool invocation. Persistent servers and interactive apps own separate lifetimes.
//! Flow: isolate the child before it runs, close its group before joining pipe readers, reap on every return.
//! Works with: engine.rs, initiate.rs, keyhand.rs, crew.rs and agentcfg.rs.

use std::io;
use std::process::{Child, Command, ExitStatus};

/// A step owns the OS resources that keep its child tree alive.
pub struct Step {
    child: Child,
    #[cfg(windows)]
    job: Option<std::os::windows::io::OwnedHandle>,
    finished: bool,
}

impl std::ops::Deref for Step {
    type Target = Child;
    /// Access pipes and the id without transferring child ownership.
    fn deref(&self) -> &Child {
        &self.child
    }
}

impl std::ops::DerefMut for Step {
    /// Take the redirected pipes before starting readers.
    fn deref_mut(&mut self) -> &mut Child {
        &mut self.child
    }
}

impl Step {
    /// Put finite tasks in a distinct group, never the caller's group.
    pub fn spawn(cmd: &mut Command) -> io::Result<Self> {
        #[cfg(unix)]
        {
            use std::os::unix::process::CommandExt;
            cmd.process_group(0);
        }
        #[cfg(windows)]
        let job = windows_job::prepare(cmd)?;
        let child = cmd.spawn()?;
        let step = Self {
            child,
            #[cfg(windows)]
            job: Some(job),
            finished: false,
        };
        #[cfg(windows)]
        windows_job::attach(&step.child, step.job.as_ref().expect("new job"))?;
        Ok(step)
    }

    /// A descendant may still hold an inherited pipe after its parent exits.
    pub fn try_wait(&mut self) -> io::Result<Option<ExitStatus>> {
        // Release inherited pipes on wait errors too, before callers join their readers.
        let status = self.child.try_wait();
        if !matches!(status, Ok(None)) {
            self.finish();
        }
        status
    }

    /// Reap a blocking invocation before releasing any helpers it left behind.
    pub fn wait(&mut self) -> io::Result<ExitStatus> {
        let status = self.child.wait();
        self.finish();
        status
    }

    /// Stop only the owned tree. A repeated call must never act on a recycled id.
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        #[cfg(windows)]
        drop(self.job.take());
        #[cfg(unix)]
        {
            // SAFETY: the child was created with process_group(0). Never pass zero or the caller's group.
            if let Ok(pid) = i32::try_from(self.child.id()) {
                if pid > 1 {
                    unsafe {
                        libc::killpg(pid, libc::SIGKILL);
                    }
                }
            }
        }
        if !matches!(self.child.try_wait(), Ok(Some(_))) {
            let _ = self.child.kill();
            let _ = self.child.wait();
        }
    }
}

impl Drop for Step {
    /// Errors, cancellation and early returns must use the same cleanup path.
    fn drop(&mut self) {
        self.finish();
    }
}

#[cfg(windows)]
mod windows_job {
    use super::*;
    use std::os::windows::{
        io::{AsRawHandle, FromRawHandle, OwnedHandle},
        process::CommandExt,
    };
    use windows::Win32::{
        Foundation::HANDLE,
        System::{
            Diagnostics::ToolHelp::{
                CreateToolhelp32Snapshot, Thread32First, Thread32Next, TH32CS_SNAPTHREAD, THREADENTRY32,
            },
            JobObjects::{
                AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation, SetInformationJobObject,
                JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
            },
            Threading::{
                GetProcessIdOfThread, OpenThread, ResumeThread, CREATE_NO_WINDOW, CREATE_SUSPENDED,
                THREAD_QUERY_LIMITED_INFORMATION, THREAD_SUSPEND_RESUME,
            },
        },
    };

    /// Configure a private non-inheritable job before the program can spawn helpers.
    pub fn prepare(cmd: &mut Command) -> io::Result<OwnedHandle> {
        cmd.creation_flags(CREATE_NO_WINDOW.0 | CREATE_SUSPENDED.0);
        let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
        limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        // SAFETY: the new handle immediately gains one owner. The limits live through the call.
        unsafe {
            let raw = CreateJobObjectW(None, None)?;
            let job = OwnedHandle::from_raw_handle(raw.0);
            SetInformationJobObject(
                raw,
                JobObjectExtendedLimitInformation,
                std::ptr::from_ref(&limits).cast(),
                std::mem::size_of_val(&limits) as u32,
            )?;
            Ok(job)
        }
    }

    /// Release only our child's initial thread after the job has accepted the process.
    pub fn attach(child: &Child, job: &OwnedHandle) -> io::Result<()> {
        // SAFETY: all handles stay owned throughout. Recheck thread ownership on the open handle.
        unsafe {
            AssignProcessToJobObject(HANDLE(job.as_raw_handle()), HANDLE(child.as_raw_handle()))?;
            let snap = OwnedHandle::from_raw_handle(CreateToolhelp32Snapshot(TH32CS_SNAPTHREAD, 0)?.0);
            let raw = HANDLE(snap.as_raw_handle());
            let mut row = THREADENTRY32 {
                dwSize: std::mem::size_of::<THREADENTRY32>() as u32,
                ..Default::default()
            };
            Thread32First(raw, &mut row)?;
            loop {
                if row.th32OwnerProcessID == child.id() {
                    let thread = OwnedHandle::from_raw_handle(
                        OpenThread(
                            THREAD_SUSPEND_RESUME | THREAD_QUERY_LIMITED_INFORMATION,
                            false,
                            row.th32ThreadID,
                        )?
                        .0,
                    );
                    let handle = HANDLE(thread.as_raw_handle());
                    if GetProcessIdOfThread(handle) == child.id() && ResumeThread(handle) == 1 {
                        return Ok(());
                    }
                    return Err(io::Error::other("Could not start the isolated step"));
                }
                Thread32Next(raw, &mut row)?;
            }
        }
    }
}

/// Drain even a stream with no newline, without allocating an unbounded line.
pub fn lines(input: impl std::io::Read, mut emit: impl FnMut(&[u8]) -> bool) -> io::Result<()> {
    use std::io::{BufRead, Read};
    let mut reader = io::BufReader::new(input);
    let mut chunk = Vec::new();
    loop {
        chunk.clear();
        if reader.by_ref().take(64 * 1024).read_until(b'\n', &mut chunk)? == 0 || !emit(&chunk) {
            return Ok(());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::Stdio;
    use std::time::{Duration, Instant};

    /// A writer without a line break cannot force a full allocation or drop later output.
    #[test]
    fn bounded_lines_drain_the_whole_stream() {
        let bytes = vec![b'x'; 2_000_001];
        let mut total = 0;
        lines(bytes.as_slice(), |part| {
            assert!(part.len() <= 65536);
            total += part.len();
            true
        })
        .unwrap();
        assert_eq!(total, bytes.len());
    }

    /// Check that the key runner joins the readers even when a grandchild inherits stderr.
    #[test]
    fn timeout_closes_inherited_pipes() {
        let mut cmd = Command::new("node");
        cmd.args(["-e", "require('node:child_process').spawn(process.execPath,['-e','setTimeout(()=>{},12000)'],{stdio:'inherit'}); console.error('running')"]);
        let start = Instant::now();
        let (code, text) = crate::keyhand::run_child(cmd, &[], Duration::from_secs(2)).unwrap();
        assert_eq!(code, -2);
        assert!(text.contains("running") && start.elapsed() < Duration::from_secs(9));
    }

    /// Run alone so unrelated tests cannot change the process-wide handle count.
    #[cfg(windows)]
    #[test]
    #[ignore = "run in an isolated test process to measure native handles"]
    fn windows_handle_soak() {
        use windows::Win32::System::Threading::{GetCurrentProcess, GetProcessHandleCount};
        let count = || {
            let mut handles = 0;
            // SAFETY: the pseudo-handle is local and the output points to a live integer.
            unsafe {
                GetProcessHandleCount(GetCurrentProcess(), &mut handles).unwrap();
            }
            handles
        };
        steps_release_descendants_and_pipes();
        let before = count();
        for round in 1..=12 {
            steps_release_descendants_and_pipes();
            let after = count();
            println!("cycle {round}: {before} baseline, {after} open");
            assert!(after <= before + 2);
        }
    }

    /// Exercise real descendants that inherit pipes and would survive both a normal exit and a cancellation.
    #[test]
    fn steps_release_descendants_and_pipes() {
        use std::io::Read;
        for end in ["success", "failure", "stop", "drop"] {
            let mut cmd = Command::new("node");
            cmd.args(["-e", r#"const c=require('node:child_process').spawn(process.execPath,['-e','setTimeout(()=>console.log("leftover"),8000)'],{stdio:'inherit'});
c.once('spawn',()=>{ console.log('ready'); if(process.argv[1]==='success')process.exit(0);if(process.argv[1]==='failure')process.exit(7) });"#, end])
                .stdout(Stdio::piped()).stdin(Stdio::null());
            let mut step = Step::spawn(&mut cmd).unwrap();
            let mut out = step.stdout.take().unwrap();
            let mut ready = [0; 6];
            out.read_exact(&mut ready).unwrap();
            assert_eq!(&ready, b"ready\n");
            let now = Instant::now();
            if end == "stop" {
                step.finish();
                step.finish();
            } else if end != "drop" {
                loop {
                    if let Some(status) = step.try_wait().unwrap() {
                        assert_eq!(status.success(), end == "success");
                        break;
                    }
                    assert!(now.elapsed() < Duration::from_secs(4));
                    std::thread::sleep(Duration::from_millis(10));
                }
            }
            drop(step);
            let mut rest = Vec::new();
            out.read_to_end(&mut rest).unwrap();
            assert!(rest.is_empty() && now.elapsed() < Duration::from_secs(5), "{end}");
        }
    }
}
