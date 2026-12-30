//! The Amazing3D Studio as a local client. The studio's own pages come from the app's checked kit: the signed,
//! hash-checked Amazing3D release once one is installed (install.rs, the live kit), else the copy built into the app.
//! They open in up to four windows of their own, each placed on any screen, served by the `a3d` address scheme from
//! this module.
//!
//! The rules are the kit Admin's (kit/admin/amazing3d-studio.mjs, studioRoute), ported to Rust so no server runs: the
//! studio's code files by name only (studio/, help/, engine/, ground/ and five top files, known kinds only), the
//! boarded mission's model library (an empty one when it has none), its models under assets/models/ and its walking
//! surfaces under assets/amazing3d/surfaces/, each by a fixed pattern; GET and HEAD only; never `..`, never a link out
//! of its folder. Read only: nothing here writes. The studio windows have no app permissions (no capability names
//! them), so their pages cannot call any app command.
//! Flow: lib.rs registers the scheme (serve) and the commands a3d_status, a3d_open, a3d_place; open builds the address
//! and the window label; route answers one request.
//! Works with: lib.rs (the scheme, the commands, the lock hiding studio windows), install.rs (the live kit),
//! ui/app-start.js (the Amazing3D Studio panel), kit/amazing3d/studio/.

use std::path::{Path, PathBuf};

/// Separate, permissionless viewer for the local desktop library. Never use it as a Mission root.
pub const DESKTOP: &str = "a3d-library";

/// Resolve only the companion's standard local project. Reject links and redirected subfolders.
pub fn desktop_project(data: &Path) -> Option<PathBuf> {
    let mut dir = data.to_path_buf();
    for name in [
        "io.github.goliathrulz.amazing3d",
        "project",
        "assets",
        "models",
        "library.json",
    ] {
        dir.push(name);
        let info = dir.symlink_metadata().ok()?;
        if info.is_symlink() {
            return None;
        }
        #[cfg(windows)]
        if std::os::windows::fs::MetadataExt::file_attributes(&info) & 0x400 != 0 {
            return None;
        }
    }
    let info = dir.metadata().ok()?;
    if !info.is_file() || info.len() > 8 * 1024 * 1024 {
        return None;
    }
    Some(dir.ancestors().nth(3)?.to_path_buf())
}

/// How many studio windows may be open at once (one per screen is the usual).
pub const MAX_WINDOWS: u8 = 4;

/// The window label for studio window n (1 to MAX_WINDOWS), or an error.
pub fn label(n: u8) -> Result<String, String> {
    if (1..=MAX_WINDOWS).contains(&n) {
        Ok(format!("a3d-{n}"))
    } else {
        Err(format!("Pick studio window 1 to {MAX_WINDOWS}."))
    }
}

/// The studio's start address on this platform (Windows serves custom schemes as http://<scheme>.localhost).
pub fn start_url() -> &'static str {
    if cfg!(windows) {
        "http://a3d.localhost/amazing3d/"
    } else {
        "a3d://localhost/amazing3d/"
    }
}

/// Navigation a studio window may make: its own scheme only.
pub fn own_page(u: &tauri::Url) -> bool {
    u.scheme() == "a3d" || (matches!(u.scheme(), "http" | "https") && u.host_str() == Some("a3d.localhost"))
}

/// The studio's content policy: same-origin code only, plus pictures and sounds made in the page (the kit's own).
pub const CSP: &str =
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; \
connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

/// The library a mission starts with: no pieces, the categories the studio's doors open (the kit's EMPTY_LIBRARY).
pub const EMPTY_LIBRARY: &str = r#"{"version":1,"categories":[{"id":"characters","name":"Characters","line":"People, creatures, birds and beasts."},{"id":"buildings","name":"Buildings","line":"Houses, shops, towers, walls and gates."},{"id":"devices","name":"Devices and machines","line":"Machines, carts, tools and contraptions."},{"id":"landscaping","name":"Landscaping","line":"Trees, bushes, rocks, grass and ground cover."},{"id":"props","name":"Props and gear","line":"Weapons, armour, furniture, signs and barrels."},{"id":"scenery","name":"Scenery sets","line":"Boards, rooms, paths and fence lines."}],"items":[]}"#;

