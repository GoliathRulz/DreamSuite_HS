//! Shared operations for append-only local event histories.
//! Flow: separate torn records, append a complete line, read only requested recent rows.
//! Works with: keyhand.rs, keyhand_link.rs and health.rs.
use std::path::Path;

/// Keep the first event after an interrupted append on its own line.
pub fn separator(f: &mut std::fs::File) -> std::io::Result<bool> {
    use std::io::{Read, Seek, SeekFrom};
    if f.metadata()?.len() == 0 {
        return Ok(false);
    }
    f.seek(SeekFrom::End(-1))?;
    let mut byte = [0];
    f.read_exact(&mut byte)?;
    Ok(byte[0] != b'\n')
}

/// Serialize concurrent appends within this process and never truncate the history.
pub fn append<T: serde::Serialize>(file: &Path, row: &T) -> std::io::Result<()> {
    use std::io::Write;
    static WRITER: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _guard = WRITER.lock().unwrap_or_else(|e| e.into_inner());
    let mut f = std::fs::OpenOptions::new()
        .create(true)
        .read(true)
        .append(true)
        .open(file)?;
    let mut line = Vec::new();
    if separator(&mut f)? {
        line.push(b'\n');
    }
    serde_json::to_writer(&mut line, row)?;
    line.push(b'\n');
    f.write_all(&line)
}

/// Walk backward in fixed blocks without materializing the whole history.
pub fn recent<T: serde::de::DeserializeOwned>(file: &Path, limit: usize, max: u64) -> Vec<T> {
    if limit == 0 {
        return vec![];
    }
    use std::io::{Read, Seek, SeekFrom};
    let Ok(mut f) = std::fs::File::open(file) else {
        return vec![];
    };
    let Ok(mut pos) = f.seek(SeekFrom::End(0)) else {
        return vec![];
    };
    let floor = pos.saturating_sub(max);
    let mut rows = Vec::new();
    let mut block = [0u8; 8192];
    let mut line = Vec::new();
    while pos > floor {
        let n = (pos - floor).min(block.len() as u64) as usize;
        pos -= n as u64;
        if f.seek(SeekFrom::Start(pos)).is_err() || f.read_exact(&mut block[..n]).is_err() {
            return rows;
        }
        for &byte in block[..n].iter().rev() {
            if byte != b'\n' {
                line.push(byte);
                continue;
            }
            line.reverse();
            if let Ok(row) = serde_json::from_slice(&line) {
                rows.push(row);
                if rows.len() == limit {
                    return rows;
                }
            }
            line.clear();
        }
    }
    if pos == 0 {
        line.reverse();
        if let Ok(row) = serde_json::from_slice(&line) {
            rows.push(row);
        }
    }
    rows
}
