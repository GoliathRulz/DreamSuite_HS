//! Pop-out windows (Studio 2 step 7). A section of the studio opens in a window of its own, which the user can drag to
//! any screen or send there from its header. Windows Mixed Reality Link shows a Meta Quest 3's virtual screens to
//! Windows as real monitors, so the same windows go into the headset.
//!
//! Every section but Keys and vault, Setup, Settings and the Admin pops out (VIEWS), each in at most one window
//! labelled `pop-<section>`; the page names a section, never a path or an address. A popped window loads the app's own
//! page and may move only within it. It holds the read-only permissions of its section (capabilities/popout.json),
//! never a key, the vault, setup or the lock's settings. Where each window was is kept in settings.json and used again
//! only when it still lies on a screen.
//! Flow: the page asks lib.rs popout_open with a section id; open checks it against VIEWS, makes or focuses the window
//! and puts it where it was last (place/fit); popout_place saves a move; screens lists monitors for the picker.
//! Works with: lib.rs (popout_open, popout_place, screens_list, vr_spread), place.rs (settings.windows),
//! capabilities/popout.json, ui/app-start.js (?pop= mode).

use serde::Serialize;

/// The sections that pop out. A popped window only shows: its buttons that change something send the user to the main
/// window. Keys and vault, Setup, Settings and the Admin never pop out: they hold the vault, the setup code and the
/// lock's settings, which stay in the one main window so they never show on a second screen or a headset's screen.
pub const VIEWS: [(&str, &str); 23] = [
    ("home", "Home"),
    ("missions", "Missions"),
    ("runs", "Runs"),
    ("line", "The line"),
    ("suites", "Suites"),
    ("speed", "Speed"),
    ("team", "Team board"),
    ("chan", "Channels"),
    ("reactor", "Reactor"),
    ("vr", "VR test yard"),
    ("a3d", "Amazing3D"),
    ("gate", "Gate health"),
    ("rel", "Kit releases"),
    ("pc", "This machine"),
    ("play", "Play tester"),
    ("map", "Logic map"),
    ("devices", "Device review"),
    ("rules", "Rules"),
    ("data", "Data"),
    ("tech", "Catalogue"),
    ("sec", "Security"),
    ("brief", "Mission Briefing"),
    ("help", "Help"),
];

/// The window label for a section, or an error for anything not on the list.
pub fn label(view: &str) -> Result<String, String> {
    if VIEWS.iter().any(|(v, _)| *v == view) {
        Ok(format!("pop-{view}"))
    } else {
        Err("That section does not pop out.".into())
    }
}

/// The window title for a popped-out section, from its name in VIEWS.
pub fn title(view: &str) -> String {
    let name = VIEWS
        .iter()
        .find(|(v, _)| *v == view)
        .map(|(_, n)| *n)
        .unwrap_or("Section");
    format!("DreamSuite: {name}")
}

/// VR mode's spread (Studio 2 step 8): the sections that go out, one to a screen, when the user asks. Fixed here, so
/// the page only asks for "the spread", never names windows or places.
pub const SPREAD: [&str; 3] = ["gate", "map", "play"];

/// Which screen each spread section goes to: the screens other than the one the main window is on first (in a headset
/// these are Mixed Reality Link's virtual screens), then round again. Nothing when there are no screens.
pub fn spread_plan(screens: &[Screen], main_on: Option<u32>) -> Vec<(&'static str, u32)> {
    let mut order: Vec<u32> = screens
        .iter()
        .filter(|s| Some(s.index) != main_on)
        .map(|s| s.index)
        .collect();
    if let Some(m) = main_on.filter(|m| screens.iter().any(|s| s.index == *m)) {
        order.push(m);
    }
    if order.is_empty() {
        return Vec::new();
    }
    SPREAD
        .iter()
        .enumerate()
        .map(|(i, v)| (*v, order[i % order.len()]))
        .collect()
}

/// A window's last place, in physical pixels (kept in place.rs, the settings file, so the shared core holds it).
pub use crate::place::Place;

/// A screen, as the page sees it.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Screen {
    pub index: u32,
    pub name: String,
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub primary: bool,
}

/// A kept place is used only when its title bar's corner lies on a screen now (a screen may have been unplugged, or
/// a headset taken off) and its size is sane.
pub fn fits(p: &Place, screens: &[Screen]) -> bool {
    if p.w < 320 || p.h < 240 || p.w > 16384 || p.h > 16384 {
        return false;
    }
    let (cx, cy) = (p.x as i64 + 40, p.y as i64 + 20);
    screens.iter().any(|s| {
        cx >= s.x as i64 && cy >= s.y as i64 && cx < s.x as i64 + s.width as i64 && cy < s.y as i64 + s.height as i64
    })
}