/// The content type for a file kind the studio serves, or None for any other kind.
pub fn kind(ext: &str) -> Option<&'static str> {
    Some(match ext.to_ascii_lowercase().as_str() {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "txt" => "text/plain; charset=utf-8",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "glb" => "model/gltf-binary",
        "gltf" => "model/gltf+json",
        "bin" => "application/octet-stream",
        "ogg" => "audio/ogg",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        _ => return None,
    })
}

/// The file kinds the studio may serve, and the studio files that must sit at its top level.
const CODE: [&str; 9] = ["html", "js", "mjs", "css", "json", "txt", "png", "jpg", "webp"];
const TOP: [&str; 7] = [
    "project.mjs",
    "sculpt.mjs",
    "parts.mjs",
    "artaudit.mjs",
    "glb-bitmaps.js",
    "cues.js",
    "cues-data.js",
];

/// A file name the studio may name: a letter or digit first, then letters, digits, dot, dash or underscore, 81 at most.
fn name_ok(n: &str) -> bool {
    let b = n.as_bytes();
    !b.is_empty()
        && b.len() <= 81
        && b[0].is_ascii_alphanumeric()
        && b.iter().all(|c| c.is_ascii_alphanumeric() || b"._-".contains(c))
        && !n.contains("..")
}

/// A folder id: lower case letters, digits and dashes (the kit's [a-z0-9-]+).
fn id_ok(n: &str) -> bool {
    !n.is_empty()
        && n.len() <= 80
        && n.bytes()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
}

/// The extension of a file name, or "".
fn ext(n: &str) -> &str {
    n.rsplit_once('.').map(|(_, e)| e).unwrap_or("")
}

/// The studio code file a path names, or None (the kit's codeFile).
pub fn code_file(studio: &Path, p: &str) -> Option<PathBuf> {
    if p == "/amazing3d/" {
        return Some(studio.join("studio").join("index.html"));
    }
    let rest = p.strip_prefix("/amazing3d/")?;
    let (dir, file) = match rest.split_once('/') {
        Some((d, f)) => (Some(d), f),
        None => (None, rest),
    };
    if file.contains('/') || !name_ok(file) || !CODE.contains(&ext(file).to_ascii_lowercase().as_str()) {
        return None;
    }
    match dir {
        Some(d) if ["studio", "help", "engine", "ground"].contains(&d) => Some(studio.join(d).join(file)),
        Some(_) => None,
        None => TOP.contains(&file).then(|| studio.join(file)),
    }
}

/// The mission's model file a path names, or None: never outside <root>/assets/models/ (the kit's modelFile).
pub fn model_file(root: &Path, p: &str) -> Option<PathBuf> {
    let parts: Vec<&str> = p.strip_prefix("/assets/models/")?.split('/').collect();
    let (dir, sub, file) = match parts.as_slice() {
        [d, f] => (*d, None, *f),
        [d, s, f] => (*d, Some(*s), *f),
        _ => return None,
    };
    if !id_ok(&dir.to_ascii_lowercase())
        || sub.map(|s| !id_ok(&s.to_ascii_lowercase())).unwrap_or(false)
        || !name_ok(file)
        || kind(ext(file)).is_none()
    {
        return None;
    }
    let mut f = root.join("assets").join("models").join(dir);
    if let Some(s) = sub {
        f = f.join(s);
    }
    Some(f.join(file))
}

/// The mission's walking surface picture a path names, or None: <root>/assets/amazing3d/surfaces/<id>/<file>.webp.
pub fn surface_file(root: &Path, p: &str) -> Option<PathBuf> {
    let (id, file) = p.strip_prefix("/amazing3d/surfaces/")?.split_once('/')?;
    if !id_ok(id)
        || file.contains('/')
        || !name_ok(file)
        || !file.ends_with(".webp")
        || file.bytes().any(|c| c.is_ascii_uppercase())
    {
        return None;
    }
    Some(
        root.join("assets")
            .join("amazing3d")
            .join("surfaces")
            .join(id)
            .join(file),
    )
}

/// Reads a file only when its real path stays inside `inside` (no link leads out).
fn read_inside(f: &Path, inside: &Path) -> Option<Vec<u8>> {
    let real = std::fs::canonicalize(f).ok()?;
    let base = std::fs::canonicalize(inside).ok()?;
    if !real.starts_with(&base) || !real.is_file() {
        return None;
    }
    std::fs::read(real).ok()
}

