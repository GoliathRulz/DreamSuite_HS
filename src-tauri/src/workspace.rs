//! The one folder the app works in. It makes its own subfolders and answers whether a path is inside it; a path that
//! leaves the root, or runs through a link, is refused.

use std::fs;
use std::path::{Component, Path, PathBuf};

pub const SUBFOLDERS: [&str; 6] = ["projects", "kit", "amazing3d", "runs", "backups", "quarantine"];

pub struct Workspace {
    root: PathBuf,
}

impl Workspace {
    /// Makes the root and its subfolders when missing, then holds the root's real location.
    pub fn open(root: &Path) -> Result<Self, String> {
        for sub in SUBFOLDERS {
            fs::create_dir_all(root.join(sub)).map_err(|e| format!("cannot make the workspace folder {sub}: {e}"))?;
        }
        let meta = fs::symlink_metadata(root).map_err(|e| e.to_string())?;
        if meta.file_type().is_symlink() {
            return Err(format!("the workspace {} is a link, refused", root.display()));
        }
        let root = dunce::canonicalize(root).map_err(|e| format!("cannot resolve the workspace: {e}"))?;
        Ok(Workspace { root })
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    /// The real path of `rel` under the root, or an error when it would leave the root or pass through a link.
    pub fn resolve(&self, rel: &str) -> Result<PathBuf, String> {
        let rel_path = Path::new(rel);
        for c in rel_path.components() {
            match c {
                Component::Normal(_) => {}
                _ => return Err(format!("not a plain path inside the workspace: {rel}")),
            }
        }
        let mut cur = self.root.clone();
        for c in rel_path.components() {
            cur.push(c);
            if let Ok(meta) = fs::symlink_metadata(&cur) {
                if meta.file_type().is_symlink() {
                    return Err(format!("the path runs through a link, refused: {}", cur.display()));
                }
            }
        }
        if let Ok(real) = dunce::canonicalize(&cur) {
            if !real.starts_with(&self.root) {
                return Err(format!("the path leaves the workspace: {rel}"));
            }
            return Ok(real);
        }
        Ok(cur)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("hs-ws-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        d
    }

    #[test]
    fn makes_every_subfolder() {
        let d = temp("make");
        let ws = Workspace::open(&d).unwrap();
        for sub in SUBFOLDERS {
            assert!(ws.root().join(sub).is_dir());
        }
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn refuses_parent_and_absolute_paths() {
        let d = temp("escape");
        let ws = Workspace::open(&d).unwrap();
        assert!(ws.resolve("../outside").is_err());
        assert!(ws.resolve("projects/../../outside").is_err());
        assert!(ws.resolve("/etc/passwd").is_err());
        assert!(ws.resolve("projects/app").is_ok());
        fs::remove_dir_all(&d).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn refuses_a_link_inside() {
        let d = temp("link");
        let ws = Workspace::open(&d).unwrap();
        std::os::unix::fs::symlink("/tmp", ws.root().join("projects/out")).unwrap();
        assert!(ws.resolve("projects/out/file").is_err());
        fs::remove_dir_all(&d).unwrap();
    }
}