/// Navigation a popped window may make: the app's own page only (tauri://localhost, or http(s)://tauri.localhost on
/// Windows).
pub fn own_page(u: &tauri::Url) -> bool {
    u.scheme() == "tauri" || (matches!(u.scheme(), "http" | "https") && u.host_str() == Some("tauri.localhost"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scr(i: u32, x: i32) -> Screen {
        Screen {
            index: i,
            name: format!("s{i}"),
            x,
            y: 0,
            width: 1920,
            height: 1080,
            primary: i == 0,
        }
    }

    #[test]
    fn the_spread_fills_the_other_screens_first() {
        let three = [scr(0, 0), scr(1, 1920), scr(2, 3840)];
        assert_eq!(spread_plan(&three, Some(0)), vec![("gate", 1), ("map", 2), ("play", 0)]);
        let four = [scr(0, 0), scr(1, 1920), scr(2, 3840), scr(3, 5760)];
        assert_eq!(spread_plan(&four, Some(2)), vec![("gate", 0), ("map", 1), ("play", 3)]);
        assert_eq!(
            spread_plan(&[scr(0, 0)], Some(0)),
            vec![("gate", 0), ("map", 0), ("play", 0)]
        );
        assert!(spread_plan(&[], None).is_empty());
        assert!(SPREAD.iter().all(|v| label(v).is_ok()));
    }

    #[test]
    fn only_listed_sections_pop_out() {
        assert_eq!(label("gate").unwrap(), "pop-gate");
        for bad in [
            "", "keys", "settings", "setup", "../x", "gate?x", "pop-gate", "admin", "run",
        ] {
            assert!(label(bad).is_err(), "{bad}");
        }
        assert_eq!(VIEWS.len(), 23);
    }

    #[test]
    fn a_kept_place_must_still_be_on_a_screen() {
        let s = vec![
            Screen {
                index: 0,
                name: "a".into(),
                x: 0,
                y: 0,
                width: 1920,
                height: 1080,
                primary: true,
            },
            Screen {
                index: 1,
                name: "b".into(),
                x: 1920,
                y: 0,
                width: 2560,
                height: 1440,
                primary: false,
            },
        ];
        assert!(fits(
            &Place {
                x: 100,
                y: 100,
                w: 900,
                h: 600,
                max: false
            },
            &s
        ));
        assert!(fits(
            &Place {
                x: 2000,
                y: 50,
                w: 900,
                h: 600,
                max: false
            },
            &s
        ));
        assert!(!fits(
            &Place {
                x: 5000,
                y: 50,
                w: 900,
                h: 600,
                max: false
            },
            &s
        ));
        assert!(!fits(
            &Place {
                x: 100,
                y: 100,
                w: 10,
                h: 600,
                max: false
            },
            &s
        ));
        assert!(!fits(
            &Place {
                x: -3000,
                y: 100,
                w: 900,
                h: 600,
                max: false
            },
            &s
        ));
    }

    /// A popped window may only show things: its capability names only these permissions, for pop-* windows only.
    #[test]
    fn popped_windows_hold_read_only_permissions() {
        let cap: serde_json::Value = serde_json::from_str(include_str!("../capabilities/popout.json")).unwrap();
        assert_eq!(cap["windows"], serde_json::json!(["pop-*"]));
        let ok = [
            "core:event:default",
            "core:window:default",
            "allow-app-info",
            "allow-kit-releases",
            "allow-kit-rules",
            "allow-mission-rules",
            "allow-glossary-view",
            "allow-gate-stats",
            "allow-devices-view",
            "allow-devices-shot",
            "allow-playtest-view",
            "allow-playtest-run",
            "allow-playtest-shot",
            "allow-logicmap-view",
            "allow-drive-space",
            "allow-machine-health",
            "allow-memory-guard-view",
            "allow-lock-status",
            "allow-screens-list",
            "allow-popout-place",
            "allow-console-view",
            "allow-home-view",
            "allow-needs-view",
            "allow-missions-list",
            "allow-contract-list",
            "allow-comms-view",
            "allow-data-view",
            "allow-security-view",
            "allow-health-view",
            "allow-tech-view",
            "allow-mission-releases",
            "allow-mission-stack-view",
            "allow-rule-note-list",
            "allow-speech-status",
            "allow-updates-installed",
            "allow-popout-back",
        ];
        for p in cap["permissions"].as_array().unwrap() {
            assert!(ok.contains(&p.as_str().unwrap()), "{p}");
        }
    }

    #[test]
    fn a_popped_window_stays_on_the_app_page() {
        assert!(own_page(
            &tauri::Url::parse("tauri://localhost/index.html?pop=gate").unwrap()
        ));
        assert!(own_page(
            &tauri::Url::parse("http://tauri.localhost/index.html?pop=gate").unwrap()
        ));
        assert!(!own_page(&tauri::Url::parse("https://example.com/").unwrap()));
        assert!(!own_page(&tauri::Url::parse("http://127.0.0.1:9/").unwrap()));
        assert!(!own_page(&tauri::Url::parse("file:///C:/x.html").unwrap()));
    }
}
