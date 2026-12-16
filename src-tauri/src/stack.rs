//! A mission's stack: what the project is built with. For a project that has files, `detect` reads them, with no AI:
//! package.json, Cargo.toml, requirements.txt, pyproject.toml, go.mod, Dockerfile, render.yaml and .github/workflows
//! name most of a stack, and each line says which file it was found in. For a new project, `SHAPES` gives a starting
//! stack per kind of project, made only of catalogue items, and `suggest` picks a shape from the purpose words when the
//! owner is not sure.
//! Flow: lib.rs mission_stack_view calls detect, shapes and suggest for the page (read only); mission_stack_save checks
//! a 2FA Auth Code, then calls `pick` here and writes the result on the card in missions.rs.
//! Works with: missions.rs (the card's `stack` and `shape`), lib.rs (the two commands), ui/missions.js (the Stack
//! panel).

use serde::Serialize;
use std::fs;
use std::path::Path;

/// The platform's catalogue: what DreamSuite runs or connects to today (Missions plan, "Supported architecture").
/// Anything else a project uses is shown as outside the catalogue and is never saved on a card without the new-tech
/// path (tech.rs): approved tech counts as catalogue too.
pub const CATALOGUE: [(&str, &str); 11] = [
    ("node", "Node.js"),
    ("github-actions", "GitHub Actions"),
    ("render", "Render"),
    ("postgresql", "PostgreSQL"),
    ("resend", "Resend"),
    ("threejs", "three.js"),
    ("tauri", "Tauri 2"),
    ("rust", "Rust"),
    ("cargo", "Cargo"),
    ("lmstudio", "LM Studio"),
    ("github", "GitHub"),
];

/// True when an id is in the platform's catalogue.
pub fn in_catalogue(id: &str) -> bool {
    CATALOGUE.iter().any(|(c, _)| *c == id)
}

/// The display name of a catalogue id, or the id itself when it is not in the list.
fn name_of(id: &str) -> String {
    CATALOGUE
        .iter()
        .find(|(c, _)| *c == id)
        .map(|(_, n)| n.to_string())
        .unwrap_or_else(|| id.to_string())
}

/// One piece of tech found in a project's files.
#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Found {
    pub id: String,
    pub name: String,
    /// The version the file names, as written there (for example "^0.187.0" or "22"); empty when it names none.
    pub version: String,
    /// The file it was found in, relative to the mission folder.
    pub found_in: String,
    pub catalogue: bool,
}

/// A starting shape for a new project: its catalogue items and what it is for.
#[derive(Serialize, Debug, Clone)]
pub struct Shape {
    pub id: &'static str,
    pub title: &'static str,
    pub what: &'static str,
    pub items: Vec<&'static str>,
}

/// The five starting shapes, each made only of catalogue items (Missions plan, "Picking the stack").
pub fn shapes() -> Vec<Shape> {
    vec![
        Shape {
            id: "web-game",
            title: "Web game",
            what: "A game that runs in the browser, with 3D when it needs it",
            items: vec!["node", "threejs", "github", "github-actions", "render"],
        },
        Shape {
            id: "web-app",
            title: "Web app with a server",
            what: "Pages plus a server that keeps data",
            items: vec!["node", "postgresql", "github", "github-actions", "render"],
        },
        Shape {
            id: "api",
            title: "API",
            what: "A server other programs call, with a database",
            items: vec!["node", "postgresql", "github", "github-actions", "render"],
        },
        Shape {
            id: "static-site",
            title: "Static site",
            what: "Pages with no server of their own",
            items: vec!["node", "github", "github-actions", "render"],
        },
        Shape {
            id: "desktop-app",
            title: "Desktop app",
            what: "An app people install on their computer",
            items: vec!["tauri", "node", "github", "github-actions"],
        },
    ]
}

/// The app's own suggestion when the owner is not sure: a shape picked from the purpose words, with the word that
/// decided it. This is a fixed word list, not an AI; it is labelled that way on the page.
pub fn suggest(purpose: &str) -> (&'static str, String) {
    let p = purpose.to_lowercase();
    let rules: [(&str, &[&str]); 4] = [
        ("web-game", &["game", "play", "arcade", "puzzle", "shooter"]),
        ("desktop-app", &["desktop", "install", "windows app", "offline app"]),
        ("api", &["api", "endpoint", "service for", "webhook", "backend"]),
        (
            "static-site",
            &["portfolio", "landing", "blog", "static", "brochure", "docs site"],
        ),
    ];
    for (shape, words) in rules {
        if let Some(w) = words.iter().find(|w| p.contains(**w)) {
            return (shape, format!("the purpose says \"{w}\""));
        }
    }
    (
        "web-app",
        "nothing in the purpose points elsewhere, and a web app with a server covers most projects".into(),
    )
}

