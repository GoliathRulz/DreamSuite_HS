//! Bounded recent JSONL records for Mission evidence.
//! Flow: seek from EOF, stop at a complete boundary, validate length again.
//! Works with: managed.rs, remote_runner.rs, validation.rs and watch.rs.
use std::io::{self, Read, Seek, SeekFrom};
use std::path::Path;

/// Read a small page first. Avoid loading years of history for one status update.
const PAGE: u64 = 16384;
/// Refuse unusually large records instead of reading without a limit.
const LIMIT: u64 = 8 * 1024 * 1024;

/// Read from an open stream. Do not parse a partial leading line or reuse an older pass on corruption.
fn read_recent(input: &mut (impl Read + Seek), rows: usize) -> io::Result<String> {
    let end = input.seek(SeekFrom::End(0))?;
    let mut size = PAGE.min(end);
    let mut bytes = Vec::new();
    loop {
        input.seek(SeekFrom::Start(end - size))?;
        bytes.resize(size as usize, 0);
        input.read_exact(&mut bytes)?;
        let boundary = bytes
            .iter()
            .enumerate()
            .rev()
            .filter(|(_, c)| **c == b'\n')
            .nth(rows)
            .map(|(i, _)| i + 1);
        if let Some(start) = boundary.or_else(|| (size == end).then_some(0)) {
            if input.seek(SeekFrom::End(0))? != end {
                return Err(io::Error::other("History changed. Refresh."));
            }
            bytes.drain(..start);
            return String::from_utf8(bytes).map_err(|_| io::Error::other("Invalid history encoding."));
        }
        if size == LIMIT {
            return Err(io::Error::other("Recent records exceed the review limit."));
        }
        size = (size * 2).min(end).min(LIMIT);
    }
}

/// Fixed log locations, no links or paths supplied by a renderer.
pub fn recent(dir: &Path, watches: bool, rows: usize) -> io::Result<String> {
    let parts = if watches {
        [".dreamsuite", "deploy-watch.jsonl"]
    } else {
        [".harness", "runs.jsonl"]
    };
    let path = crate::under_no_link(dir, &parts).map_err(|_| io::Error::other("Unsafe history path."))?;
    if !std::fs::metadata(&path)?.is_file() {
        return Err(io::Error::other("Expected a history file."));
    }
    read_recent(&mut std::fs::File::open(path)?, rows)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;
    /// Include partial final writes so a caller can never silently fall back to a prior success.
    #[test]
    fn bounded_tail_keeps_utf8_and_partial_records() {
        let prefix = "a".repeat(1024 * 1024);
        let text = format!("{prefix}\nélan\r\npass\n{{");
        let last = read_recent(&mut Cursor::new(text), 2).unwrap();
        assert_eq!(last, "élan\r\npass\n{");
        assert!(last.capacity() <= PAGE as usize);
        let long = format!("{prefix}\n{}\n", "x".repeat(20000));
        assert_eq!(read_recent(&mut Cursor::new(long), 1).unwrap().len(), 20001);
        assert!(read_recent(&mut Cursor::new(Vec::<u8>::new()), 1).unwrap().is_empty());
    }
}