/// One answer: status, content type, body, and whether it must not be kept (the mission's own files).
pub struct Answer {
    pub status: u16,
    pub kind: &'static str,
    pub body: Vec<u8>,
    pub no_store: bool,
}

/// Read only the companion's fixed Bin index. Missing means no models have been binned.
fn desktop_bin(root: &Path) -> Option<serde_json::Map<String, serde_json::Value>> {
    use std::io::Read;
    let file = root.join("bin.json");
    let info = match file.symlink_metadata() {
        Ok(info) => info,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Some(Default::default()),
        Err(_) => return None,
    };
    if !info.is_file() || info.is_symlink() || info.len() > 8 * 1024 * 1024 {
        return None;
    }
    #[cfg(windows)]
    if std::os::windows::fs::MetadataExt::file_attributes(&info) & 0x400 != 0 {
        return None;
    }
    let real = file.canonicalize().ok()?;
    if real.parent()? != root.canonicalize().ok()? {
        return None;
    }
    let mut bytes = Vec::new();
    std::fs::File::open(real)
        .ok()?
        .take(8 * 1024 * 1024 + 1)
        .read_to_end(&mut bytes)
        .ok()?;
    if bytes.len() > 8 * 1024 * 1024 {
        return None;
    }
    serde_json::from_slice(&bytes).ok()
}

/// Hide companion Bin entries and their model files. Mission windows use the ordinary route.
pub fn desktop_route(studio: &Path, project: Option<&Path>, method: &str, p: &str) -> Answer {
    let Some(root) = project else {
        return route(studio, None, method, p);
    };
    let model = p.strip_prefix("/assets/models/");
    if (method != "GET" && method != "HEAD") || (p != "/amazing3d/library.json" && model.is_none()) {
        return route(studio, project, method, p);
    }
    let Some(bin) = desktop_bin(root) else {
        return route(studio, None, method, p);
    };
    if let Some(path) = model {
        let id = path.split('/').next().unwrap_or_default().to_ascii_lowercase();
        if bin.contains_key(&id) {
            return route(studio, None, method, p);
        }
    }
    let mut answer = route(studio, project, method, p);
    if model.is_none() && !bin.is_empty() {
        let Ok(mut lib) = serde_json::from_slice::<serde_json::Value>(&answer.body) else {
            return route(studio, None, method, p);
        };
        let Some(items) = lib["items"].as_array_mut() else {
            return route(studio, None, method, p);
        };
        items.retain(|item| {
            item["id"]
                .as_str()
                .is_some_and(|id| !bin.contains_key(&id.to_ascii_lowercase()))
        });
        answer.body = serde_json::to_vec(&lib).unwrap_or_else(|_| EMPTY_LIBRARY.as_bytes().to_vec());
    }
    answer
}