/// Reads a small text file inside the mission, never through a link and never more than 256 KB.
fn small(dir: &Path, rel: &str) -> Option<String> {
    let f = dir.join(rel);
    let m = fs::symlink_metadata(&f).ok()?;
    if !m.file_type().is_file() || m.len() > 256 * 1024 {
        return None;
    }
    fs::read_to_string(&f).ok()
}

/// Adds one finding once: the first file that names a piece of tech wins.
fn add(out: &mut Vec<Found>, id: &str, version: &str, file: &str) {
    if out.iter().any(|f| f.id == id) {
        return;
    }
    out.push(Found {
        id: id.into(),
        name: name_of(id),
        version: version.trim().into(),
        found_in: file.into(),
        catalogue: in_catalogue(id),
    });
}

/// Marks found tech approved through the new-tech path (tech.rs) as catalogue too, by its id (the name as a slug).
fn with_approved(mut out: Vec<Found>, approved: &[String]) -> Vec<Found> {
    for f in out.iter_mut().filter(|f| !f.catalogue) {
        let id = crate::missions::slug(&f.id);
        if approved.contains(&id) {
            f.catalogue = true;
            f.id = id;
        }
    }
    out
}

/// Reads the project's own files and lists the tech they name, with no AI and nothing run.
pub fn detect(dir: &Path, approved: &[String]) -> Vec<Found> {
    let mut out = Vec::new();
    if let Some(t) = small(dir, "package.json") {
        let j: serde_json::Value = serde_json::from_str(&t).unwrap_or_default();
        add(
            &mut out,
            "node",
            j["engines"]["node"].as_str().unwrap_or(""),
            "package.json",
        );
        let deps = ["dependencies", "devDependencies"];
        let known: [(&str, &str); 14] = [
            ("three", "threejs"),
            ("pg", "postgresql"),
            ("postgres", "postgresql"),
            ("resend", "resend"),
            ("@tauri-apps/api", "tauri"),
            ("@tauri-apps/cli", "tauri"),
            ("react", "React"),
            ("vite", "Vite"),
            ("next", "Next.js"),
            ("express", "Express"),
            ("fastify", "Fastify"),
            ("better-sqlite3", "SQLite"),
            ("mongodb", "MongoDB"),
            ("mysql2", "MySQL"),
        ];
        for d in deps {
            if let Some(map) = j[d].as_object() {
                for (pkg, id) in known {
                    if let Some(v) = map.get(pkg).and_then(|v| v.as_str()) {
                        add(&mut out, id, v, "package.json");
                    }
                }
            }
        }
    }
    if let Some(t) = small(dir, "src-tauri/Cargo.toml").or_else(|| small(dir, "Cargo.toml")) {
        let file = if dir.join("src-tauri/Cargo.toml").is_file() {
            "src-tauri/Cargo.toml"
        } else {
            "Cargo.toml"
        };
        add(&mut out, "rust", "", file);
        if let Some(l) = t
            .lines()
            .find(|l| l.trim_start().starts_with("tauri ") || l.trim_start().starts_with("tauri="))
        {
            let v = l.split('"').nth(1).unwrap_or("");
            add(&mut out, "tauri", v, file);
        }
    }
    let py = small(dir, "requirements.txt")
        .map(|t| ("requirements.txt", t))
        .or_else(|| small(dir, "pyproject.toml").map(|t| ("pyproject.toml", t)));
    if let Some((file, t)) = py {
        add(&mut out, "Python", "", file);
        let low = t.to_lowercase();
        for (pkg, id) in [
            ("django", "Django"),
            ("flask", "Flask"),
            ("fastapi", "FastAPI"),
            ("psycopg", "postgresql"),
        ] {
            if low.contains(pkg) {
                add(&mut out, id, "", file);
            }
        }
    }
    if let Some(t) = small(dir, "go.mod") {
        let v = t.lines().find_map(|l| l.strip_prefix("go ")).unwrap_or("");
        add(&mut out, "Go", v, "go.mod");
    }
    if let Some(t) = small(dir, "Dockerfile") {
        add(&mut out, "Docker", "", "Dockerfile");
        if let Some(l) = t.lines().find(|l| l.to_lowercase().starts_with("from node:")) {
            add(
                &mut out,
                "node",
                l.get(10..).unwrap_or("").split(['-', ' ']).next().unwrap_or(""),
                "Dockerfile",
            );
        }
    }
    if small(dir, "render.yaml").is_some() {
        add(&mut out, "render", "", "render.yaml");
    }
    let wf = dir.join(".github/workflows");
    if fs::symlink_metadata(&wf).map(|m| m.is_dir()).unwrap_or(false) {
        add(&mut out, "github-actions", "", ".github/workflows");
    }
    with_approved(out, approved)
}

/// One line of a mission card's stack.
#[derive(Serialize, serde::Deserialize, Debug, Clone, PartialEq)]
pub struct Item {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub version: String,
    /// "found in <file>" or "starting shape <title>".
    pub source: String,
}

/// A pick's answer: the new stack, the shape it came from (if any) and the found items left off.
pub type Picked = (Vec<Item>, Option<String>, Vec<String>);

/// What the owner chose to save: the catalogue items found in the files ("found"), or a shape's items (its id).
/// Returns the new stack and the found items left off because they are outside the catalogue.
pub fn pick(dir: &Path, from: &str, approved: &[String]) -> Result<Picked, String> {
    if from == "found" {
        let found = detect(dir, approved);
        if found.is_empty() {
            return Err("nothing in this mission's files names its stack yet; pick a starting shape instead".into());
        }
        let outside = found.iter().filter(|f| !f.catalogue).map(|f| f.name.clone()).collect();
        let items = found
            .into_iter()
            .filter(|f| f.catalogue)
            .map(|f| Item {
                id: f.id,
                name: f.name,
                version: f.version,
                source: format!("found in {}", f.found_in),
            })
            .collect();
        return Ok((items, None, outside));
    }
    let s = shapes()
        .into_iter()
        .find(|s| s.id == from)
        .ok_or("pick one of the five starting shapes")?;
    let items = s
        .items
        .iter()
        .map(|id| Item {
            id: id.to_string(),
            name: name_of(id),
            version: String::new(),
            source: format!("starting shape {}", s.title),
        })
        .collect();
    Ok((items, Some(s.id.to_string()), vec![]))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_a_stack_from_files_and_marks_what_is_outside_the_catalogue() {
        let d = std::env::temp_dir().join(format!("hs-stack-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(d.join(".github/workflows")).unwrap();
        fs::write(
            d.join("package.json"),
            r#"{"engines":{"node":">=22"},"dependencies":{"three":"^0.187.0","pg":"8.11.0","express":"4.19.0"}}"#,
        )
        .unwrap();
        fs::write(d.join("render.yaml"), "services: []").unwrap();
        let f = detect(&d, &[]);
        let ids: Vec<&str> = f.iter().map(|x| x.id.as_str()).collect();
        assert_eq!(
            ids,
            ["node", "threejs", "postgresql", "Express", "render", "github-actions"]
        );
        assert_eq!(f[0].version, ">=22");
        assert!(!f.iter().find(|x| x.id == "Express").unwrap().catalogue);
        let (items, shape, outside) = pick(&d, "found", &[]).unwrap();
        assert_eq!(items.len(), 5);
        assert!(shape.is_none());
        assert_eq!(outside, vec!["Express".to_string()]);
        assert_eq!(items[1].source, "found in package.json");
        // Once Express is approved through the new-tech path it goes on the card too.
        let (items, _, outside) = pick(&d, "found", &["express".to_string()]).unwrap();
        assert_eq!((items.len(), outside.len()), (6, 0));
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn shapes_use_only_catalogue_items_and_unknown_picks_are_refused() {
        for s in shapes() {
            assert!(
                s.items.iter().all(|i| in_catalogue(i)),
                "{} has an item outside the catalogue",
                s.id
            );
        }
        let d = std::env::temp_dir();
        assert!(pick(&d, "web-game", &[]).unwrap().0.iter().any(|i| i.id == "threejs"));
        assert!(pick(&d, "../etc", &[]).is_err());
        assert_eq!(suggest("A puzzle game for my kids").0, "web-game");
        assert_eq!(suggest("Notes for the team").0, "web-app");
    }
}