/// Answers one studio request (the kit's studioRoute, read only, no sign-in: the window is the user's own).
pub fn route(studio: &Path, project: Option<&Path>, method: &str, p: &str) -> Answer {
    let nope = |status: u16, word: &str| Answer {
        status,
        kind: "text/plain; charset=utf-8",
        body: word.as_bytes().to_vec(),
        no_store: false,
    };
    if method != "GET" && method != "HEAD" {
        return nope(405, "Method not allowed");
    }
    if p == "/amazing3d/library.json" {
        let body = project
            .and_then(|r| read_inside(&r.join("assets/models/library.json"), r))
            .unwrap_or_else(|| EMPTY_LIBRARY.as_bytes().to_vec());
        return Answer {
            status: 200,
            kind: "application/json; charset=utf-8",
            body,
            no_store: true,
        };
    }
    if p.starts_with("/assets/models/") || p.starts_with("/amazing3d/surfaces/") {
        let Some(root) = project else {
            return nope(404, "Board a mission first");
        };
        let f = if p.starts_with("/assets/") {
            model_file(root, p)
        } else {
            surface_file(root, p)
        };
        let Some(f) = f else { return nope(404, "Not found") };
        let inside = if p.starts_with("/assets/") {
            root.join("assets").join("models")
        } else {
            root.join("assets").join("amazing3d").join("surfaces")
        };
        return match read_inside(&f, &inside) {
            Some(body) => Answer {
                status: 200,
                kind: kind(ext(&f.to_string_lossy())).unwrap_or("application/octet-stream"),
                body,
                no_store: true,
            },
            None => nope(404, "Not found"),
        };
    }
    match code_file(studio, p).and_then(|f| read_inside(&f, studio).map(|b| (f, b))) {
        Some((f, body)) => Answer {
            status: 200,
            kind: kind(ext(&f.to_string_lossy())).unwrap_or("text/plain; charset=utf-8"),
            body,
            no_store: false,
        },
        None => nope(404, "Not found"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn temp(n: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("hs-a3d-{n}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    /// Recheck companion state on every read without applying it to Mission data.
    #[test]
    fn companion_bin_hides_models_until_restored() {
        let root = temp("bin");
        let views = root.join("assets/models");
        fs::create_dir_all(views.join("ship")).unwrap();
        fs::write(views.join("ship/ship.glb"), b"fixture").unwrap();
        fs::write(
            views.join("library.json"),
            br#"{"items":[{"id":"ship"},{"id":"boat"}]}"#,
        )
        .unwrap();
        let index = root.join("bin.json");
        let url = "/assets/models/ship/ship.glb";
        let library = "/amazing3d/library.json";
        let get = |p| desktop_route(&root, Some(&root), "GET", p);
        assert_eq!(get(url).status, 200);
        fs::write(&index, br#"{"ship":{"at":1}}"#).unwrap();
        assert_eq!(get(url).status, 404);
        assert_eq!(get("/assets/models/SHIP/ship.glb").status, 404);
        assert_eq!(desktop_route(&root, Some(&root), "HEAD", url).status, 404);
        assert_eq!(route(&root, Some(&root), "GET", url).status, 200);
        assert_eq!(get(library).body, br#"{"items":[{"id":"boat"}]}"#);
        fs::write(&index, b"{").unwrap();
        assert_eq!(get(url).status, 404);
        assert_eq!(get(library).body, EMPTY_LIBRARY.as_bytes());
        fs::write(&index, b"{}").unwrap();
        assert_eq!(get(url).status, 200);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn desktop_models_remain_local_and_separate() {
        let d = temp("desktop");
        let root = d.join("io.github.goliathrulz.amazing3d/project");
        let models = root.join("assets/models");
        fs::create_dir_all(models.join("ship")).unwrap();
        assert!(desktop_project(&d).is_none());
        let file = models.join("library.json");
        fs::write(&file, br#"{"items":[]}"#).unwrap();
        assert_eq!(desktop_project(&d), Some(root.clone()));
        for suffix in ["", ".pc", ".phone"] {
            let name = format!("ship/ship{suffix}.glb");
            fs::write(models.join(&name), b"fixture").unwrap();
            let url = format!("/assets/models/{name}");
            assert_eq!(route(&d, Some(&root), "GET", &url).body, b"fixture");
            assert_eq!(route(&d, None, "GET", &url).status, 404);
            assert_eq!(route(&d, Some(&root), "POST", &url).status, 405);
        }
        fs::File::create(file).unwrap().set_len(9 * 1024 * 1024).unwrap();
        assert!(desktop_project(&d).is_none());
        fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn only_the_studio_code_files_by_name() {
        let s = Path::new("/k/amazing3d");
        assert_eq!(code_file(s, "/amazing3d/").unwrap(), s.join("studio/index.html"));
        assert_eq!(
            code_file(s, "/amazing3d/studio/studio.js").unwrap(),
            s.join("studio/studio.js")
        );
        assert_eq!(
            code_file(s, "/amazing3d/glb-bitmaps.js").unwrap(),
            s.join("glb-bitmaps.js")
        );
        for bad in [
            "/amazing3d/rules.json",
            "/amazing3d/studio/../../x.js",
            "/amazing3d/selfrun/a.js",
            "/amazing3d/studio/a.exe",
            "/amazing3d/studio/.hidden.js",
            "/amazing3d/studio/a/b.js",
            "/amazing3d",
            "/etc/passwd",
            "/amazing3d/studio/a..js",
        ] {
            assert!(code_file(s, bad).is_none(), "{bad}");
        }
    }

    #[test]
    fn model_paths_stay_in_the_models_folder() {
        let r = Path::new("/m");
        assert_eq!(
            model_file(r, "/assets/models/troops/ferris.glb").unwrap(),
            r.join("assets/models/troops/ferris.glb")
        );
        assert_eq!(
            model_file(r, "/assets/models/troops/pc/ferris.glb").unwrap(),
            r.join("assets/models/troops/pc/ferris.glb")
        );
        for bad in [
            "/assets/models/../x.glb",
            "/assets/models/a/b/c/d.glb",
            "/assets/models/a/x.exe",
            "/assets/models/a_b/x.glb",
            "/assets/models/x.glb",
        ] {
            assert!(model_file(r, bad).is_none(), "{bad}");
        }
        assert!(surface_file(r, "/amazing3d/surfaces/grass/top.webp").is_some());
        assert!(surface_file(r, "/amazing3d/surfaces/grass/top.png").is_none());
        assert!(surface_file(r, "/amazing3d/surfaces/../top.webp").is_none());
    }

    #[test]
    fn it_answers_read_only_and_never_through_a_link() {
        let d = temp("route");
        let studio = d.join("kit/amazing3d");
        fs::create_dir_all(studio.join("studio")).unwrap();
        fs::write(studio.join("studio/index.html"), "<h1>studio</h1>").unwrap();
        let root = d.join("mission");
        fs::create_dir_all(root.join("assets/models/troops")).unwrap();
        fs::write(root.join("assets/models/troops/a.glb"), "glb").unwrap();
        let a = route(&studio, Some(&root), "GET", "/amazing3d/");
        assert_eq!((a.status, a.kind), (200, "text/html; charset=utf-8"));
        assert_eq!(route(&studio, Some(&root), "POST", "/amazing3d/").status, 405);
        let lib = route(&studio, Some(&root), "GET", "/amazing3d/library.json");
        assert!(
            String::from_utf8(lib.body).unwrap().contains("\"items\":[]"),
            "an empty library when the mission has none"
        );
        let m = route(&studio, Some(&root), "GET", "/assets/models/troops/a.glb");
        assert_eq!((m.status, m.kind, m.no_store), (200, "model/gltf-binary", true));
        assert_eq!(route(&studio, None, "GET", "/assets/models/troops/a.glb").status, 404);
        #[cfg(unix)]
        {
            fs::write(d.join("secret.glb"), "s").unwrap();
            std::os::unix::fs::symlink(d.join("secret.glb"), root.join("assets/models/troops/b.glb")).unwrap();
            assert_eq!(
                route(&studio, Some(&root), "GET", "/assets/models/troops/b.glb").status,
                404,
                "a link out is refused"
            );
        }
        fs::remove_dir_all(&d).unwrap();
    }

    /// Every page part the kit's own studio page names is served from the kit built into the app.
    #[test]
    fn the_kit_studio_page_finds_every_file_it_names() {
        let studio = Path::new(env!("CARGO_MANIFEST_DIR")).join("../kit/amazing3d");
        let page = fs::read_to_string(studio.join("studio/index.html")).unwrap();
        let mut n = 0;
        for part in page
            .split(['"', '\''])
            .filter(|t| t.starts_with("/amazing3d/") && !t.ends_with(".json"))
        {
            let a = route(&studio, None, "GET", part);
            assert_eq!(a.status, 200, "{part}");
            n += 1;
        }
        assert!(n > 15, "only {n} parts found");
        assert_eq!(route(&studio, None, "GET", "/amazing3d/").status, 200);
    }

    #[test]
    fn windows_and_addresses_are_fixed() {
        assert_eq!(label(1).unwrap(), "a3d-1");
        assert!(label(0).is_err() && label(5).is_err());
        assert!(own_page(&tauri::Url::parse("a3d://localhost/amazing3d/").unwrap()));
        assert!(own_page(&tauri::Url::parse("http://a3d.localhost/amazing3d/").unwrap()));
        assert!(!own_page(&tauri::Url::parse("https://example.com/").unwrap()));
        assert!(!own_page(&tauri::Url::parse("tauri://localhost/index.html").unwrap()));
    }
}
